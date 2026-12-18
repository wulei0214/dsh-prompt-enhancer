import test from 'node:test';
import assert from 'node:assert/strict';
import { createContribution, createCodecs } from '../lib/wire.js';

function codec(typeSymbol, parse = value => value) {
  return { mode: 'strict', typeSymbol, create: () => ({ parse }) };
}

const codecs = {
  agentId: codec('@deepseek-ai/dsh-session/types#SessionId', value => {
    if (typeof value !== 'string' || !value) throw new TypeError('invalid session id');
    return value;
  }),
  text: codec('string', value => {
    if (typeof value !== 'string' || value.length > 20000) throw new TypeError('invalid text');
    return value;
  }),
  result: codec('@local/dsh-prompt-enhancer/EnhancementResult', value => value),
};

test('Host and Client share exactly one strict unary promptEnhancer descriptor', () => {
  const contribution = createContribution(codecs);
  assert.equal(contribution.package, '@local/dsh-prompt-enhancer');
  assert.equal(contribution.face, 'host');
  assert.deepEqual(contribution.schemas, []);
  assert.deepEqual(contribution.model, { services: [], events: [], objects: [] });
  assert.equal(contribution.invocations.length, 1);
  assert.deepEqual(contribution.invocations.map(({ namespace, method, mode }) => ({ namespace, method, mode })), [
    { namespace: 'promptEnhancer', method: 'enhance', mode: undefined },
  ]);
});

test('enhance resolves its first wire argument through the live agent lookup', () => {
  const enhance = createContribution(codecs).invocations[0];
  assert.deepEqual(enhance.parameters.map(({ name, wire, source, lookup }) => ({ name, wire, source, lookup })), [
    { name: 'agent', wire: 'agentId', source: 'lookup', lookup: 'agent' },
    { name: 'text', wire: 'text', source: 'json', lookup: undefined },
  ]);
  assert.equal(enhance.parameters[0].codec.typeSymbol, '@deepseek-ai/dsh-session/types#SessionId');
  assert.deepEqual(enhance.cancellation, { parameter: 'signal' });
  assert.equal(enhance.scope, undefined);
  assert.equal(enhance.parameters.some(parameter => parameter.wire === 'sessionId'), false);
  assert.equal(enhance.result.typeSymbol, codecs.result.typeSymbol);
});

test('the endpoint has strict codecs and no undeclared wire fields', () => {
  const enhance = createContribution(codecs).invocations[0];
  assert.equal(enhance.invocation.kind, 'direct');
  assert.equal(enhance.result.mode, 'strict');
  for (const parameter of enhance.parameters) assert.equal(parameter.codec.mode, 'strict');
  assert.equal(enhance.parameters[1].codec.create().parse('draft'), 'draft');
  assert.throws(() => enhance.parameters[1].codec.create().parse(123), /invalid text/);
});

test('built-in strict codecs accept only exact contract shapes', () => {
  const codecs = createCodecs();
  assert.equal(codecs.agentId.typeSymbol, '@deepseek-ai/dsh-session/types#SessionId');
  assert.equal(codecs.agentId.create().parse('session-1'), 'session-1');
  assert.throws(() => codecs.agentId.create().parse(''), /boundary/);
  assert.throws(() => codecs.text.create().parse(''), /boundary/);
  assert.throws(() => codecs.text.create().parse('x'.repeat(20001)), /boundary/);
  const result = { text: 'ok', provider: 'p', model: 'm', usageReported: false };
  assert.deepEqual(codecs.result.create().parse(result), result);
  assert.throws(() => codecs.result.create().parse({ ...result, text: 5 }), /string/);
});
