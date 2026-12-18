const EMPTY_CONFIG = Object.freeze({
  provider: '', model: '', revision: '', ready: false, confirmedFree: false, maxTokens: 2048,
});

function validConfig(value) {
  return Boolean(value && typeof value === 'object'
    && typeof value.provider === 'string' && typeof value.model === 'string'
    && typeof value.revision === 'string' && typeof value.ready === 'boolean'
    && typeof value.confirmedFree === 'boolean' && Number.isInteger(value.maxTokens));
}

function validResult(value) {
  return Boolean(value && typeof value === 'object' && typeof value.text === 'string'
    && typeof value.provider === 'string' && typeof value.model === 'string'
    && typeof value.usageReported === 'boolean');
}

function draftOf(value) {
  if (!value || typeof value !== 'object') return null;
  const text = typeof value.text === 'string'
    ? value.text
    : typeof value.draft === 'string' ? value.draft : null;
  if (text === null || !('revision' in value)) return null;
  return { text, revision: value.revision };
}

function errorOf(error) {
  return {
    code: typeof error?.code === 'string' ? error.code : 'REQUEST_FAILED',
    message: typeof error?.message === 'string' ? error.message : '',
  };
}

/**
 * 绑定会话的界面状态机。传输、剪贴板与中止器均由外部注入，
 * 因此无需浏览器或模型即可验证每一种竞态。
 */
export function createController({
  sessionId,
  getConfig,
  enhance,
  copy,
  getDraft,
  setDraft,
  createAbort = () => new AbortController(),
}) {
  if (typeof sessionId !== 'string' || !sessionId) throw new TypeError('sessionId is required');
  if (typeof getConfig !== 'function' || typeof enhance !== 'function') {
    throw new TypeError('Remote dependencies are required');
  }
  if (typeof getDraft !== 'function' || typeof setDraft !== 'function') {
    throw new TypeError('Draft dependencies are required');
  }
  const listeners = new Set();
  let disposed = false;
  let active;
  let requestSeq = 0;
  let configSeq = 0;
  let copySeq = 0;
  let emptyCloseTimer = null;
  let currentSessionId = sessionId;
  let state = Object.freeze({
    phase: 'idle',
    config: EMPTY_CONFIG,
    configLoaded: false,
    configError: null,
    requestModel: null,
    result: null,
    text: '',
    originalDraft: null,
    error: null,
    copyStatus: 'idle',
  });

  const getSnapshot = () => state;
  function set(patch) {
    if (disposed) return;
    state = Object.freeze({ ...state, ...patch });
    for (const listener of [...listeners]) listener();
  }
  function subscribe(listener) {
    if (disposed) return () => {};
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  async function refreshConfig() {
    if (disposed) return state.config;
    const seq = ++configSeq;
    let response;
    try {
      response = await getConfig();
    } catch {
      response = { ok: false, error: { code: 'CONFIG_UNAVAILABLE' } };
    }
    if (disposed || seq !== configSeq) return state.config;
    if (response?.ok !== true || !validConfig(response.value)) {
      const errorCode = response?.error?.code ?? 'CONFIG_UNAVAILABLE';
      if (state.configLoaded && state.configError === errorCode) return state.config;
      set({ configLoaded: true, configError: errorCode });
      return state.config;
    }
    const next = Object.freeze({ ...response.value });
    const previous = state.config;
    const same = state.configLoaded && state.configError === null
      && previous.provider === next.provider && previous.model === next.model
      && previous.revision === next.revision && previous.ready === next.ready
      && previous.confirmedFree === next.confirmedFree && previous.maxTokens === next.maxTokens;
    if (!same) set({ config: next, configLoaded: true, configError: null });
    return same ? previous : next;
  }

  async function start(text) {
    if (disposed || state.phase === 'loading' || active) return false;
    const displayed = state.config;
    const requestId = ++requestSeq;
    const controller = createAbort();
    const base = {
      requestModel: { provider: displayed.provider, model: displayed.model },
      result: null, text: '', error: null, copyStatus: 'idle',
    };
    if (state.configError || !displayed.ready || !displayed.provider || !displayed.model
        || !displayed.revision || !displayed.confirmedFree) {
      set({ ...base, phase: 'error', error: { code: 'CONFIG_NOT_READY', message: '' } });
      return false;
    }
    if (typeof text !== 'string' || !text.trim()) {
      set({ ...base, phase: 'error', error: { code: 'EMPTY_INPUT', message: '' } });
      return false;
    }
    if (text.length > 20000) {
      set({ ...base, phase: 'error', error: { code: 'INPUT_TOO_LONG', message: '' } });
      return false;
    }

    active = { requestId, controller, stage: 'config', sessionId: currentSessionId };
    set({ ...base, phase: 'loading' });
    const fresh = await refreshConfig();
    if (disposed || active?.requestId !== requestId) return false;
    if (state.configError) {
      active = undefined;
      set({ phase: 'error', error: { code: 'CONFIG_UNAVAILABLE', message: '' } });
      return false;
    }
    if (fresh.revision !== displayed.revision) {
      active = undefined;
      set({ phase: 'error', error: { code: 'CONFIG_CHANGED', message: '' } });
      return false;
    }

    active.stage = 'enhance';
    let response;
    try {
      response = await enhance(currentSessionId, text, fresh.revision, controller.signal);
    } catch {
      response = { ok: false, error: { code: 'REQUEST_FAILED', message: '' } };
    }
    if (disposed || active?.requestId !== requestId) return false;
    active = undefined;
    if (response?.ok === true && validResult(response.value)) {
      set({
        phase: 'success',
        result: Object.freeze({ ...response.value }),
        text: response.value.text,
        requestModel: { provider: response.value.provider, model: response.value.model },
        copyStatus: 'idle', error: null,
      });
      return true;
    }
    if (response?.ok === true) {
      set({ phase: 'error', error: { code: 'INVALID_RESPONSE', message: '' } });
      return false;
    }
    const error = errorOf(response?.error);
    if (error.code === 'gateway/cancelled' || error.code === 'CANCELLED') {
      set({ phase: 'cancelled', result: null, text: '', error: null });
      return false;
    }
    set({ phase: 'error', result: null, text: '', error });
    if (error.code === 'CONFIG_CHANGED') void refreshConfig();
    return false;
  }

  function cancel() {
    if (!active) return;
    const cancelled = active;
    active = undefined;
    cancelled.controller.abort();
    ++requestSeq;
    set({ phase: 'cancelled', result: null, text: '', error: null, copyStatus: 'idle' });
  }

  function cancelEmptyClose() {
    if (emptyCloseTimer === null) return;
    clearTimeout(emptyCloseTimer);
    emptyCloseTimer = null;
  }

  /**
   * 用户清空草稿后关闭恢复状态；短暂的空草稿快照（编辑器改写过程中的中间态）不能清除成功结果。
   */
  function noteDraft(text) {
    if (disposed) return;
    if (typeof text === 'string' && text.trim()) {
      cancelEmptyClose();
      return;
    }
    if (emptyCloseTimer !== null) return;
    emptyCloseTimer = setTimeout(() => {
      emptyCloseTimer = null;
      if (disposed) return;
      let current;
      try {
        current = draftOf(getDraft());
      } catch {
        return;
      }
      if (current && !current.text.trim()) close();
    }, 120);
  }

  function close() {
    if (disposed) return;
    cancelEmptyClose();
    if (active) {
      active.controller.abort();
      active = undefined;
      ++requestSeq;
    }
    ++copySeq;
    set({
      phase: 'idle', requestModel: null, result: null, text: '', originalDraft: null,
      error: null, copyStatus: 'idle',
    });
  }

  async function applyResult(expectedDraftRev) {
    if (disposed || state.phase !== 'success' || !state.result) return false;
    let current;
    try {
      current = draftOf(getDraft());
    } catch {
      current = null;
    }
    if (!current || current.revision !== expectedDraftRev) {
      set({ phase: 'error', result: null, text: '', error: { code: 'DRAFT_CHANGED', message: '' } });
      return false;
    }

    const enhanced = state.result.text;
    try {
      await setDraft(enhanced);
    } catch {
      set({ phase: 'error', result: null, text: '', error: { code: 'DRAFT_WRITE_FAILED', message: '' } });
      return false;
    }
    if (disposed) return false;
    set({ originalDraft: Object.freeze(current), text: enhanced, error: null });
    return true;
  }

  async function restoreOriginal() {
    if (disposed || !state.originalDraft) return false;
    const original = state.originalDraft;
    try {
      await setDraft(original.text);
    } catch {
      set({ phase: 'error', error: { code: 'DRAFT_WRITE_FAILED', message: '' } });
      return false;
    }
    if (disposed) return false;
    set({
      phase: 'idle', requestModel: null, result: null, text: '', originalDraft: null,
      error: null, copyStatus: 'idle',
    });
    return true;
  }

  function setText(text) {
    if (state.phase !== 'success' || typeof text !== 'string') return;
    ++copySeq;
    set({ text, copyStatus: 'idle' });
  }

  async function copyResult() {
    if (state.phase !== 'success' || !state.text) return false;
    if (typeof copy !== 'function') {
      set({ copyStatus: 'error' });
      return false;
    }
    const seq = ++copySeq;
    const text = state.text;
    try {
      await copy(text);
    } catch {
      if (!disposed && seq === copySeq) set({ copyStatus: 'error' });
      return false;
    }
    if (disposed || seq !== copySeq || state.text !== text) return false;
    set({ copyStatus: 'copied' });
    return true;
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    const current = active;
    active = undefined;
    current?.controller.abort();
    ++requestSeq;
    ++configSeq;
    ++copySeq;
    cancelEmptyClose();
    listeners.clear();
  }

  return {
    get sessionId() { return currentSessionId; },
    getSnapshot, subscribe, refreshConfig, start, cancel, close, noteDraft, setText, copyResult,
    applyResult, restoreOriginal, dispose,
  };
}
