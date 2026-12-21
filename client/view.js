import { LIMITS } from '../lib/wire.js';

export const NS = 'promptEnhancer';
export const zh = {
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

export const en = {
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

export function createView(React, dependencies) {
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
