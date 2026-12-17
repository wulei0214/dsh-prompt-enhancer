import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLM_FREE_PRESETS, applyPresetToDraft, presetKeyForDraft,
  settingsDraftFromValue, settingsPatchFromDraft,
} from '../client/settings-view.js';

test('Zhipu GLM free routes are offered first and only fill provider/model', () => {
  assert.deepEqual(GLM_FREE_PRESETS.map(item => [item.provider, item.model]), [
    ['zhipu', 'glm-4.6v-flash'],
    ['zhipu', 'glm-4.1v-thinking-flash'],
    ['zhipu', 'glm-4v-flash'],
  ]);
  const base = { provider: 'custom', model: 'custom-model', maxTokens: '2048', preference: 'keep' };
  const chosen = applyPresetToDraft(base, 'zhipu/glm-4.1v-thinking-flash');
  assert.deepEqual(chosen, {
    provider: 'zhipu', model: 'glm-4.1v-thinking-flash', maxTokens: '2048', preference: 'keep',
  });
  assert.equal(presetKeyForDraft(chosen), 'zhipu/glm-4.1v-thinking-flash');
  assert.equal(presetKeyForDraft(base), '');
  assert.equal(applyPresetToDraft(base, 'zhipu/not-a-preset'), base);
});

test('settings draft reads saved values and only pre-checks a matching free confirmation', () => {
  const matching = settingsDraftFromValue({
    provider: 'free-route', model: 'model:free',
    freeConfirmedProvider: 'free-route', freeConfirmedModel: 'model:free',
    maxTokens: 512, preference: '保持简洁',
  });
  assert.deepEqual(matching, {
    draft: { provider: 'free-route', model: 'model:free', maxTokens: '512', preference: '保持简洁' },
    confirmedRoute: { provider: 'free-route', model: 'model:free' },
  });
  const stale = settingsDraftFromValue({
    provider: 'free-route', model: 'model:free',
    freeConfirmedProvider: 'free-route', freeConfirmedModel: 'old-model:free',
    maxTokens: 2048, preference: '',
  });
  assert.equal(stale.confirmedRoute, null);
});

test('settings save binds free confirmation to the exact provider/model and clears it on route change', () => {
  const confirmedRoute = { provider: 'free-route', model: 'model:free' };
  const same = settingsPatchFromDraft({
    provider: ' free-route ', model: 'model:free', maxTokens: '2048', preference: '',
  }, confirmedRoute);
  assert.equal(same.ok, true);
  assert.deepEqual(same.patch, {
    provider: 'free-route', model: 'model:free',
    freeConfirmedProvider: 'free-route', freeConfirmedModel: 'model:free',
    maxTokens: 2048, preference: '',
  });
  const changed = settingsPatchFromDraft({
    provider: 'free-route', model: 'another-model:free', maxTokens: '2048', preference: '',
  }, confirmedRoute);
  assert.equal(changed.ok, true);
  assert.equal(changed.patch.freeConfirmedProvider, '');
  assert.equal(changed.patch.freeConfirmedModel, '');
  const cleared = settingsPatchFromDraft({
    provider: '', model: '', maxTokens: '2048', preference: '',
  }, confirmedRoute);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.patch.freeConfirmedProvider, '');
  assert.equal(cleared.patch.freeConfirmedModel, '');
});

test('settings save validates token bounds and preference length without truncation', () => {
  const base = { provider: 'p', model: 'm', maxTokens: '2048', preference: '' };
  for (const maxTokens of ['', '255', '8193', '12.5', 'abc']) {
    const result = settingsPatchFromDraft({ ...base, maxTokens }, null);
    assert.equal(result.ok, false);
    assert.equal(result.errorKey, 'settingsInvalidMaxTokens');
  }
  const tooLong = settingsPatchFromDraft({ ...base, preference: 'x'.repeat(1001) }, null);
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.errorKey, 'settingsInvalidPreference');
  const valid = settingsPatchFromDraft({ ...base, preference: 'x'.repeat(1000) }, null);
  assert.equal(valid.ok, true);
  assert.equal(valid.patch.preference.length, 1000);
});
