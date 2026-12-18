import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnhancer } from '../lib/enhance.js';

const baseConfig = {
  provider: 'free-route',
  model: 'text-model:free',
  freeConfirmedProvider: 'free-route',
  freeConfirmedModel: 'text-model:free',
  maxTokens: 2048,
  preference: '',
};
const agent = { id: 'session-1' };

function streamOf(chunks) {
  return async function* () {
    for (const chunk of chunks) yield chunk;
  };
}

function harness({ config = baseConfig, getConfig: customGetConfig, chunks, live = true, liveCheck, maintenanceError, runMaintenance, stream: customStream, timeoutMs } = {}) {
  const calls = { dispatched: [], maintenance: 0 };
  const enhancer = createEnhancer({
    getConfig: customGetConfig ?? (() => config),
    isLiveAgent: liveCheck ?? (candidate => live && candidate === agent),
    runMaintenance: runMaintenance ?? (async (_agent, operation) => {
      calls.maintenance += 1;
      if (maintenanceError) throw maintenanceError;
      return operation();
    }),
    timeoutMs,
    stream: options => {
      calls.dispatched.push(options);
      return customStream ? customStream(options) : streamOf(chunks ?? [
        { type: 'text-delta', index: 0, text: 'Improved prompt' },
        { type: 'usage', usage: { inputTokens: 4, outputTokens: 3 } },
        { type: 'finish', reason: { kind: 'stop' } },
      ])();
    },
  });
  return { enhancer, calls };
}

async function expectNoDispatch(result) {
  const { enhancer, calls } = result;
  const revision = enhancer.getConfig().revision;
  await assert.rejects(enhancer.enhance(agent, 'Draft', revision), { code: /.+/ });
  assert.equal(calls.dispatched.length, 0);
}

test('unconfigured or unconfirmed route is never ready and dispatches no request', async () => {
  const { enhancer, calls } = harness({
    config: { ...baseConfig, provider: '', model: '', freeConfirmedProvider: '', freeConfirmedModel: '' },
  });
  assert.equal(enhancer.getConfig().ready, false);
  await assert.rejects(enhancer.enhance(agent, 'Draft', enhancer.getConfig().revision), { code: /.+/ });
  assert.equal(calls.dispatched.length, 0);

  const unconfirmed = harness({ config: { ...baseConfig, freeConfirmedModel: 'another-model' } });
  assert.equal(unconfirmed.enhancer.getConfig().confirmedFree, false);
  await assert.rejects(unconfirmed.enhancer.enhance(agent, 'Draft', unconfirmed.enhancer.getConfig().revision), { code: /.+/ });
  assert.equal(unconfirmed.calls.dispatched.length, 0);
});

test('empty and over-limit drafts are rejected before entering maintenance', async () => {
  const result = harness();
  const revision = result.enhancer.getConfig().revision;
  await assert.rejects(result.enhancer.enhance(agent, '  ', revision), { code: /.+/ });
  await assert.rejects(result.enhancer.enhance(agent, 'x'.repeat(20001), revision), { code: /.+/ });
  assert.equal(result.calls.maintenance, 0);
  assert.equal(result.calls.dispatched.length, 0);
});

test('stale configuration revision is rejected before dispatch', async () => {
  const result = harness();
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', 'stale-revision'), { code: /.+/ });
  assert.equal(result.calls.dispatched.length, 0);
});

test('aborted caller and non-live Agent are rejected before dispatch', async () => {
  const aborted = harness();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(aborted.enhancer.enhance(agent, 'Draft', aborted.enhancer.getConfig().revision, controller.signal), { name: 'AbortError' });
  assert.equal(aborted.calls.dispatched.length, 0);

  const dead = harness({ live: false });
  await assert.rejects(dead.enhancer.enhance(agent, 'Draft', dead.enhancer.getConfig().revision), { code: /.+/ });
  assert.equal(dead.calls.dispatched.length, 0);
});

test('busy maintenance lock rejects enhancement without dispatching', async () => {
  const busy = Object.assign(new Error('Agent maintenance is busy'), { code: 'AGENT_BUSY' });
  const result = harness({ maintenanceError: busy });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), { code: 'AGENT_BUSY' });
  assert.equal(result.calls.dispatched.length, 0);
});

test('success sends one exact route request with only current draft and live session id', async () => {
  const result = harness();
  const reply = await result.enhancer.enhance(agent, 'Current draft', result.enhancer.getConfig().revision);
  assert.deepEqual(reply, {
    text: 'Improved prompt', provider: 'free-route', model: 'text-model:free', usageReported: true,
  });
  assert.equal(result.calls.dispatched.length, 1);
  assert.equal(result.calls.maintenance, 1);
  assert.equal(result.calls.dispatched[0].provider, 'free-route');
  assert.equal(result.calls.dispatched[0].model, 'text-model:free');
  assert.equal(result.calls.dispatched[0].sessionId, 'session-1');
  assert.deepEqual(result.calls.dispatched[0].messages, [{
    role: 'user', content: [{ type: 'text', text: 'Current draft' }],
  }]);
  assert.equal(result.calls.dispatched[0].temperature, undefined);
  assert.equal(result.calls.dispatched[0].maxTokens, 2048);
  assert.equal(result.calls.dispatched[0].tools, undefined);
  assert.match(result.calls.dispatched[0].system, /preserve the original meaning/i);
});

test('text deltas are aggregated by block index while reasoning is ignored', async () => {
  const result = harness({ chunks: [
    { type: 'text-delta', index: 2, text: 'second' },
    { type: 'reasoning-delta', index: 1, text: 'private reasoning' },
    { type: 'text-delta', index: 0, text: 'first ' },
    { type: 'text-delta', index: 2, text: ' block' },
    { type: 'usage', usage: { inputTokens: 2, outputTokens: 2 } },
    { type: 'finish', reason: { kind: 'stop' } },
  ] });
  const reply = await result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision);
  assert.equal(reply.text, 'first second block');
  assert.equal(reply.usageReported, true);
  assert.doesNotMatch(reply.text, /private reasoning/);
});

for (const reason of ['error', 'aborted', 'max-tokens', 'tool-calls']) {
  test(`finish reason ${reason} is not returned as a successful result`, async () => {
    const result = harness({ chunks: [
      { type: 'text-delta', index: 0, text: 'partial output' },
      { type: 'finish', reason: reason === 'error' || reason === 'aborted'
        ? { kind: reason, failure: { code: 'FAILED', message: 'stream failed' } }
        : { kind: reason } },
    ] });
    await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision));
    assert.equal(result.calls.dispatched.length, 1);
  });
}

for (const [failureCode, expectedCode] of [
  ['RATE_LIMIT', 'PROVIDER_BUSY'],
  ['QUOTA_EXCEEDED', 'PROVIDER_BUSY'],
  ['AUTH', 'PROVIDER_CONFIG'],
  ['INVALID_REQUEST', 'PROVIDER_CONFIG'],
  ['TIMEOUT', 'TIMEOUT'],
  ['EMPTY_RESPONSE', 'EMPTY_RESPONSE'],
  ['TRANSPORT', 'PROVIDER_ERROR'],
  ['SERVER', 'PROVIDER_ERROR'],
]) {
  test(`provider finish error ${failureCode} is mapped to ${expectedCode} without leaking upstream details`, async () => {
    const result = harness({ chunks: [
      { type: 'text-delta', index: 0, text: 'partial output' },
      { type: 'finish', reason: { kind: 'error', failure: {
        code: failureCode, message: 'upstream secret detail must stay private', status: 429,
      } } },
    ] });
    await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), error => {
      assert.equal(error.code, expectedCode);
      assert.equal(error.isDSHRemoteError, true);
      assert.equal('upstream secret detail' in error, false);
      assert.equal(error.message.includes('upstream secret detail'), false);
      return true;
    });
    assert.equal(result.calls.dispatched.length, 1);
  });
}

test('token-limited output is reported truncation instead of a successful edit', async () => {
  const result = harness({ chunks: [
    { type: 'text-delta', index: 0, text: 'half a prompt' },
    { type: 'finish', reason: { kind: 'max-tokens' } },
  ] });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), { code: 'RESPONSE_TRUNCATED' });
  assert.equal(result.calls.dispatched.length, 1);
});

test('missing finish or empty text is rejected, and missing usage is reported honestly', async () => {
  const noFinish = harness({ chunks: [{ type: 'text-delta', index: 0, text: 'incomplete' }] });
  await assert.rejects(noFinish.enhancer.enhance(agent, 'Draft', noFinish.enhancer.getConfig().revision));

  const empty = harness({ chunks: [{ type: 'finish', reason: { kind: 'stop' } }] });
  await assert.rejects(empty.enhancer.enhance(agent, 'Draft', empty.enhancer.getConfig().revision));

  const noUsage = harness({ chunks: [
    { type: 'text-delta', index: 0, text: 'Valid result' },
    { type: 'finish', reason: { kind: 'stop' } },
  ] });
  const reply = await noUsage.enhancer.enhance(agent, 'Draft', noUsage.enhancer.getConfig().revision);
  assert.equal(reply.text, 'Valid result');
  assert.equal(reply.usageReported, false);
});

test('custom preference over the configured limit is rejected without dispatch', async () => {
  const result = harness({ config: { ...baseConfig, preference: 'x'.repeat(1001) } });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision));
  assert.equal(result.calls.dispatched.length, 0);
});

test('omitted optional config values use safe defaults', async () => {
  const result = harness({ config: {
    provider: 'free-route', model: 'text-model:free',
    freeConfirmedProvider: 'free-route', freeConfirmedModel: 'text-model:free',
  } });
  const reply = await result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision);
  assert.equal(result.enhancer.getConfig().maxTokens, 2048);
  assert.equal(reply.text, 'Improved prompt');
});

test('configuration changed while acquiring maintenance lock is rejected before dispatch', async () => {
  let config = { ...baseConfig };
  const result = harness({
    getConfig: () => config,
    runMaintenance: async (_agent, operation) => {
      config = { ...config, model: 'different-model' };
      return operation();
    },
  });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), { code: 'CONFIG_CHANGED' });
  assert.equal(result.calls.dispatched.length, 0);
});

test('configuration changed to another valid route during the stream keeps the original model', async () => {
  let config = { ...baseConfig };
  const nextConfig = {
    ...baseConfig,
    model: 'next-model:free',
    freeConfirmedModel: 'next-model:free',
  };
  const result = harness({
    getConfig: () => config,
    stream: () => (async function* () {
      yield { type: 'text-delta', index: 0, text: 'Original route result' };
      config = nextConfig;
      yield { type: 'finish', reason: { kind: 'stop' } };
    })(),
  });
  const reply = await result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision);
  assert.deepEqual(reply, {
    text: 'Original route result', provider: 'free-route', model: 'text-model:free', usageReported: false,
  });
  assert.equal(result.calls.dispatched.length, 1);
  assert.equal(result.enhancer.getConfig().model, 'next-model:free');
});

test('agent or configuration invalidated during the stream rejects the completed response', async () => {
  let alive = true;
  const removed = harness({
    liveCheck: candidate => alive && candidate === agent,
    stream: () => (async function* () {
      yield { type: 'text-delta', index: 0, text: 'Generated before removal' };
      alive = false;
      yield { type: 'finish', reason: { kind: 'stop' } };
    })(),
  });
  await assert.rejects(removed.enhancer.enhance(agent, 'Draft', removed.enhancer.getConfig().revision), { code: 'AGENT_NOT_LIVE' });
  assert.equal(removed.calls.dispatched.length, 1);

  let config = { ...baseConfig };
  const unconfirmed = harness({
    getConfig: () => config,
    stream: () => (async function* () {
      yield { type: 'text-delta', index: 0, text: 'Generated before config became invalid' };
      config = { ...baseConfig, freeConfirmedModel: 'different-model' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    })(),
  });
  await assert.rejects(unconfirmed.enhancer.enhance(agent, 'Draft', unconfirmed.enhancer.getConfig().revision), { code: 'CONFIG_NOT_READY' });
  assert.equal(unconfirmed.calls.dispatched.length, 1);
});

test('caller cancellation aborts the stream and closes its iterator', async () => {
  const controller = new AbortController();
  let closeCount = 0;
  let notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  const result = harness({
    stream: () => ({
      [Symbol.asyncIterator]() {
        return {
          next() { notifyStarted(); return new Promise(() => {}); },
          async return() { closeCount += 1; return { done: true }; },
        };
      },
    }),
  });
  const pending = result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision, controller.signal);
  await started;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(closeCount, 1);
});

test('disposing the enhancer aborts and drains an active request', async () => {
  let closeCount = 0;
  let notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  const result = harness({
    stream: () => ({
      [Symbol.asyncIterator]() {
        return {
          next() { notifyStarted(); return new Promise(() => {}); },
          async return() { closeCount += 1; return { done: true }; },
        };
      },
    }),
  });
  const pending = result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision);
  await started;
  await result.enhancer.dispose();
  await assert.rejects(pending, { code: 'PLUGIN_DISPOSED' });
  assert.equal(closeCount, 1);
});

test('a hung stream times out once, closes its iterator and does not retry', async () => {
  let closeCount = 0;
  const result = harness({
    timeoutMs: 15,
    stream: () => ({
      [Symbol.asyncIterator]() {
        return {
          next() { return new Promise(() => {}); },
          async return() { closeCount += 1; return { done: true }; },
        };
      },
    }),
  });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), { code: 'TIMEOUT' });
  assert.equal(result.calls.dispatched.length, 1);
  assert.equal(closeCount, 1);
});

test('provider failure is a single Remote-compatible error without retry', async () => {
  const result = harness({
    stream: () => ({
      [Symbol.asyncIterator]() {
        return {
          next() { return Promise.reject(new Error('upstream secret-free failure')); },
          async return() { return { done: true }; },
        };
      },
    }),
  });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), error => {
    assert.equal(error.code, 'PROVIDER_ERROR');
    assert.equal(error.isDSHRemoteError, true);
    assert.equal(error.message, 'The model stream failed');
    assert.equal('upstream secret-free failure' in error, false);
    return true;
  });
  assert.equal(result.calls.dispatched.length, 1);
});

test('synchronous stream creation failure is a sanitized single provider error without retry', async () => {
  let calls = 0;
  const result = harness({
    stream: () => {
      calls += 1;
      throw new Error('internal provider detail must not leak');
    },
  });
  await assert.rejects(result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision), error => {
    assert.equal(error.code, 'PROVIDER_ERROR');
    assert.equal(error.isDSHRemoteError, true);
    assert.equal(error.message, 'The model stream failed');
    assert.equal(error.message.includes('internal provider detail'), false);
    return true;
  });
  assert.equal(calls, 1);
});

test('the request contains only the explicitly allowed route and draft fields', async () => {
  const result = harness({ config: { ...baseConfig, preference: 'Keep it concise.' } });
  await result.enhancer.enhance(agent, 'Draft', result.enhancer.getConfig().revision);
  const options = result.calls.dispatched[0];
  assert.deepEqual(Object.keys(options).sort(), [
    'maxTokens', 'messages', 'model', 'provider', 'purpose', 'sessionId', 'signal', 'system',
  ]);
  assert.match(options.system, /Keep it concise\./);
  assert.equal(options.purpose, 'prompt-enhancer');
  assert.ok(options.signal instanceof AbortSignal);
});
