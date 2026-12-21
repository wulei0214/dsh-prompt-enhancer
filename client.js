window.__ModuleLoader__.load({
  id: '@local/dsh-prompt-enhancer',
  factory(require) {
    'use strict';
    const React = require('react');
const PACKAGE_NAME = '@local/dsh-prompt-enhancer';
const NAMESPACE = 'promptEnhancer';
const SESSION_ID_TYPE = '@deepseek-ai/dsh-session/types#SessionId';
const LIMITS = Object.freeze({
  draftMax: 20000,
  maxTokens: Object.freeze({ default: 2048 }),
});

function objectParser(fields) {
  return {
    parse(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError('Expected an object');
      }
      const keys = Object.keys(value);
      if (keys.some(key => !(key in fields))) throw new TypeError('Unexpected field');
      return Object.fromEntries(Object.entries(fields).map(([key, parser]) => [key, parser.parse(value[key])]));
    },
  };
}

function stringParser(min, max) {
  return {
    parse(value) {
      if (typeof value !== 'string' || value.length < min || value.length > max) {
        throw new TypeError('Invalid string boundary value');
      }
      return value;
    },
  };
}

function booleanParser() {
  return {
    parse(value) {
      if (typeof value !== 'boolean') throw new TypeError('Expected a boolean');
      return value;
    },
  };
}

function createCodecs() {
  const strict = (typeSymbol, schema, description) => ({
    mode: 'strict',
    typeSymbol,
    description,
    create: () => schema,
  });
  const text = strict('string', stringParser(1, LIMITS.draftMax), 'Current draft text only.');
  const result = strict('@local/dsh-prompt-enhancer/types#EnhancementResult', objectParser({
    text: stringParser(1, Number.MAX_SAFE_INTEGER),
    provider: stringParser(1, 512),
    model: stringParser(1, 1024),
    usageReported: booleanParser(),
  }), 'Editable enhancement result; usageReported indicates whether the model stream included usage.');
  return {
    agentId: strict(SESSION_ID_TYPE, stringParser(1, 512), 'Live Session Agent identity.'),
    text,
    result,
  };
}

function createContribution(codecs) {
  for (const name of ['agentId', 'text', 'result']) {
    if (codecs?.[name]?.mode !== 'strict' || typeof codecs[name].create !== 'function'
        || typeof codecs[name].typeSymbol !== 'string') {
      throw new TypeError(`Missing strict Typert codec: ${name}`);
    }
  }

  const invocations = [
    {
      id: `${PACKAGE_NAME}#${NAMESPACE}/enhance`,
      service: NAMESPACE,
      namespace: NAMESPACE,
      method: 'enhance',
      invocation: { kind: 'direct' },
      parameters: [
        {
          name: 'agent', wire: 'agentId', source: 'lookup', lookup: 'agent',
          codec: codecs.agentId,
          description: 'Live Session Agent resolved by the Host lookup and session authorization.',
        },
        { name: 'text', wire: 'text', source: 'json', codec: codecs.text },
      ],
      cancellation: { parameter: 'signal' },
      result: codecs.result,
      description: 'Enhance the exact current draft once using the model currently selected for this session.',
    },
  ];

  return {
    package: PACKAGE_NAME,
    face: 'host',
    schemas: [],
    model: { services: [], events: [], objects: [] },
    invocations,
  };
}

function createClientContribution(codecs) {
  const host = createContribution(codecs);
  return { package: PACKAGE_NAME, descriptors: host.invocations };
}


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
function createController({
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


const NS = 'promptEnhancer';
const zh = {
  action: '增强提示词',
  loading: '正在增强当前草稿…',
  loadingHint: '模型正在生成，通常十几秒到一分钟，可以随时取消。',
  cancel: '取消',
  restoreOriginal: '恢复原文',
  emptyDraft: '请先输入草稿。',
  sessionBusy: '会话正在运行，请稍候。',
  inputLocked: '当前输入已锁定。',
  sessionUnavailable: '当前会话不可用。',
  serviceUnavailable: '增强服务不可用。',
  draftTooLong: `草稿超过 ${LIMITS.draftMax.toLocaleString('en-US')} 字符上限。`,
  error_MODEL_NOT_SELECTED: '当前会话还没有选择模型，请先在输入框选择模型。',
  error_EMPTY_INPUT: '请先输入草稿。',
  error_INPUT_TOO_LONG: `草稿超过 ${LIMITS.draftMax.toLocaleString('en-US')} 字符上限，未发送。`,
  error_SERVICE_UNAVAILABLE: '增强服务不可用。',
  error_ENHANCE_PENDING: '上一次增强还在收尾，请稍候再试。',
  error_SESSION_RUNNING: '会话正在运行，请等本轮结束后再增强。',
  error_AGENT_BUSY: '会话正在运行，当前请求未发送；请等待后再试。',
  error_AGENT_NOT_LIVE: '目标会话已不可用，请切换会话后重试。',
  error_EMPTY_RESPONSE: '模型没有返回可用的文本结果。',
  error_INCOMPLETE_RESPONSE: '模型响应未正常完成，未显示不完整结果。',
  error_TIMEOUT: '请求超时，未自动重试。',
  error_PROVIDER_ERROR: '模型调用失败，未自动重试。',
  error_PROVIDER_BUSY: '当前会话模型繁忙或额度不足，请稍后重试或切换会话模型。',
  error_PROVIDER_CONFIG: '当前会话模型拒绝了请求，请切换模型或检查该线路配置。',
  error_RESPONSE_TRUNCATED: '输出达到长度上限，未用不完整结果替换草稿。',
  error_REASONING_TRUNCATED: '模型把输出额度用在了推理上，未生成可见文本；请降低推理强度或切换模型后重试。',
  error_INVALID_RESPONSE: '返回结果格式异常，请重试。',
  error_DRAFT_CHANGED: '草稿已变化，未覆盖你的新内容。请重试。',
  error_DRAFT_WRITE_FAILED: '无法更新输入框，请重试。',
  error_CANCELLED: '请求已取消。',
  error_PLUGIN_DISPOSED: '增强插件正在卸载或已不可用。',
  error_gateway_cancelled: '请求已取消。',
  error_request: '请求失败，请重新点击后重试。',
};

const en = {
  action: 'Enhance prompt',
  loading: 'Enhancing the current draft…',
  loadingHint: 'The model is responding; it usually takes 10–60 seconds. You can cancel at any time.',
  cancel: 'Cancel',
  restoreOriginal: 'Restore original',
  emptyDraft: 'Enter a draft first.',
  sessionBusy: 'The session is running. Please wait.',
  inputLocked: 'The current input is locked.',
  sessionUnavailable: 'This session is unavailable.',
  serviceUnavailable: 'Enhancement service unavailable.',
  draftTooLong: `The draft exceeds ${LIMITS.draftMax.toLocaleString('en-US')} characters.`,
  error_MODEL_NOT_SELECTED: 'No model is selected for this session. Choose one in the input bar first.',
  error_EMPTY_INPUT: 'Enter a draft first.',
  error_INPUT_TOO_LONG: `The draft exceeds ${LIMITS.draftMax.toLocaleString('en-US')} characters and was not sent.`,
  error_SERVICE_UNAVAILABLE: 'Enhancement service unavailable.',
  error_ENHANCE_PENDING: 'The previous enhancement is still finishing. Try again in a moment.',
  error_SESSION_RUNNING: 'The session is running a turn. Enhance again once it ends.',
  error_AGENT_BUSY: 'The session is busy and the request was not sent. Try again when it is idle.',
  error_AGENT_NOT_LIVE: 'The target session is no longer available. Switch sessions and try again.',
  error_EMPTY_RESPONSE: 'The model returned no usable text.',
  error_INCOMPLETE_RESPONSE: 'The model response did not finish normally. Partial output is not shown.',
  error_TIMEOUT: 'The request timed out. It was not retried automatically.',
  error_PROVIDER_ERROR: 'The model request failed. It was not retried automatically.',
  error_PROVIDER_BUSY: 'The selected session model is busy or out of quota. Try again later or switch models.',
  error_PROVIDER_CONFIG: 'The selected session model rejected the request. Switch models or check that route configuration.',
  error_RESPONSE_TRUNCATED: 'The output reached its length limit. The incomplete result was not used to replace the draft.',
  error_REASONING_TRUNCATED: 'The model used its output budget for reasoning and produced no visible text. Lower the reasoning effort or switch models and try again.',
  error_INVALID_RESPONSE: 'The response format was invalid. Try again.',
  error_DRAFT_CHANGED: 'The draft changed while enhancing, so your new text was not overwritten. Try again.',
  error_DRAFT_WRITE_FAILED: 'Could not update the input box. Try again.',
  error_CANCELLED: 'The request was cancelled.',
  error_PLUGIN_DISPOSED: 'The enhancement plugin is unloading or unavailable.',
  error_gateway_cancelled: 'The request was cancelled.',
  error_request: 'The request failed. Click again to retry.',
};

const CSS = `
.dsh-pe-entry{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:32px;height:32px;--dsh-pe-ink:var(--dsw-alias-label-primary,#00232c);--dsh-pe-bg:var(--dsw-alias-bg-layer-1,#e7f0f2);--dsh-pe-hover:var(--dsw-alias-bg-layer-2,#d8e9ed);--dsh-pe-tip:var(--dsw-alias-label-secondary,#405a61)}
.dsh-pe-trigger{appearance:none;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:0;border-radius:999px;background:var(--dsh-pe-bg);color:var(--dsh-pe-ink);cursor:pointer;transition:background .15s ease,transform .15s ease}
.dsh-pe-trigger:hover:not(:disabled){background:var(--dsh-pe-hover)}
.dsh-pe-trigger:active:not(:disabled){transform:scale(.94)}
.dsh-pe-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pe-trigger:disabled{opacity:.42;cursor:not-allowed}
.dsh-pe-trigger[data-state='error']{--dsh-pe-bg:var(--dsw-alias-bg-layer-1,#fdecec);--dsh-pe-hover:var(--dsw-alias-bg-layer-2,#fbdad9);--dsh-pe-ink:var(--dsw-alias-state-error-primary,#b42318)}
.dsh-pe-icon{display:block;width:18px;height:18px;pointer-events:none}
.dsh-pe-spin{animation:dsh-pe-rotate .9s linear infinite}
@keyframes dsh-pe-rotate{to{transform:rotate(360deg)}}
.dsh-pe-tooltip{position:absolute;left:50%;bottom:calc(100% + 8px);z-index:80;width:max-content;max-width:min(288px,72vw);padding:6px 10px;border-radius:8px;background:var(--dsh-pe-tip);color:#fff;font-size:12px;font-weight:500;line-height:18px;white-space:normal;text-align:left;pointer-events:none;opacity:0;visibility:hidden;transform:translate(-50%,3px);transition:opacity .12s ease,transform .12s ease,visibility .12s}
.dsh-pe-entry:hover .dsh-pe-tooltip,.dsh-pe-trigger:focus-visible+.dsh-pe-tooltip{opacity:1;visibility:visible;transform:translate(-50%,0)}
.dsh-pe-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (prefers-reduced-motion:reduce){.dsh-pe-spin{animation:none}.dsh-pe-trigger,.dsh-pe-tooltip{transition:none}}
`;

function errorText(t, error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const key = `error_${code.replaceAll('/', '_')}`;
  const value = t(key);
  if (value && value !== key) return value;
  return t('error_request');
}

function createView(React, dependencies) {
  const h = React.createElement;
  function PromptEnhancerView(props) {
    return h(PromptEnhancerSessionView, { ...props, key: props.sessionId });
  }
  function PromptEnhancerSessionView(props) {
    const { useInput, useSession, inputActions, sessionId, t: translate } = props;
    const t = typeof translate === 'function' ? translate : key => key;
    const input = useInput(snapshot => snapshot) ?? {};
    const running = useSession(snapshot => snapshot.running) ?? false;
    const removed = useSession(snapshot => snapshot.removed) ?? false;
    const openState = useSession(snapshot => snapshot.openState) ?? 'closed';
    const inputRef = React.useRef(input);
    inputRef.current = input;
    const inputActionsRef = React.useRef(inputActions);
    inputActionsRef.current = inputActions;
    const controllerRef = React.useRef(null);
    if (controllerRef.current === null) {
      controllerRef.current = createController({
        sessionId,
        enhance: dependencies.remote
          ? (id, text, signal) => dependencies.remote.enhance(id, text, signal)
          : async () => ({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: '' } }),
        getDraft: () => ({
          text: typeof inputRef.current.draft === 'string' ? inputRef.current.draft : '',
          revision: inputRef.current.draftRev ?? inputRef.current.revision,
        }),
        setDraft: text => {
          const actions = inputActionsRef.current;
          if (!actions || typeof actions.setDraft !== 'function') throw new Error('Draft actions unavailable');
          return actions.setDraft(text);
        },
      });
    }
    const controller = controllerRef.current;
    const [state, setState] = React.useState(() => controller.getSnapshot());
    React.useEffect(() => {
      setState(controller.getSnapshot());
      return controller.subscribe(() => setState(controller.getSnapshot()));
    }, [controller]);

    React.useEffect(() => () => { void controller.dispose(); }, [controller]);

    const phase = state.phase;
    const draft = typeof input.draft === 'string' ? input.draft : '';
    React.useEffect(() => {
      controller.noteDraft(draft);
    }, [controller, draft]);

    let disabledReason = null;
    if (!dependencies.available || !dependencies.remote) disabledReason = t('serviceUnavailable');
    else if (draft.length > LIMITS.draftMax) disabledReason = t('draftTooLong');
    else if (removed || openState !== 'open') disabledReason = t('sessionUnavailable');
    else if (running && phase !== 'loading') disabledReason = t('sessionBusy');
    else if (input.phase && input.phase !== 'plain') disabledReason = t('inputLocked');
    else if (!draft.trim()) disabledReason = t('emptyDraft');

    const hasOriginal = Boolean(state.originalDraft);
    const canRestore = hasOriginal && !removed && openState === 'open';
    const canStart = disabledReason === null && !hasOriginal && phase !== 'loading';
    const runEnhancement = () => {
      const expectedDraftRev = input.draftRev ?? input.revision;
      void controller.start(draft).then(ok => {
        if (ok) void controller.applyResult(expectedDraftRev);
      });
    };

    const errorMessage = phase === 'error' ? errorText(t, state.error) : null;
    const stateName = phase === 'loading' ? 'loading' : hasOriginal ? 'success' : phase === 'error' ? 'error' : 'idle';
    const tip = phase === 'loading'
      ? [t('cancel'), t('loadingHint')].join(' · ')
      : hasOriginal
        ? t('restoreOriginal')
        : errorMessage
          ? errorMessage
          : draft.trim() && disabledReason
            ? `${t('action')}：${disabledReason}`
            : t('action');
    const accessibleLabel = phase === 'loading'
      ? `${t('cancel')}：${t('loading')}`
      : hasOriginal
        ? t('restoreOriginal')
        : errorMessage
          ? `${t('action')}：${errorMessage}`
          : disabledReason
            ? `${t('action')}：${disabledReason}`
            : t('action');
    const svg = (children, className = 'dsh-pe-icon') => h('svg', {
      className, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', focusable: 'false',
      stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round',
    }, children);
    const icon = phase === 'loading'
      ? svg([
          h('circle', { key: 'track', cx: 12, cy: 12, r: 8, opacity: 0.25 }),
          h('path', { key: 'arc', d: 'M12 4a8 8 0 0 1 8 8' }),
        ], 'dsh-pe-icon dsh-pe-spin')
      : hasOriginal
        ? svg([
            h('path', { key: 'arrow', d: 'M9 7 5 11l4 4' }),
            h('path', { key: 'return', d: 'M5 11h8a5 5 0 0 1 5 5v1' }),
          ])
        : phase === 'error'
          ? svg([
              h('path', { key: 'outer', d: 'M20 11a8 8 0 0 0-14.6-4.4L4 8' }),
              h('path', { key: 'top', d: 'M4 4v4h4' }),
              h('path', { key: 'inner', d: 'M4 13a8 8 0 0 0 14.6 4.4L20 16' }),
              h('path', { key: 'bottom', d: 'M20 20v-4h-4' }),
            ])
          : svg(h('path', { d: 'M12 3c.8 5.3 3.7 8.2 9 9-5.3.8-8.2 3.7-9 9-.8-5.3-3.7-8.2-9-9 5.3-.8 8.2-3.7 9-9Z' }));
    const disabled = phase === 'loading' ? false : hasOriginal ? !canRestore : !canStart;
    const action = h('button', {
      type: 'button', className: 'dsh-pe-trigger', 'data-state': stateName,
      'aria-label': accessibleLabel,
      'aria-busy': phase === 'loading' ? 'true' : undefined, disabled,
      onClick: () => {
        if (phase === 'loading') controller.cancel();
        else if (hasOriginal) { if (canRestore) void controller.restoreOriginal(); }
        else if (canStart) runEnhancement();
      },
    }, icon);
    const announcement = phase === 'loading' ? t('loadingHint') : errorMessage ?? '';

    return h(React.Fragment, null,
      h('style', null, CSS),
      h('div', { className: 'dsh-pe-entry', 'data-state': stateName },
        action,
        h('span', { className: 'dsh-pe-tooltip', role: 'tooltip', 'aria-hidden': 'true' }, tip),
        h('span', {
          className: 'dsh-pe-sr', role: phase === 'error' ? 'alert' : 'status',
          'aria-live': phase === 'error' ? 'assertive' : 'polite',
        }, announcement),
      ),
    );
  }
  return PromptEnhancerView;
}

    return {
      inject: ['slots', 'locale', 'remote'],
      async apply(ctx) {
        let remote = null;
        let available = false;
        try {
          await ctx.remote.$mount(createClientContribution(createCodecs()));
          remote = ctx.get('remote.promptEnhancer');
          if (!remote) throw new Error('Remote namespace did not become available');
          available = true;
        } catch (error) {
          try { ctx.logger?.error?.('prompt enhancer: remote mount unavailable: %s', error instanceof Error ? error.message : String(error)); } catch {}
        }
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'prompt enhancer: dictionaries');
        const View = createView(React, { get available() { return available; }, get remote() { return remote; } });
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'prompt-enhancer',
          order: 30,
          locale: NS,
        }, View));
      },
    };
  },
});
