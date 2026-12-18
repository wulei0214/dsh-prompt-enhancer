import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NAMESPACE, PACKAGE_NAME, SESSION_ID_TYPE,
  createClientContribution, createCodecs, createContribution,
} from '../lib/wire.js';

test('Host and Client expose the same single strict promptEnhancer endpoint', () => {
  const codecs = createCodecs();
  const host = createContribution(codecs);
  const client = createClientContribution(codecs);
  assert.equal(host.package, PACKAGE_NAME);
  assert.equal(host.face, 'host');
  assert.equal(client.package, PACKAGE_NAME);
  assert.equal(host.invocations.length, 1);
  assert.equal(client.descriptors.length, 1);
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
  const enhance = createContribution(createCodecs()).invocations[0];
  assert.equal(enhance.method, 'enhance');
  assert.equal(enhance.parameters.length, 2);
  assert.deepEqual(enhance.parameters.map(parameter => [parameter.name, parameter.wire, parameter.source]), [
    ['agent', 'agentId', 'lookup'],
    ['text', 'text', 'json'],
  ]);
  assert.equal(enhance.parameters[0].lookup, 'agent');
  assert.equal(enhance.parameters[0].codec.typeSymbol, SESSION_ID_TYPE);
  assert.deepEqual(enhance.cancellation, { parameter: 'signal' });
  assert.equal(enhance.parameters.some(parameter => parameter.wire === 'signal'), false);
  assert.equal(enhance.parameters.some(parameter => ['revision', 'provider', 'model', 'maxTokens'].includes(parameter.wire)), false);
  assert.equal(enhance.scope, undefined);
  const wireFields = Object.fromEntries(enhance.parameters.map(parameter => [
    parameter.wire, parameter.wire === 'agentId' ? 'session-1' : 'Draft',
  ]));
  assert.deepEqual(Object.keys(wireFields), ['agentId', 'text']);
  assert.equal(JSON.stringify(wireFields).includes('signal'), false);
});

test('strict boundary parsers reject extra fields, missing fields, wrong types, and oversized text', () => {
  const codecs = createCodecs();
  assert.deepEqual(Object.keys(codecs).sort(), ['agentId', 'result', 'text']);
  const result = { text: 'ok', provider: 'p', model: 'm', usageReported: true };
  assert.deepEqual(codecs.result.create().parse(result), result);
  assert.throws(() => codecs.result.create().parse({ ...result, extra: true }), /Unexpected field/);
  assert.throws(() => codecs.result.create().parse({ ...result, usageReported: 'yes' }), /boolean/);
  assert.throws(() => codecs.result.create().parse({ ...result, provider: undefined }), /string boundary/);
  assert.throws(() => codecs.result.create().parse({ ...result, text: '' }), /string boundary/);
  assert.throws(() => codecs.text.create().parse(''), /string boundary/);
  assert.throws(() => codecs.text.create().parse('x'.repeat(20001)), /string boundary/);
  assert.throws(() => codecs.agentId.create().parse(''), /string boundary/);
});
