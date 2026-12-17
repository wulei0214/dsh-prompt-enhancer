import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, Config, normalizeConfig, name } from '../index.js';

test('Config exposes a native volatile Schemastery schema and safe empty defaults', () => {
  assert.equal(name, '@local/dsh-prompt-enhancer');
  assert.equal(Config['~standard'].vendor, 'schemastery');
  assert.equal(Config['~standard'].version, 1);
  assert.equal(typeof Config.toJSON, 'function');
  const parsed = Config['~standard'].validate(undefined);
  assert.equal(parsed.issues, undefined);
  assert.equal(typeof parsed.value.provider?.get, 'function');
  assert.equal(typeof parsed.value.maxTokens?.get, 'function');
  assert.deepEqual(normalizeConfig(parsed.value), {
    provider: '', model: '', freeConfirmedProvider: '', freeConfirmedModel: '', maxTokens: 2048, preference: '',
  });
  assert.deepEqual(normalizeConfig({
    provider: { get: () => 'p' }, model: { get: () => 'm' }, freeConfirmedProvider: { get: () => 'p' },
    freeConfirmedModel: { get: () => 'm' }, maxTokens: { get: () => 300 }, preference: { get: () => 'short' },
  }), {
    provider: 'p', model: 'm', freeConfirmedProvider: 'p', freeConfirmedModel: 'm', maxTokens: 300, preference: 'short',
  });
  assert.equal(normalizeConfig({ provider: 'p', unknown: 'ignored' }).provider, 'p');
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
