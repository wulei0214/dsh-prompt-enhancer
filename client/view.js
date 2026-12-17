export const NS = 'promptEnhancer';
export const zh = {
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

export const en = {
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

export function createView(React, dependencies) {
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
