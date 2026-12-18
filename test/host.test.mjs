import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inject, name } from '../index.js';

test('apply registers a plain bound service and strict Typert contribution, then drains and unregisters', async () => {
  const effectCleanups = [];
  let provided;
  let contribution;
  let disposed = 0;
  const agent = {
    id: 'session-1',
    model: { current: () => undefined },
    runMaintenance: async operation => operation(),
  };
  const ctx = {
    agents: { get: id => id === 'session-1' ? agent : undefined },
    llm: { stream() { throw new Error('must not run'); } },
    typert: {
      register(value) {
        contribution = value;
        return async () => { disposed += 1; };
      },
    },
    provide(key, service) {
      assert.equal(key, 'promptEnhancer');
      provided = service;
      return () => { disposed += 10; };
    },
    effect(factory) {
      const cleanup = factory();
      effectCleanups.push(cleanup);
      return () => {};
    },
  };
  assert.equal(name, '@local/dsh-prompt-enhancer');
  assert.deepEqual(inject, ['llm', 'agents', 'typert']);
  apply(ctx);
  assert.equal(contribution.package, '@local/dsh-prompt-enhancer');
  assert.equal(contribution.invocations.length, 1);
  assert.equal(contribution.invocations[0].method, 'enhance');
  assert.equal(provided.typertRemote.service, provided);
  assert.equal(provided.typertRemote.serviceKey, 'promptEnhancer');
  assert.equal('getConfig' in provided, false);
  assert.equal(effectCleanups.length, 1);
  await assert.rejects(provided.enhance(agent, 'Draft'), { code: 'MODEL_NOT_SELECTED' });
  await effectCleanups[0]();
  assert.equal(disposed, 11);
});

test('the host resolves each enhancement from agent.model.current(), not from independent config', async () => {
  let selected = { provider: 'first-route', model: 'first-model' };
  const dispatched = [];
  let provided;
  const agent = {
    id: 'session-1',
    model: { current: () => selected },
    runMaintenance: async operation => operation(),
  };
  const ctx = {
    agents: { get: id => id === agent.id ? agent : undefined },
    llm: {
      async *stream(options) {
        dispatched.push([options.provider, options.model]);
        yield { type: 'text-delta', index: 0, text: `Improved with ${options.provider}` };
        yield { type: 'finish', reason: { kind: 'stop' } };
      },
    },
    typert: { register: () => async () => {} },
    provide(key, service) { if (key === 'promptEnhancer') provided = service; return () => {}; },
    effect(factory) { factory(); return () => {}; },
  };
  apply(ctx);
  const first = await provided.enhance(agent, 'First draft');
  assert.deepEqual(first, { text: 'Improved with first-route', provider: 'first-route', model: 'first-model', usageReported: false });
  selected = { provider: 'second-route', model: 'second-model' };
  const second = await provided.enhance(agent, 'Another draft');
  assert.deepEqual(second, { text: 'Improved with second-route', provider: 'second-route', model: 'second-model', usageReported: false });
  assert.deepEqual(dispatched, [['first-route', 'first-model'], ['second-route', 'second-model']]);
});
