import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, Config, normalizeConfig, name } from '../index.js';

test('Config exposes a synchronous Standard Schema and safe empty defaults', () => {
  assert.equal(name, '@local/dsh-prompt-enhancer');
  assert.equal(Config['~standard'].version, 1);
  assert.deepEqual(Config['~standard'].validate(undefined).value, {
    provider: '', model: '', freeConfirmedProvider: '', freeConfirmedModel: '', maxTokens: 2048, preference: '',
  });
  assert.equal(Config['~standard'].validate({ provider: 'p', unknown: 'ignored' }).value.provider, 'p');
  assert.ok(Config['~standard'].validate({ provider: 42 }).issues);
  assert.throws(() => normalizeConfig({ preference: [] }), TypeError);
});

test('apply registers a plain bound service and strict Typert contribution, then drains and unregisters', async () => {
  const effectCleanups = [];
  let provided;
  let contribution;
  let disposed = 0;
  const agent = { id: 'session-1' };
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
  apply(ctx, normalizeConfig({}));
  assert.equal(contribution.package, '@local/dsh-prompt-enhancer');
  assert.equal(contribution.invocations.length, 2);
  assert.equal(provided.typertRemote.service, provided);
  assert.equal(provided.typertRemote.serviceKey, 'promptEnhancer');
  assert.equal(provided.getConfig().ready, false);
  assert.equal(provided.getConfig().provider, '');
  await assert.rejects(provided.enhance(agent, 'Draft', provided.getConfig().revision), { code: 'CONFIG_NOT_READY' });
  assert.equal(effectCleanups.length, 1);
  await effectCleanups[0]();
  assert.equal(disposed, 11);
});
