export const SETTINGS_ROW_KEY = '@local/dsh-prompt-enhancer#prompt-enhancer';

export const GLM_FREE_PRESETS = Object.freeze([
  Object.freeze({ provider: 'zhipu', model: 'glm-4.6v-flash', label: 'GLM-4.6V-Flash' }),
  Object.freeze({ provider: 'zhipu', model: 'glm-4.1v-thinking-flash', label: 'GLM-4.1V-Thinking-Flash' }),
  Object.freeze({ provider: 'zhipu', model: 'glm-4v-flash', label: 'GLM-4V-Flash' }),
]);

export function presetKeyForDraft(draft) {
  const provider = String(draft?.provider ?? '').trim();
  const model = String(draft?.model ?? '').trim();
  const preset = GLM_FREE_PRESETS.find(item => item.provider === provider && item.model === model);
  return preset ? `${preset.provider}/${preset.model}` : '';
}

export function applyPresetToDraft(draft, presetKey) {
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

export function settingsDraftFromValue(value) {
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

export function settingsPatchFromDraft(draft, confirmedRoute) {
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

export function createSettingsView(React) {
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
