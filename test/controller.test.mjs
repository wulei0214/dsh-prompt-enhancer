import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../client/controller.js';

const config = {
  provider: 'free-route', model: 'text-model:free', revision: 'rev-1',
  ready: true, confirmedFree: true, maxTokens: 2048,
};
const success = {
  ok: true, value: {
    text: 'Enhanced text', provider: 'free-route', model: 'text-model:free', usageReported: true,
  },
};

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function fixture({ currentConfig = config, getConfig, enhance, copy, getDraft, setDraft } = {}) {
  const calls = { config: 0, enhance: [], copy: [], draft: [], writes: [] };
  let draft = { text: 'Current draft', revision: 1 };
  const controller = createController({
    sessionId: 'session-1',
    getConfig: getConfig ?? (async () => { calls.config += 1; return { ok: true, value: currentConfig }; }),
    enhance: enhance ?? (async (...args) => { calls.enhance.push(args); return success; }),
    copy: copy ?? (async text => { calls.copy.push(text); }),
    getDraft: getDraft ?? (() => { calls.draft.push({ ...draft }); return { ...draft }; }),
    setDraft: setDraft ?? (text => { calls.writes.push(text); draft = { text, revision: draft.revision + 1 }; }),
  });
  return { controller, calls, get draft() { return draft; }, set draft(value) { draft = value; } };
}

test('double click while loading creates only one Host enhancement call', async () => {
  const gate = deferred();
  let resolveEnhance;
  const enhancement = new Promise(resolve => { resolveEnhance = resolve; });
  const { controller, calls } = fixture({
    enhance: (...args) => { calls.enhance.push(args); return enhancement; },
  });
  await controller.refreshConfig();
  const first = controller.start('Current draft');
  const second = controller.start('Current draft');
  assert.equal(await second, false);
  await tick();
  assert.equal(calls.enhance.length, 1);
  assert.equal(controller.getSnapshot().phase, 'loading');
  resolveEnhance(success);
  assert.equal(await first, true);
  assert.equal(calls.enhance.length, 1);
  assert.equal(controller.getSnapshot().phase, 'success');
  gate.resolve();
});

test('cancel aborts and a late success never overwrites cancelled state', async () => {
  const gate = deferred();
  let signal;
  const { controller } = fixture({
    enhance: (_session, _text, _revision, callSignal) => { signal = callSignal; return gate.promise; },
  });
  await controller.refreshConfig();
  const pending = controller.start('Draft');
  await tick();
  controller.cancel();
  assert.equal(signal.aborted, true);
  assert.equal(controller.getSnapshot().phase, 'cancelled');
  gate.resolve(success);
  assert.equal(await pending, false);
  assert.equal(controller.getSnapshot().phase, 'cancelled');
  assert.equal(controller.getSnapshot().result, null);
});

test('dispose on unmount aborts and ignores a late successful response', async () => {
  const gate = deferred();
  let signal;
  const { controller } = fixture({
    enhance: (_session, _text, _revision, callSignal) => { signal = callSignal; return gate.promise; },
  });
  await controller.refreshConfig();
  const pending = controller.start('Draft');
  await tick();
  await controller.dispose();
  assert.equal(signal.aborted, true);
  gate.resolve(success);
  assert.equal(await pending, false);
  assert.equal(controller.getSnapshot().result, null);
});

test('a response from an earlier session is never published after controller replacement', async () => {
  const gate = deferred();
  let oldSignal;
  const old = fixture({ enhance: (_s, _t, _r, signal) => { oldSignal = signal; return gate.promise; } });
  await old.controller.refreshConfig();
  const pending = old.controller.start('Draft');
  await tick();
  const next = fixture();
  await next.controller.refreshConfig();
  await old.controller.dispose();
  assert.equal(oldSignal.aborted, true);
  gate.resolve(success);
  await pending;
  assert.equal(old.controller.getSnapshot().phase, 'loading');
  assert.equal(next.controller.getSnapshot().result, null);
  assert.equal(next.calls.enhance.length, 0);
});

test('copy uses the users edited text after success', async () => {
  const { controller, calls } = fixture();
  await controller.refreshConfig();
  await controller.start('Draft');
  controller.setText('Edited by user');
  assert.equal(await controller.copyResult(), true);
  assert.deepEqual(calls.copy, ['Edited by user']);
  assert.equal(controller.getSnapshot().copyStatus, 'copied');
  assert.equal(controller.getSnapshot().result.text, 'Enhanced text');
});

test('clipboard failure keeps the editable text and reports the failure', async () => {
  const { controller } = fixture({ copy: async () => { throw new Error('denied'); } });
  await controller.refreshConfig();
  await controller.start('Draft');
  controller.setText('Keep this');
  assert.equal(await controller.copyResult(), false);
  assert.equal(controller.getSnapshot().text, 'Keep this');
  assert.equal(controller.getSnapshot().phase, 'success');
  assert.equal(controller.getSnapshot().copyStatus, 'error');
});

test('stale displayed model is rejected locally after preflight and dispatches zero requests', async () => {
  const newer = { ...config, model: 'different-model:free', revision: 'rev-2' };
  let current = config;
  const { controller, calls } = fixture({ getConfig: async () => ({ ok: true, value: current }) });
  await controller.refreshConfig();
  current = newer;
  assert.equal(await controller.start('Draft'), false);
  assert.equal(calls.enhance.length, 0);
  assert.equal(controller.getSnapshot().phase, 'error');
  assert.equal(controller.getSnapshot().error.code, 'CONFIG_CHANGED');
  assert.equal(controller.getSnapshot().config.model, 'different-model:free');
});

test('unconfigured or unconfirmed models never call enhancement', async () => {
  for (const value of [
    { ...config, provider: '', model: '', confirmedFree: false, ready: false },
    { ...config, confirmedFree: false, ready: false },
  ]) {
    const { controller, calls } = fixture({ currentConfig: value });
    await controller.refreshConfig();
    assert.equal(await controller.start('Draft'), false);
    assert.equal(calls.enhance.length, 0);
    assert.equal(controller.getSnapshot().error.code, 'CONFIG_NOT_READY');
  }
});

test('Reloaded model stays visible for an in-flight result while next config is displayed', async () => {
  const gate = deferred();
  let current = config;
  const { controller } = fixture({
    getConfig: async () => ({ ok: true, value: current }),
    enhance: () => gate.promise,
  });
  await controller.refreshConfig();
  const pending = controller.start('Draft');
  await tick();
  current = { ...config, model: 'next-model:free', revision: 'rev-2' };
  await controller.refreshConfig();
  assert.equal(controller.getSnapshot().config.model, 'next-model:free');
  assert.deepEqual(controller.getSnapshot().requestModel, { provider: 'free-route', model: 'text-model:free' });
  gate.resolve(success);
  await pending;
  assert.deepEqual(controller.getSnapshot().result, success.value);
  assert.deepEqual(controller.getSnapshot().requestModel, { provider: 'free-route', model: 'text-model:free' });
});

test('host failure code is retained and cancellation through close aborts loading', async () => {
  const { controller } = fixture({
    enhance: async () => ({ ok: false, error: { code: 'AGENT_BUSY', message: 'busy' } }),
  });
  await controller.refreshConfig();
  await controller.start('Draft');
  assert.equal(controller.getSnapshot().error.code, 'AGENT_BUSY');
  controller.close();
  assert.equal(controller.getSnapshot().phase, 'idle');

  const gate = deferred();
  let signal;
  const second = fixture({ enhance: (_s, _t, _r, value) => { signal = value; return gate.promise; } });
  await second.controller.refreshConfig();
  const pending = second.controller.start('Draft');
  await tick();
  second.controller.close();
  assert.equal(signal.aborted, true);
  assert.equal(second.controller.getSnapshot().phase, 'idle');
  gate.resolve(success);
  await pending;
  assert.equal(second.controller.getSnapshot().phase, 'idle');
});

test('successful enhancement replaces the unchanged draft and can restore the original', async () => {
  const fixtureState = fixture();
  const { controller, calls } = fixtureState;
  await controller.refreshConfig();
  assert.equal(await controller.start('Current draft'), true);

  assert.equal(await controller.applyResult(1), true);
  assert.deepEqual(calls.writes, ['Enhanced text']);
  assert.deepEqual(controller.getSnapshot().originalDraft, {
    text: 'Current draft', revision: 1,
  });
  assert.equal(fixtureState.draft.text, 'Enhanced text');

  fixtureState.draft = { text: 'User edited enhanced text', revision: 3 };
  assert.equal(await controller.restoreOriginal(), true);
  assert.deepEqual(calls.writes, ['Enhanced text', 'Current draft']);
  assert.equal(controller.getSnapshot().originalDraft, null);
  assert.equal(fixtureState.draft.text, 'Current draft');
});

test('clearing the draft closes the old restore state before a new draft is entered', async () => {
  const fixtureState = fixture();
  const { controller, calls } = fixtureState;
  await controller.refreshConfig();
  assert.equal(await controller.start('Current draft'), true);
  assert.equal(await controller.applyResult(1), true);

  fixtureState.draft = { text: '', revision: 2 };
  controller.close();
  assert.equal(controller.getSnapshot().originalDraft, null);
  assert.equal(await controller.restoreOriginal(), false);
  assert.deepEqual(calls.writes, ['Enhanced text']);

  fixtureState.draft = { text: 'New draft', revision: 3 };
  assert.equal(await controller.start('New draft'), true);
  assert.equal(await controller.applyResult(3), true);
  assert.equal(await controller.restoreOriginal(), true);
  assert.deepEqual(calls.writes, ['Enhanced text', 'Enhanced text', 'New draft']);
});

test('a transient empty draft during an edit does not clear the restore state', async () => {
  const fixtureState = fixture();
  const { controller, calls } = fixtureState;
  await controller.refreshConfig();
  assert.equal(await controller.start('Current draft'), true);
  assert.equal(await controller.applyResult(1), true);

  fixtureState.draft = { text: '', revision: 2 };
  controller.noteDraft('');
  fixtureState.draft = { text: 'Enhanced text', revision: 3 };
  controller.noteDraft('Enhanced text');
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(controller.getSnapshot().phase, 'success');
  assert.equal(controller.getSnapshot().originalDraft.text, 'Current draft');
  assert.equal(await controller.restoreOriginal(), true);
  assert.equal(fixtureState.draft.text, 'Current draft');
  assert.deepEqual(calls.writes, ['Enhanced text', 'Current draft']);
});

test('a sustained empty draft clears the restore state after the debounce', async () => {
  const fixtureState = fixture();
  const { controller, calls } = fixtureState;
  await controller.refreshConfig();
  assert.equal(await controller.start('Current draft'), true);
  assert.equal(await controller.applyResult(1), true);

  fixtureState.draft = { text: '', revision: 2 };
  controller.noteDraft('');
  assert.equal(controller.getSnapshot().phase, 'success');
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(controller.getSnapshot().phase, 'idle');
  assert.equal(controller.getSnapshot().originalDraft, null);
  assert.equal(await controller.restoreOriginal(), false);
  assert.deepEqual(calls.writes, ['Enhanced text']);
});

test('draft revision changes during the request prevent replacement', async () => {
  const fixtureState = fixture();
  const { controller, calls } = fixtureState;
  await controller.refreshConfig();
  assert.equal(await controller.start('Current draft'), true);
  fixtureState.draft = { text: 'Edited while waiting', revision: 2 };

  assert.equal(await controller.applyResult(1), false);
  assert.deepEqual(calls.writes, []);
  assert.equal(controller.getSnapshot().originalDraft, null);
  assert.equal(controller.getSnapshot().error.code, 'DRAFT_CHANGED');
  assert.equal(fixtureState.draft.text, 'Edited while waiting');
});

test('failed or cancelled enhancement never writes or snapshots the draft', async () => {
  const failed = fixture({ enhance: async () => ({ ok: false, error: { code: 'TIMEOUT' } }) });
  await failed.controller.refreshConfig();
  assert.equal(await failed.controller.start('Current draft'), false);
  assert.deepEqual(failed.calls.writes, []);
  assert.equal(failed.controller.getSnapshot().originalDraft, null);

  const gate = deferred();
  const cancelled = fixture({ enhance: () => gate.promise });
  await cancelled.controller.refreshConfig();
  const pending = cancelled.controller.start('Current draft');
  await tick();
  cancelled.controller.cancel();
  gate.resolve(success);
  assert.equal(await pending, false);
  assert.deepEqual(cancelled.calls.writes, []);
  assert.equal(cancelled.controller.getSnapshot().originalDraft, null);
});
