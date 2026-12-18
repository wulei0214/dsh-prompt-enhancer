import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../client/controller.js';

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

function fixture({ enhance, copy, getDraft, setDraft } = {}) {
  const calls = { enhance: [], copy: [], draft: [], writes: [] };
  let draft = { text: 'Current draft', revision: 1 };
  const controller = createController({
    sessionId: 'session-1',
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
    enhance: (_session, _text, callSignal) => { signal = callSignal; return gate.promise; },
  });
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
    enhance: (_session, _text, callSignal) => { signal = callSignal; return gate.promise; },
  });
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
  const old = fixture({ enhance: (_s, _t, signal) => { oldSignal = signal; return gate.promise; } });
  const pending = old.controller.start('Draft');
  await tick();
  const next = fixture();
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
  await controller.start('Draft');
  controller.setText('Edited by user');
  assert.equal(await controller.copyResult(), true);
  assert.deepEqual(calls.copy, ['Edited by user']);
  assert.equal(controller.getSnapshot().copyStatus, 'copied');
  assert.equal(controller.getSnapshot().result.text, 'Enhanced text');
});

test('clipboard failure keeps the editable text and reports the failure', async () => {
  const { controller } = fixture({ copy: async () => { throw new Error('denied'); } });
  await controller.start('Draft');
  controller.setText('Keep this');
  assert.equal(await controller.copyResult(), false);
  assert.equal(controller.getSnapshot().text, 'Keep this');
  assert.equal(controller.getSnapshot().phase, 'success');
  assert.equal(controller.getSnapshot().copyStatus, 'error');
});

test('client sends only session, draft and cancellation signal so the host can read the current model', async () => {
  const { controller, calls } = fixture();
  assert.equal('refreshConfig' in controller, false);
  assert.equal(await controller.start('Draft'), true);
  assert.equal(calls.enhance.length, 1);
  assert.equal(calls.enhance[0].length, 3);
  assert.equal(calls.enhance[0][0], 'session-1');
  assert.equal(calls.enhance[0][1], 'Draft');
  assert.ok(calls.enhance[0][2] instanceof AbortSignal);
  assert.deepEqual(controller.getSnapshot().requestModel, { provider: 'free-route', model: 'text-model:free' });
});

test('host model errors are retained and retry succeeds after the session model becomes available', async () => {
  let attempt = 0;
  const { controller, calls } = fixture({
    enhance: async () => {
      attempt += 1;
      return attempt === 1
        ? { ok: false, error: { code: 'MODEL_NOT_SELECTED', message: 'choose one' } }
        : success;
    },
  });
  assert.equal(await controller.start('Draft'), false);
  assert.equal(controller.getSnapshot().phase, 'error');
  assert.equal(controller.getSnapshot().error.code, 'MODEL_NOT_SELECTED');
  assert.equal(await controller.start('Draft'), true);
  assert.equal(controller.getSnapshot().phase, 'success');
  assert.equal(attempt, 2);
  assert.equal(calls.writes.length, 0);
});

test('host failure code is retained and cancellation through close aborts loading', async () => {
  const { controller } = fixture({
    enhance: async () => ({ ok: false, error: { code: 'AGENT_BUSY', message: 'busy' } }),
  });
  await controller.start('Draft');
  assert.equal(controller.getSnapshot().error.code, 'AGENT_BUSY');
  controller.close();
  assert.equal(controller.getSnapshot().phase, 'idle');

  const gate = deferred();
  let signal;
  const second = fixture({ enhance: (_s, _t, value) => { signal = value; return gate.promise; } });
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
  assert.equal(await failed.controller.start('Current draft'), false);
  assert.deepEqual(failed.calls.writes, []);
  assert.equal(failed.controller.getSnapshot().originalDraft, null);

  const gate = deferred();
  const cancelled = fixture({ enhance: () => gate.promise });
  const pending = cancelled.controller.start('Current draft');
  await tick();
  cancelled.controller.cancel();
  gate.resolve(success);
  assert.equal(await pending, false);
  assert.deepEqual(cancelled.calls.writes, []);
  assert.equal(cancelled.controller.getSnapshot().originalDraft, null);
});
