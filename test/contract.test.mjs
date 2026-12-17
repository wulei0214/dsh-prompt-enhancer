import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, normalizeConfig } from '../index.js';
import {
  NAMESPACE, PACKAGE_NAME, SESSION_ID_TYPE,
  createClientContribution, createCodecs, createContribution,
} from '../lib/wire.js';

test('Host and Client expose the same two strict promptEnhancer endpoints in wire order', () => {
  const codecs = createCodecs();
  const host = createContribution(codecs);
  const client = createClientContribution(codecs);
  assert.equal(host.package, PACKAGE_NAME);
  assert.equal(host.face, 'host');
  assert.equal(client.package, PACKAGE_NAME);
  assert.equal(client.descriptors.length, 2);
  assert.deepEqual(
    client.descriptors.map(item => [item.id, item.service, item.namespace, item.method]),
    host.invocations.map(item => [item.id, item.service, item.namespace, item.method]),
  );
  for (const endpoint of host.invocations) {
    assert.equal(endpoint.service, NAMESPACE);
    assert.equal(endpoint.namespace, NAMESPACE);
    assert.equal(endpoint.invocation.kind, 'direct');
    assert.equal(endpoint.result.mode, 'strict');
    for (const parameter of endpoint.parameters) assert.equal(parameter.codec.mode, 'strict');
  }
});

test('enhance uses the agent lookup, strict SessionId codec, and an out-of-band signal', () => {
  const contribution = createContribution(createCodecs());
  const [getConfig, enhance] = contribution.invocations;
  assert.deepEqual(getConfig.parameters, []);
  assert.equal(enhance.parameters.length, 3);
  assert.deepEqual(enhance.parameters.map(parameter => [parameter.name, parameter.wire, parameter.source]), [
    ['agent', 'agentId', 'lookup'],
    ['text', 'text', 'json'],
    ['revision', 'revision', 'json'],
  ]);
  assert.equal(enhance.parameters[0].lookup, 'agent');
  assert.equal(enhance.parameters[0].codec.typeSymbol, SESSION_ID_TYPE);
  assert.deepEqual(enhance.cancellation, { parameter: 'signal' });
  assert.equal(enhance.parameters.some(parameter => parameter.wire === 'signal'), false);
  assert.equal(enhance.scope, undefined);
  const wireFields = Object.fromEntries(enhance.parameters.map(parameter => [
    parameter.wire,
    parameter.wire === 'agentId' ? 'session-1' : parameter.wire === 'text' ? 'Draft' : 'revision-1',
  ]));
  assert.equal(JSON.stringify(wireFields).includes('signal'), false);
});

test('strict boundary parsers reject extra fields, missing fields, wrong types, and oversized text', () => {
  const codecs = createCodecs();
  const config = { provider: 'p', model: 'm', revision: 'r', ready: true, confirmedFree: true, maxTokens: 2048 };
  const result = { text: 'ok', provider: 'p', model: 'm', usageReported: true };
  assert.deepEqual(codecs.config.create().parse(config), config);
  assert.deepEqual(codecs.result.create().parse(result), result);
  assert.throws(() => codecs.config.create().parse({ ...config, extra: true }), /Unexpected field/);
  assert.throws(() => codecs.result.create().parse({ ...result, extra: true }), /Unexpected field/);
  assert.throws(() => codecs.config.create().parse({ ...config, provider: undefined }), /string boundary/);
  assert.throws(() => codecs.config.create().parse({ ...config, ready: 'yes' }), /boolean/);
  assert.throws(() => codecs.result.create().parse({ ...result, text: '' }), /string boundary/);
  assert.throws(() => codecs.text.create().parse(''), /string boundary/);
  assert.throws(() => codecs.text.create().parse('x'.repeat(20001)), /string boundary/);
  assert.throws(() => codecs.revision.create().parse(''), /string boundary/);
  assert.throws(() => codecs.agentId.create().parse(''), /string boundary/);
});

test('Host rejects a stale displayed revision before any model dispatch and exposes the current route', async () => {
  const calls = [];
  const agent = { id: 'session-1' };
  let service;
  const ctx = {
    agents: { get: id => id === agent.id ? agent : undefined },
    llm: { stream(options) { calls.push(options); throw new Error('must not dispatch'); } },
    typert: { register() { return async () => {}; } },
    provide(key, value) {
      if (key === NAMESPACE) service = value;
      return () => {};
    },
    effect(factory) { factory(); return () => {}; },
  };
  const config = normalizeConfig({
    provider: 'offline-route', model: 'offline-model:free',
    freeConfirmedProvider: 'offline-route', freeConfirmedModel: 'offline-model:free',
  });
  apply(ctx, config);
  assert.ok(service);
  const before = service.getConfig();
  assert.equal(before.ready, true);
  config.model = 'next-model:free';
  config.freeConfirmedModel = 'next-model:free';
  const after = service.getConfig();
  assert.notEqual(after.revision, before.revision);
  await assert.rejects(service.enhance(agent, 'Draft', before.revision), { code: 'CONFIG_CHANGED' });
  assert.equal(calls.length, 0);
  assert.equal(after.model, 'next-model:free');
});
