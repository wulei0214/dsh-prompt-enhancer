import { LIMITS } from '../lib/wire.js';

function validResult(value) {
  return Boolean(value && typeof value === 'object' && typeof value.text === 'string'
    && typeof value.provider === 'string' && typeof value.model === 'string'
    && typeof value.usageReported === 'boolean');
}

function draftOf(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.text !== 'string') return null;
  return { text: value.text, revision: value.revision };
}

function normalizeDraftText(text) {
  return text.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
    .split('\n').map(line => line.replace(/[ \t]+$/u, '')).join('\n');
}

function isEnhancedDraftIntact(currentText, appliedText) {
  return normalizeDraftText(currentText) === normalizeDraftText(appliedText);
}

function errorOf(error) {
  return {
    code: typeof error?.code === 'string' ? error.code : 'REQUEST_FAILED',
    message: typeof error?.message === 'string' ? error.message : '',
  };
}

/**
 * 绑定会话的界面状态机。传输、草稿读写与中止器均由外部注入，
 * 因此无需浏览器或模型即可验证每一种竞态。
 */
export function createController({
  sessionId,
  enhance,
  getDraft,
  setDraft,
  createAbort = () => new AbortController(),
}) {
  if (typeof sessionId !== 'string' || !sessionId) throw new TypeError('sessionId is required');
  if (typeof enhance !== 'function') {
    throw new TypeError('Remote dependencies are required');
  }
  if (typeof getDraft !== 'function' || typeof setDraft !== 'function') {
    throw new TypeError('Draft dependencies are required');
  }
  const listeners = new Set();
  let disposed = false;
  let active;
  let requestSeq = 0;
  let emptyCloseTimer = null;
  let state = Object.freeze({
    phase: 'idle',
    result: null,
    originalDraft: null,
    appliedText: null,
    requestText: null,
    error: null,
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

  async function start(text) {
    if (disposed || state.phase === 'loading' || active) return false;
    const requestId = ++requestSeq;
    const controller = createAbort();
    const base = { result: null, error: null, requestText: text };
    if (typeof text !== 'string' || !text.trim()) {
      set({ ...base, phase: 'error', error: { code: 'EMPTY_INPUT', message: '' } });
      return false;
    }
    if (text.length > LIMITS.draftMax) {
      set({ ...base, phase: 'error', error: { code: 'INPUT_TOO_LONG', message: '' } });
      return false;
    }

    active = { requestId, controller, sessionId };
    set({ ...base, phase: 'loading' });
    let response;
    try {
      // Host 在维护锁内读取当前会话模型；客户端不缓存或指定模型路由。
      response = await enhance(sessionId, text, controller.signal);
    } catch {
      response = { ok: false, error: { code: 'REQUEST_FAILED', message: '' } };
    }
    if (disposed || active?.requestId !== requestId) return false;
    active = undefined;
    if (response?.ok === true && validResult(response.value)) {
      set({
        phase: 'success',
        result: Object.freeze({ ...response.value }),
        error: null,
      });
      return true;
    }
    if (response?.ok === true) {
      set({ phase: 'error', error: { code: 'INVALID_RESPONSE', message: '' } });
      return false;
    }
    const error = errorOf(response?.error);
    if (error.code === 'gateway/cancelled' || error.code === 'CANCELLED') {
      set({ phase: 'cancelled', result: null, error: null, originalDraft: null, appliedText: null });
      return false;
    }
    set({ phase: 'error', result: null, error });
    return false;
  }

  function cancel() {
    if (!active) return;
    const cancelled = active;
    active = undefined;
    cancelled.controller.abort();
    ++requestSeq;
    set({ phase: 'cancelled', result: null, error: null, originalDraft: null, appliedText: null });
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
      if (state.originalDraft && state.appliedText && !isEnhancedDraftIntact(text, state.appliedText)) {
        set({ phase: 'idle', result: null, originalDraft: null, appliedText: null, error: null });
      }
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
    set({
      phase: 'idle', result: null, originalDraft: null, appliedText: null, requestText: null,
      error: null,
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
    if (!current || current.text !== state.requestText
        || (expectedDraftRev !== undefined && current.revision !== expectedDraftRev)) {
      set({ phase: 'error', result: null, error: { code: 'DRAFT_CHANGED', message: '' } });
      return false;
    }

    const enhanced = state.result.text;
    try {
      await setDraft(enhanced);
    } catch {
      set({ phase: 'error', result: null, error: { code: 'DRAFT_WRITE_FAILED', message: '' } });
      return false;
    }
    if (disposed) return false;
    set({ originalDraft: Object.freeze(current), appliedText: enhanced, error: null });
    return true;
  }

  async function restoreOriginal() {
    if (disposed || !state.originalDraft) return false;
    const original = state.originalDraft;
    let current;
    try {
      current = draftOf(getDraft());
    } catch {
      current = null;
    }
    if (!current || !state.appliedText || !isEnhancedDraftIntact(current.text, state.appliedText)) {
      set({ phase: 'idle', result: null, originalDraft: null, appliedText: null, error: null });
      return false;
    }
    try {
      await setDraft(original.text);
    } catch {
      set({ phase: 'error', error: { code: 'DRAFT_WRITE_FAILED', message: '' } });
      return false;
    }
    if (disposed) return false;
    set({
      phase: 'idle', result: null, originalDraft: null, appliedText: null, requestText: null,
      error: null,
    });
    return true;
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    const current = active;
    active = undefined;
    current?.controller.abort();
    ++requestSeq;
    cancelEmptyClose();
    listeners.clear();
  }

  return {
    get sessionId() { return sessionId; },
    getSnapshot, subscribe, start, cancel, close, noteDraft,
    applyResult, restoreOriginal, dispose,
  };
}
