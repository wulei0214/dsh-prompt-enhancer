window.__ModuleLoader__.load({
  id: '@local/dsh-prompt-enhancer',
  factory(require) {
    'use strict';
    const React = require('react');
const PACKAGE_NAME = '@local/dsh-prompt-enhancer';
const NAMESPACE = 'promptEnhancer';
const SESSION_ID_TYPE = '@deepseek-ai/dsh-session/types#SessionId';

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

function integerParser() {
  return {
    parse(value) {
      if (!Number.isInteger(value) || value < 0) throw new TypeError('Expected a non-negative integer');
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
  const text = strict('string', stringParser(1, 20000), 'Current draft text only.');
  const revision = strict('string', stringParser(1, 128), 'Displayed configuration revision.');
  const config = strict('@local/dsh-prompt-enhancer/types#EnhancerConfig', objectParser({
    provider: stringParser(0, 512),
    model: stringParser(0, 1024),
    revision: stringParser(1, 128),
    ready: booleanParser(),
    confirmedFree: booleanParser(),
    maxTokens: integerParser(),
  }), 'Current prompt enhancer route and readiness.');
  const result = strict('@local/dsh-prompt-enhancer/types#EnhancementResult', objectParser({
    text: stringParser(1, Number.MAX_SAFE_INTEGER),
    provider: stringParser(1, 512),
    model: stringParser(1, 1024),
    usageReported: booleanParser(),
  }), 'Editable enhancement result; usageReported indicates whether the model stream included usage.');
  return {
    agentId: strict(SESSION_ID_TYPE, stringParser(1, 512), 'Live Session Agent identity.'),
    text,
    revision,
    config,
    result,
  };
}

function createContribution(codecs) {
  for (const name of ['agentId', 'text', 'revision', 'config', 'result']) {
    if (codecs?.[name]?.mode !== 'strict' || typeof codecs[name].create !== 'function'
        || typeof codecs[name].typeSymbol !== 'string') {
      throw new TypeError(`Missing strict Typert codec: ${name}`);
    }
  }

  const invocations = [
    {
      id: `${PACKAGE_NAME}#${NAMESPACE}/getConfig`,
      service: NAMESPACE,
      namespace: NAMESPACE,
      method: 'getConfig',
      invocation: { kind: 'direct' },
      parameters: [],
      result: codecs.config,
      description: 'Read the configured prompt enhancement route and readiness.',
    },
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
        { name: 'revision', wire: 'revision', source: 'json', codec: codecs.revision },
      ],
      cancellation: { parameter: 'signal' },
      result: codecs.result,
      description: 'Enhance the exact current draft once using the explicitly confirmed route.',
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
function createController({
  sessionId,
  getConfig,
  enhance,
  copy,
  createAbort = () => new AbortController(),
}) {
  if (typeof sessionId !== 'string' || !sessionId) throw new TypeError('sessionId is required');
  if (typeof getConfig !== 'function' || typeof enhance !== 'function') {
    throw new TypeError('Remote dependencies are required');
  }
  const listeners = new Set();
  let disposed = false;
  let active;
  let requestSeq = 0;
  let configSeq = 0;
  let copySeq = 0;
  let currentSessionId = sessionId;
  let state = Object.freeze({
    phase: 'idle',
    config: EMPTY_CONFIG,
    configLoaded: false,
    configError: null,
    requestModel: null,
    result: null,
    text: '',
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

  function close() {
    if (disposed) return;
    if (active) {
      active.controller.abort();
      active = undefined;
      ++requestSeq;
    }
    ++copySeq;
    set({
      phase: 'idle', requestModel: null, result: null, text: '', error: null, copyStatus: 'idle',
    });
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
    listeners.clear();
  }

  return {
    get sessionId() { return currentSessionId; },
    getSnapshot, subscribe, refreshConfig, start, cancel, close, setText, copyResult, dispose,
  };
}

const NS = 'promptEnhancer';
const zh = {
  action: '增强提示词',
  title: '增强提示词',
  loading: '正在增强当前草稿…',
  loadingHint: '模型正在生成，可以随时取消。',
  cancel: '取消',
  resultTitle: '增强结果',
  editableLabel: '可编辑的增强结果',
  originalKept: '原草稿保持不变。请复制结果后自行替换。',
  copy: '复制结果',
  copied: '已复制',
  copyFailed: '复制失败，请手动选择并复制上面的文字。',
  close: '关闭',
  cancelledTitle: '已取消',
  cancelledDesc: '已取消，不显示不完整的结果。',
  errorTitle: '未能完成增强',
  retry: '重试',
  usageWarning: '模型未返回用量信息，本次用量可能未计入统计。',
  requestModel: '本次模型：',
  currentModel: '当前模型：',
  unconfigured: '未配置模型',
  unconfirmed: '未确认该路由免费',
  invalidConfig: '配置无效',
  readingConfig: '正在读取模型配置…',
  sessionBusy: '会话正在运行，请稍候。',
  inputLocked: '当前输入已锁定。',
  sessionUnavailable: '当前会话不可用。',
  serviceUnavailable: '增强服务不可用。',
  configUnavailable: '无法读取模型配置。',
  draftTooLong: '草稿超过 20,000 字符上限。',
  clickHint: '点击仅发送当前草稿一次',
  error_CONFIG_NOT_READY: '请先在插件配置中明确设置 provider/model，并确认该路由免费。',
  error_CONFIG_CHANGED: '模型配置已变化，请确认新模型后重新点击。',
  error_CONFIG_UNAVAILABLE: '无法读取模型配置，请稍后重试。',
  error_EMPTY_INPUT: '请先输入草稿。',
  error_INPUT_TOO_LONG: '草稿超过 20,000 字符上限，未发送。',
  error_INVALID_CONFIG: '插件配置无效，请检查上限和偏好长度。',
  error_AGENT_BUSY: '会话正在运行，当前请求未发送；请等待后再试。',
  error_AGENT_NOT_LIVE: '目标会话已不可用，请切换会话后重试。',
  error_EMPTY_RESPONSE: '模型没有返回可用的文本结果。',
  error_INCOMPLETE_RESPONSE: '模型响应未正常完成，未显示不完整结果。',
  error_TIMEOUT: '请求超时，未自动重试。',
  error_PROVIDER_ERROR: '模型调用失败，未自动重试。',
  error_INVALID_RESPONSE: '返回结果格式异常，请重试。',
  error_CANCELLED: '请求已取消。',
  error_PLUGIN_DISPOSED: '增强插件正在卸载或已不可用。',
  error_gateway_cancelled: '请求已取消。',
  error_request: '请求失败，请重新点击后重试。',
  settingsHint: '只填写你已确认免费的路由。模型与免费确认值必须逐字一致；修改路由后要重新确认。',
  settingsPresetLabel: '优先选择智谱 GLM 免费模型（可选）',
  settingsPresetCustom: '自定义路由 / 手动填写',
  settingsPresetHint: '选择后只会填入提供商与模型，不会自动勾选免费确认，也不会发起请求；请核实免费后手动确认并保存。',
  settingsProvider: '提供商（provider）',
  settingsModel: '模型（model）',
  settingsMaxTokens: '输出上限（maxTokens）',
  settingsMaxTokensHint: '256–8192 的整数，默认 2048。',
  settingsPreference: '可选偏好',
  settingsPreferenceHint: '最多 1000 字符；留空表示不使用额外偏好。',
  settingsFreeConfirm: '我已确认上面的提供商与模型路由免费',
  settingsFreeHint: '勾选后，保存时会把免费确认写入当前精确路由。更改提供商或模型后需要重新勾选。',
  settingsSave: '保存',
  settingsSaving: '正在保存配置…',
  settingsSaved: '已保存。',
  settingsSaveFailed: '保存失败，请检查输入后重试。',
  settingsInvalidMaxTokens: '输出上限必须是 256 到 8192 的整数。',
  settingsInvalidPreference: '偏好不能超过 1000 字符。',
  settingsLoading: '正在读取配置…',
  settingsUnavailable: '当前无法编辑这项配置。',
  settingsSummaryUnconfigured: '未配置模型',
  settingsSummaryFree: '已确认免费',
  settingsSummaryUnconfirmed: '未确认免费',
};

const en = {
  action: 'Enhance prompt',
  title: 'Enhance prompt',
  loading: 'Enhancing the current draft…',
  loadingHint: 'The model is responding. You can cancel at any time.',
  cancel: 'Cancel',
  resultTitle: 'Enhanced result',
  editableLabel: 'Editable enhanced result',
  originalKept: 'Your original draft is unchanged. Copy this result and replace it yourself if you want to.',
  copy: 'Copy result',
  copied: 'Copied',
  copyFailed: 'Copy failed. Select the text above and copy it manually.',
  close: 'Close',
  cancelledTitle: 'Cancelled',
  cancelledDesc: 'Cancelled. Partial output is not shown.',
  errorTitle: 'Enhancement not completed',
  retry: 'Retry',
  usageWarning: 'The model did not report usage. This request may be missing from usage accounting.',
  requestModel: 'Model for this request: ',
  currentModel: 'Current model: ',
  unconfigured: 'No model configured',
  unconfirmed: 'This route is not confirmed as free',
  invalidConfig: 'Invalid configuration',
  readingConfig: 'Reading model configuration…',
  sessionBusy: 'The session is running. Please wait.',
  inputLocked: 'The current input is locked.',
  sessionUnavailable: 'This session is unavailable.',
  serviceUnavailable: 'Enhancement service unavailable.',
  configUnavailable: 'Could not read model configuration.',
  draftTooLong: 'The draft exceeds 20,000 characters.',
  clickHint: 'One click sends the current draft once',
  error_CONFIG_NOT_READY: 'Choose provider/model in the plugin configuration and confirm that this route is free.',
  error_CONFIG_CHANGED: 'The model configuration changed. Review the new model and click again.',
  error_CONFIG_UNAVAILABLE: 'Could not read model configuration. Try again later.',
  error_EMPTY_INPUT: 'Enter a draft first.',
  error_INPUT_TOO_LONG: 'The draft exceeds 20,000 characters and was not sent.',
  error_INVALID_CONFIG: 'The plugin configuration is invalid. Check the token limit and preference length.',
  error_AGENT_BUSY: 'The session is busy and the request was not sent. Try again when it is idle.',
  error_AGENT_NOT_LIVE: 'The target session is no longer available. Switch sessions and try again.',
  error_EMPTY_RESPONSE: 'The model returned no usable text.',
  error_INCOMPLETE_RESPONSE: 'The model response did not finish normally. Partial output is not shown.',
  error_TIMEOUT: 'The request timed out. It was not retried automatically.',
  error_PROVIDER_ERROR: 'The model request failed. It was not retried automatically.',
  error_INVALID_RESPONSE: 'The response format was invalid. Try again.',
  error_CANCELLED: 'The request was cancelled.',
  error_PLUGIN_DISPOSED: 'The enhancement plugin is unloading or unavailable.',
  error_gateway_cancelled: 'The request was cancelled.',
  error_request: 'The request failed. Click again to retry.',
  settingsHint: 'Enter only a route you have verified as free. The model and free confirmation must match exactly; re-confirm after changing the route.',
  settingsPresetLabel: 'Preferred Zhipu GLM free models (optional)',
  settingsPresetCustom: 'Custom route / enter manually',
  settingsPresetHint: 'Choosing one only fills the provider and model. It does not confirm the route as free or send a request; verify it, confirm manually, and save.',
  settingsProvider: 'Provider',
  settingsModel: 'Model',
  settingsMaxTokens: 'Output limit (maxTokens)',
  settingsMaxTokensHint: 'Integer from 256 to 8192; default 2048.',
  settingsPreference: 'Optional preference',
  settingsPreferenceHint: 'Up to 1,000 characters. Leave empty for no extra preference.',
  settingsFreeConfirm: 'I have confirmed that the provider and model route above is free',
  settingsFreeHint: 'When checked, saving writes the free confirmation for this exact route. Changing the provider or model requires checking it again.',
  settingsSave: 'Save',
  settingsSaving: 'Saving configuration…',
  settingsSaved: 'Saved.',
  settingsSaveFailed: 'Save failed. Check the input and try again.',
  settingsInvalidMaxTokens: 'The output limit must be an integer from 256 to 8192.',
  settingsInvalidPreference: 'The preference must be 1,000 characters or fewer.',
  settingsLoading: 'Reading configuration…',
  settingsUnavailable: 'This configuration cannot be edited right now.',
  settingsSummaryUnconfigured: 'No model configured',
  settingsSummaryFree: 'Confirmed free',
  settingsSummaryUnconfirmed: 'Not confirmed free',
};

const CSS = `
.dsh-pe-entry{display:flex;align-items:center;gap:6px;min-width:0;height:100%}
.dsh-pe-trigger{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:8px;padding:5px 9px;font:inherit;font-size:12px;font-weight:500;line-height:18px;white-space:nowrap;cursor:pointer}
.dsh-pe-trigger:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.dsh-pe-trigger:focus-visible,.dsh-pe-button:focus-visible,.dsh-pe-close:focus-visible,.dsh-pe-textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pe-trigger:disabled,.dsh-pe-button:disabled{opacity:.55;cursor:not-allowed}
.dsh-pe-model{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dsh-pe-reason{max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dsh-pe-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.dsh-pe-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:color-mix(in srgb,var(--dsw-alias-bg-base) 66%,transparent)}
.dsh-pe-dialog{display:flex;flex-direction:column;width:min(620px,calc(100vw - 32px));max-height:min(78dvh,720px);box-sizing:border-box;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;outline:none;overflow:hidden}
.dsh-pe-header{display:flex;align-items:flex-start;gap:12px;padding:16px 18px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);min-width:0}
.dsh-pe-heading{flex:1;min-width:0}
.dsh-pe-title{margin:0;font-size:16px;line-height:22px;font-weight:600}
.dsh-pe-route{margin-top:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-pe-close{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;width:28px;height:28px;font-size:20px;line-height:24px;cursor:pointer;flex:none}
.dsh-pe-close:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.dsh-pe-body{padding:16px 18px;overflow:auto;display:flex;flex-direction:column;gap:10px;min-height:0}
.dsh-pe-label{margin:0;font-size:13px;font-weight:600}
.dsh-pe-text{font-size:13px;color:var(--dsw-alias-label-secondary);line-height:20px}
.dsh-pe-textarea{width:100%;min-height:180px;resize:vertical;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:10px 12px;font:inherit;font-size:13px;line-height:20px}
.dsh-pe-warning,.dsh-pe-error{border:1px solid var(--dsw-alias-state-warn-primary);border-radius:8px;padding:8px 10px;font-size:12px;line-height:18px;background:var(--dsw-alias-bg-layer-2)}
.dsh-pe-error{border-color:var(--dsw-alias-state-error-primary);font-size:13px}
.dsh-pe-progress{height:3px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dsh-pe-progress::after{content:'';display:block;width:38%;height:100%;background:var(--dsw-alias-brand-primary);animation:dsh-pe-indeterminate 1.3s ease-in-out infinite}
@keyframes dsh-pe-indeterminate{0%{transform:translateX(-110%)}100%{transform:translateX(290%)}}
.dsh-pe-status{min-height:18px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-success-primary)}
.dsh-pe-status[data-error='true']{color:var(--dsw-alias-state-error-primary)}
.dsh-pe-footer{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:12px 18px 16px;border-top:1px solid var(--dsw-alias-border-l1)}
.dsh-pe-button{appearance:none;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);padding:6px 12px;font:inherit;font-size:13px;line-height:20px;cursor:pointer}
.dsh-pe-button:hover:not(:disabled){border-color:var(--dsw-alias-border-l2)}
.dsh-pe-button[data-primary='true']{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
@media (max-width:480px){.dsh-pe-entry{gap:4px}.dsh-pe-model{max-width:96px}.dsh-pe-reason{max-width:110px}.dsh-pe-trigger{padding:4px 7px}.dsh-pe-overlay{padding:8px}.dsh-pe-dialog{width:calc(100vw - 16px);max-height:calc(100dvh - 16px)}.dsh-pe-header{padding:12px 12px 10px}.dsh-pe-body{padding:12px}.dsh-pe-footer{padding:10px 12px 12px}.dsh-pe-textarea{min-height:150px}}
@media (prefers-reduced-motion:reduce){.dsh-pe-progress::after{animation:none;width:100%}}
`;

function errorText(t, error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const key = `error_${code.replaceAll('/', '_')}`;
  const value = t(key);
  if (value && value !== key) return value;
  return t('error_request');
}

function modelText(config) {
  return config.provider && config.model ? `${config.provider}/${config.model}` : null;
}

function createView(React, dependencies) {
  const h = React.createElement;
  function PromptEnhancerView(props) {
    return h(PromptEnhancerSessionView, { ...props, key: props.sessionId });
  }
  function PromptEnhancerSessionView(props) {
    const { useInput, useSession, useDocumentPortal, sessionId, t: translate } = props;
    const t = typeof translate === 'function' ? translate : key => key;
    const input = useInput(snapshot => snapshot) ?? {};
    const running = useSession(snapshot => snapshot.running) ?? false;
    const removed = useSession(snapshot => snapshot.removed) ?? false;
    const openState = useSession(snapshot => snapshot.openState) ?? 'closed';
    const Portal = useDocumentPortal();
    const controllerRef = React.useRef(null);
    if (controllerRef.current === null) {
      controllerRef.current = createController({
        sessionId,
        getConfig: dependencies.remote
          ? () => dependencies.remote.getConfig()
          : async () => ({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: '' } }),
        enhance: dependencies.remote
          ? (id, text, revision, signal) => dependencies.remote.enhance(id, text, revision, signal)
          : async () => ({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: '' } }),
        copy: async text => {
          if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
          await navigator.clipboard.writeText(text);
        },
      });
    }
    const controller = controllerRef.current;
    const [state, setState] = React.useState(() => controller.getSnapshot());
    React.useEffect(() => {
      setState(controller.getSnapshot());
      return controller.subscribe(() => setState(controller.getSnapshot()));
    }, [controller]);
    const triggerRef = React.useRef(null);
    const entryRef = React.useRef(null);
    const dialogRef = React.useRef(null);
    const textareaRef = React.useRef(null);
    const previousPhase = React.useRef(state.phase);
    const uid = React.useId();

    React.useEffect(() => {
      void controller.refreshConfig();
      const refresh = () => { void controller.refreshConfig(); };
      const timer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh();
      }, 2000);
      if (typeof window !== 'undefined') window.addEventListener('focus', refresh);
      return () => {
        clearInterval(timer);
        if (typeof window !== 'undefined') window.removeEventListener('focus', refresh);
      };
    }, [controller]);

    React.useEffect(() => () => { void controller.dispose(); }, [controller]);

    const phase = state.phase;
    const isOpen = phase !== 'idle';
    React.useEffect(() => {
      const previous = previousPhase.current;
      previousPhase.current = phase;
      if (typeof document === 'undefined') return;
      if (phase === 'success') {
        if (previous === 'idle' || previous === 'loading') textareaRef.current?.focus();
      } else if (phase !== 'idle') {
        const dialog = dialogRef.current;
        if (dialog && (previous === 'idle' || !dialog.contains(document.activeElement))) dialog.focus();
      } else if (phase === 'idle' && previous !== 'idle') {
        const trigger = triggerRef.current;
        if (trigger && !trigger.disabled) trigger.focus();
        else entryRef.current?.focus();
      }
    }, [phase]);

    React.useEffect(() => {
      if (!isOpen || typeof document === 'undefined') return undefined;
      const onKeyDown = event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          controller.close();
          return;
        }
        if (event.key !== 'Tab') return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(dialog.querySelectorAll(
          'button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[href],[tabindex]:not([tabindex="-1"])',
        )).filter(node => node.getAttribute('aria-hidden') !== 'true');
        if (focusable.length === 0) {
          event.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && (active === first || active === dialog)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      };
      document.addEventListener('keydown', onKeyDown, true);
      return () => document.removeEventListener('keydown', onKeyDown, true);
    }, [isOpen, controller]);

    const draft = typeof input.draft === 'string' ? input.draft : '';
    if (!draft.trim()) return null;

    const config = state.config;
    const currentModel = modelText(config);
    let disabledReason = null;
    if (!dependencies.available || !dependencies.remote) disabledReason = t('serviceUnavailable');
    else if (!state.configLoaded && !state.configError) disabledReason = t('readingConfig');
    else if (state.configError) disabledReason = t('configUnavailable');
    else if (!config.provider || !config.model) disabledReason = t('unconfigured');
    else if (!config.confirmedFree) disabledReason = t('unconfirmed');
    else if (!config.ready) disabledReason = t('invalidConfig');
    else if (draft.length > 20000) disabledReason = t('draftTooLong');
    else if (removed || openState !== 'open') disabledReason = t('sessionUnavailable');
    else if (running) disabledReason = t('sessionBusy');
    else if (input.phase && input.phase !== 'plain') disabledReason = t('inputLocked');
    const canStart = disabledReason === null;
    const titleId = `${uid}-title`;
    const descriptionId = `${uid}-desc`;
    const reasonId = `${uid}-reason`;
    const modelLabel = currentModel ?? t('unconfigured');
    const showReason = disabledReason && disabledReason !== t('unconfigured') && disabledReason !== modelLabel;

    let modal = null;
    if (isOpen && Portal) {
      const requestModel = state.requestModel;
      const showsRequestModel = phase === 'loading' || phase === 'success';
      const shownModel = showsRequestModel && requestModel ? `${requestModel.provider}/${requestModel.model}` : null;
      const headingLabel = showsRequestModel ? t('requestModel') : t('currentModel');
      const route = `${headingLabel}${shownModel ?? modelLabel}`;
      let content;
      if (phase === 'loading') {
        content = [
          h('p', { key: 'loading', className: 'dsh-pe-label', role: 'status', 'aria-live': 'polite' }, t('loading')),
          h('div', { key: 'bar', className: 'dsh-pe-progress', role: 'progressbar', 'aria-label': t('loading') }),
          h('div', { key: 'hint', className: 'dsh-pe-text' }, t('loadingHint')),
        ];
      } else if (phase === 'success' && state.result) {
        content = [
          h('label', { key: 'label', className: 'dsh-pe-label', htmlFor: `${uid}-result` }, t('resultTitle')),
          h('textarea', {
            key: 'text', id: `${uid}-result`, ref: textareaRef, className: 'dsh-pe-textarea',
            value: state.text, 'aria-label': t('editableLabel'), rows: 8, spellCheck: false,
            onChange: event => controller.setText(event.target.value),
          }),
          h('div', { key: 'kept', className: 'dsh-pe-text' }, t('originalKept')),
          ...(state.result.usageReported ? [] : [
            h('div', { key: 'usage', className: 'dsh-pe-warning', role: 'note' }, t('usageWarning')),
          ]),
        ];
      } else if (phase === 'cancelled') {
        content = [
          h('p', { key: 'cancelled', className: 'dsh-pe-label' }, t('cancelledTitle')),
          h('div', { key: 'desc', className: 'dsh-pe-text' }, t('cancelledDesc')),
        ];
      } else {
        content = [
          h('p', { key: 'error-title', className: 'dsh-pe-label' }, t('errorTitle')),
          h('div', { key: 'error', className: 'dsh-pe-error', role: 'alert' }, errorText(t, state.error)),
        ];
      }

      let footer;
      if (phase === 'loading') {
        footer = h('button', {
          type: 'button', className: 'dsh-pe-button', onClick: () => controller.cancel(),
        }, t('cancel'));
      } else if (phase === 'success') {
        footer = [
          h('button', {
            key: 'copy', type: 'button', className: 'dsh-pe-button', 'data-primary': 'true',
            disabled: !state.text, onClick: () => { void controller.copyResult(); },
          }, t('copy')),
          h('button', {
            key: 'close', type: 'button', className: 'dsh-pe-button', onClick: () => controller.close(),
          }, t('close')),
        ];
      } else if (phase === 'error') {
        footer = [
          h('button', {
            key: 'retry', type: 'button', className: 'dsh-pe-button', 'data-primary': 'true',
            disabled: !draft.trim(), onClick: () => { void controller.start(draft); },
          }, t('retry')),
          h('button', {
            key: 'close', type: 'button', className: 'dsh-pe-button', onClick: () => controller.close(),
          }, t('close')),
        ];
      } else {
        footer = h('button', {
          type: 'button', className: 'dsh-pe-button', onClick: () => controller.close(),
        }, t('close'));
      }

      modal = h(Portal, null, h('div', { className: 'dsh-pe-overlay' },
        h('div', {
          ref: dialogRef, className: 'dsh-pe-dialog', role: 'dialog', 'aria-modal': 'true',
          'aria-labelledby': titleId, 'aria-describedby': descriptionId, tabIndex: -1,
        },
        h('div', { className: 'dsh-pe-header' },
          h('div', { className: 'dsh-pe-heading' },
            h('h2', { id: titleId, className: 'dsh-pe-title' }, t('title')),
            h('div', { className: 'dsh-pe-route', id: descriptionId }, route),
          ),
          h('button', {
            type: 'button', className: 'dsh-pe-close', 'aria-label': t('close'), title: t('close'),
            onClick: () => controller.close(),
          }, '×'),
        ),
        h('div', { className: 'dsh-pe-body' }, ...content),
        h('div', { className: 'dsh-pe-footer' },
          phase === 'success'
            ? h('span', {
                className: 'dsh-pe-status', 'aria-live': 'polite', 'data-error': state.copyStatus === 'error' ? 'true' : 'false',
                style: { marginRight: 'auto' },
              }, state.copyStatus === 'copied' ? t('copied') : state.copyStatus === 'error' ? t('copyFailed') : '')
            : null,
          footer,
        ),
      )));
    }

    return h(React.Fragment, null,
      h('style', null, CSS),
      h('div', {
        ref: entryRef, className: 'dsh-pe-entry', tabIndex: -1,
        title: disabledReason ?? t('clickHint'),
      },
        h('button', {
          ref: triggerRef, type: 'button', className: 'dsh-pe-trigger', disabled: !canStart,
          title: disabledReason ?? t('clickHint'), 'aria-haspopup': 'dialog',
          'aria-describedby': disabledReason ? reasonId : undefined,
          onClick: () => { if (canStart) void controller.start(draft); },
        }, t('action')),
        h('span', {
          id: disabledReason && !showReason ? reasonId : undefined, className: 'dsh-pe-model',
          title: `${t('currentModel')}${modelLabel}${disabledReason ? ` — ${disabledReason}` : ''}`, dir: 'auto',
        }, modelLabel),
        showReason ? h('span', {
          id: reasonId, className: 'dsh-pe-reason', title: disabledReason, dir: 'auto',
        }, disabledReason) : null,
      ),
      modal,
    );
  }
  return PromptEnhancerView;
}

const SETTINGS_ROW_KEY = '@local/dsh-prompt-enhancer#prompt-enhancer';

const GLM_FREE_PRESETS = Object.freeze([
  Object.freeze({ provider: 'zhipu', model: 'glm-4.6v-flash', label: 'GLM-4.6V-Flash' }),
  Object.freeze({ provider: 'zhipu', model: 'glm-4.1v-thinking-flash', label: 'GLM-4.1V-Thinking-Flash' }),
  Object.freeze({ provider: 'zhipu', model: 'glm-4v-flash', label: 'GLM-4V-Flash' }),
]);

function presetKeyForDraft(draft) {
  const provider = String(draft?.provider ?? '').trim();
  const model = String(draft?.model ?? '').trim();
  const preset = GLM_FREE_PRESETS.find(item => item.provider === provider && item.model === model);
  return preset ? `${preset.provider}/${preset.model}` : '';
}

function applyPresetToDraft(draft, presetKey) {
  const preset = GLM_FREE_PRESETS.find(item => `${item.provider}/${item.model}` === presetKey);
  if (!preset) return draft;
  return { ...draft, provider: preset.provider, model: preset.model };
}

const SETTINGS_CSS = `
.dsh-pe-settings{display:flex;flex-direction:column;gap:14px;max-width:640px;min-width:0;padding:4px 0}
.dsh-pe-settings-hint{margin:0;font-size:12px;line-height:19px;color:var(--dsw-alias-label-secondary)}
.dsh-pe-settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.dsh-pe-settings-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.dsh-pe-settings-field[data-wide='true']{grid-column:1/-1}
.dsh-pe-settings-label{font-size:13px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}
.dsh-pe-settings-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:7px 10px;font:inherit;font-size:13px;line-height:20px}
.dsh-pe-settings-input:focus-visible,.dsh-pe-settings-button:focus-visible,.dsh-pe-settings-check input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pe-settings-input:disabled{opacity:.55;cursor:not-allowed}
.dsh-pe-settings-textarea{resize:vertical;min-height:76px}
.dsh-pe-settings-check{display:flex;align-items:flex-start;gap:8px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}
.dsh-pe-settings-check input{margin:3px 0 0;flex:none}
.dsh-pe-settings-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dsh-pe-settings-button{appearance:none;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);padding:6px 12px;font:inherit;font-size:13px;line-height:20px;cursor:pointer}
.dsh-pe-settings-button[data-primary='true']{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dsh-pe-settings-button:disabled{opacity:.55;cursor:not-allowed}
.dsh-pe-settings-status{font-size:12px;line-height:18px;color:var(--dsw-alias-state-success-primary)}
.dsh-pe-settings-status[data-error='true']{color:var(--dsw-alias-state-error-primary)}
@media (max-width:560px){.dsh-pe-settings-grid{grid-template-columns:1fr}}
`;

function settingsDraftFromValue(value) {
  const source = value && typeof value === 'object' ? value : {};
  const provider = typeof source.provider === 'string' ? source.provider.trim() : '';
  const model = typeof source.model === 'string' ? source.model.trim() : '';
  const maxTokens = Number.isInteger(source.maxTokens) ? String(source.maxTokens) : '2048';
  const preference = typeof source.preference === 'string' ? source.preference : '';
  const confirmed = provider && model
    && typeof source.freeConfirmedProvider === 'string'
    && typeof source.freeConfirmedModel === 'string'
    && source.freeConfirmedProvider.trim() === provider
    && source.freeConfirmedModel.trim() === model;
  return {
    draft: { provider, model, maxTokens, preference },
    confirmedRoute: confirmed ? { provider, model } : null,
  };
}

function settingsPatchFromDraft(draft, confirmedRoute) {
  const provider = String(draft?.provider ?? '').trim();
  const model = String(draft?.model ?? '').trim();
  const preference = String(draft?.preference ?? '');
  const maxTokensText = String(draft?.maxTokens ?? '').trim();
  if (!/^[0-9]+$/.test(maxTokensText)) return { ok: false, errorKey: 'settingsInvalidMaxTokens' };
  const maxTokens = Number(maxTokensText);
  if (!Number.isInteger(maxTokens) || maxTokens < 256 || maxTokens > 8192) {
    return { ok: false, errorKey: 'settingsInvalidMaxTokens' };
  }
  if (preference.length > 1000) return { ok: false, errorKey: 'settingsInvalidPreference' };
  const confirmedFree = Boolean(provider && model && confirmedRoute
    && confirmedRoute.provider === provider && confirmedRoute.model === model);
  return {
    ok: true,
    patch: {
      provider,
      model,
      freeConfirmedProvider: confirmedFree ? provider : '',
      freeConfirmedModel: confirmedFree ? model : '',
      maxTokens,
      preference,
    },
  };
}

function createSettingsView(React) {
  const h = React.createElement;
  return function PromptEnhancerSettingsView(props) {
    const t = typeof props.t === 'function' ? props.t : key => key;
    const form = props.form;
    const snapshot = form?.state;
    const revision = snapshot?.revision;
    const current = settingsDraftFromValue(snapshot?.value);
    const [draft, replaceDraft] = React.useState(() => current.draft);
    const [confirmedRoute, setConfirmedRoute] = React.useState(() => current.confirmedRoute);
    const [status, setStatus] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const ids = {
      provider: `${React.useId()}-provider`,
      model: `${React.useId()}-model`,
      maxTokens: `${React.useId()}-max-tokens`,
      preference: `${React.useId()}-preference`,
      confirm: `${React.useId()}-confirm`,
      hint: `${React.useId()}-hint`,
      preset: `${React.useId()}-preset`,
    };

    React.useEffect(() => {
      const next = settingsDraftFromValue(snapshot?.value);
      replaceDraft(next.draft);
      setConfirmedRoute(next.confirmedRoute);
    }, [revision]);

    if (props.view === 'summary') {
      if (!current.draft.provider || !current.draft.model) return t('settingsSummaryUnconfigured');
      return `${current.draft.provider}/${current.draft.model} · ${current.confirmedRoute ? t('settingsSummaryFree') : t('settingsSummaryUnconfirmed')}`;
    }

    const ready = snapshot?.status === 'ready';
    const writable = snapshot?.writable === true;
    if (!form || !ready) {
      return h('p', { className: 'dsh-pe-settings-hint' },
        snapshot?.status === 'loading' || !snapshot ? t('settingsLoading') : t('settingsUnavailable'));
    }

    const provider = draft.provider.trim();
    const model = draft.model.trim();
    const confirmed = Boolean(provider && model && confirmedRoute
      && confirmedRoute.provider === provider && confirmedRoute.model === model);
    const disabled = saving || !writable;
    const statusKey = status;
    const statusIsError = statusKey !== '' && statusKey !== 'settingsSaved';
    const presetValue = presetKeyForDraft(draft);

    function edit(field, value) {
      replaceDraft(previous => ({ ...previous, [field]: value }));
      setStatus('');
    }

    function choosePreset(event) {
      const key = event.target.value;
      if (!key) return;
      replaceDraft(previous => applyPresetToDraft(previous, key));
      setStatus('');
    }

    async function save() {
      const built = settingsPatchFromDraft(draft, confirmedRoute);
      if (!built.ok) {
        setStatus(built.errorKey);
        return;
      }
      setSaving(true);
      setStatus('');
      try {
        const ops = ['provider', 'model', 'freeConfirmedProvider', 'freeConfirmedModel', 'maxTokens', 'preference']
          .map(field => ({ op: 'set', path: [field], value: built.patch[field] }));
        const accepted = await form.mutate(ops, snapshot.revision);
        setStatus(accepted ? 'settingsSaved' : 'settingsSaveFailed');
        if (accepted) {
          replaceDraft({
            provider: built.patch.provider,
            model: built.patch.model,
            maxTokens: String(built.patch.maxTokens),
            preference: built.patch.preference,
          });
          setConfirmedRoute(built.patch.freeConfirmedProvider
            ? { provider: built.patch.provider, model: built.patch.model }
            : null);
        }
      } catch {
        setStatus('settingsSaveFailed');
      } finally {
        setSaving(false);
      }
    }

    return h(React.Fragment, null,
      h('style', null, SETTINGS_CSS),
      h('div', { className: 'dsh-pe-settings' },
        h('p', { className: 'dsh-pe-settings-hint' }, t('settingsHint')),
        h('div', { className: 'dsh-pe-settings-field', 'data-wide': 'true' },
          h('label', { className: 'dsh-pe-settings-label', htmlFor: ids.preset }, t('settingsPresetLabel')),
          h('select', {
            id: ids.preset, className: 'dsh-pe-settings-input', value: presetValue, disabled: disabled,
            'aria-describedby': `${ids.preset}-hint`,
            onChange: choosePreset,
          },
            h('option', { value: '' }, t('settingsPresetCustom')),
            ...GLM_FREE_PRESETS.map(item => h('option', {
              key: `${item.provider}/${item.model}`, value: `${item.provider}/${item.model}`,
            }, `${item.label} · ${item.provider}/${item.model}`)),
          ),
          h('span', { className: 'dsh-pe-settings-hint', id: `${ids.preset}-hint` }, t('settingsPresetHint')),
        ),
        h('div', { className: 'dsh-pe-settings-grid' },
          h('div', { className: 'dsh-pe-settings-field' },
            h('label', { className: 'dsh-pe-settings-label', htmlFor: ids.provider }, t('settingsProvider')),
            h('input', {
              id: ids.provider, className: 'dsh-pe-settings-input', type: 'text', value: draft.provider,
              disabled: disabled, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false,
              onChange: event => edit('provider', event.target.value),
            }),
          ),
          h('div', { className: 'dsh-pe-settings-field' },
            h('label', { className: 'dsh-pe-settings-label', htmlFor: ids.model }, t('settingsModel')),
            h('input', {
              id: ids.model, className: 'dsh-pe-settings-input', type: 'text', value: draft.model,
              disabled: disabled, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false,
              onChange: event => edit('model', event.target.value),
            }),
          ),
          h('div', { className: 'dsh-pe-settings-field' },
            h('label', { className: 'dsh-pe-settings-label', htmlFor: ids.maxTokens }, t('settingsMaxTokens')),
            h('input', {
              id: ids.maxTokens, className: 'dsh-pe-settings-input', type: 'number', min: 256, max: 8192, step: 1,
              value: draft.maxTokens, disabled: disabled,
              'aria-describedby': ids.hint,
              onChange: event => edit('maxTokens', event.target.value),
            }),
            h('span', { className: 'dsh-pe-settings-hint', id: ids.hint }, t('settingsMaxTokensHint')),
          ),
          h('div', { className: 'dsh-pe-settings-field', 'data-wide': 'true' },
            h('label', { className: 'dsh-pe-settings-label', htmlFor: ids.preference }, t('settingsPreference')),
            h('textarea', {
              id: ids.preference, className: 'dsh-pe-settings-input dsh-pe-settings-textarea',
              rows: 3, maxLength: 1000, value: draft.preference, disabled: disabled,
              onChange: event => edit('preference', event.target.value),
            }),
            h('span', { className: 'dsh-pe-settings-hint' }, t('settingsPreferenceHint')),
          ),
        ),
        h('div', null,
          h('label', { className: 'dsh-pe-settings-check', htmlFor: ids.confirm },
            h('input', {
              id: ids.confirm, type: 'checkbox', checked: confirmed, disabled: disabled || !provider || !model,
              onChange: event => {
                setConfirmedRoute(event.target.checked ? { provider, model } : null);
                setStatus('');
              },
            }),
            h('span', null, t('settingsFreeConfirm')),
          ),
          h('p', { className: 'dsh-pe-settings-hint' }, t('settingsFreeHint')),
        ),
        h('div', { className: 'dsh-pe-settings-actions' },
          h('button', {
            type: 'button', className: 'dsh-pe-settings-button', 'data-primary': 'true',
            disabled: disabled, onClick: () => { void save(); },
          }, t('settingsSave')),
          saving ? h('span', { className: 'dsh-pe-settings-status', role: 'status' }, t('settingsSaving')) : null,
          !saving && statusKey ? h('span', {
            className: 'dsh-pe-settings-status', role: statusIsError ? 'alert' : 'status',
            'data-error': statusIsError ? 'true' : 'false',
          }, t(statusKey)) : null,
        ),
      ),
    );
  };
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
        const SettingsView = createSettingsView(React);
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'prompt-enhancer',
          order: 30,
          locale: NS,
        }, View));
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: SETTINGS_ROW_KEY,
          locale: NS,
        }, SettingsView));
      },
    };
  },
});
