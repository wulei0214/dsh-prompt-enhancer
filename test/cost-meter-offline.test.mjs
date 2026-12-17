import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createEnhancer } from '../lib/enhance.js';

const billingFile = path.join(
  process.env.DSH_COST_METER_DIR
    ?? path.join(process.env.USERPROFILE ?? '', '.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-cost-meter'),
  'lib', 'billing-stream.js',
);

let createLlmStreamBilling;
try {
  ({ createLlmStreamBilling } = await import(pathToFileURL(billingFile).href));
} catch {
  createLlmStreamBilling = null;
}

const config = {
  provider: 'offline-route', model: 'offline-model:free',
  freeConfirmedProvider: 'offline-route', freeConfirmedModel: 'offline-model:free',
  maxTokens: 2048, preference: '',
};
const chunks = [
  { type: 'text-delta', index: 0, text: 'Offline result' },
  { type: 'usage', usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10 } },
  { type: 'finish', reason: { kind: 'stop' } },
];

function simulate({ streamChunks = chunks, sessionId = 'session-1', signal } = {}) {
  const accounts = [];
  const listener = createLlmStreamBilling({
    account: (...args) => { accounts.push(args); },
    now: () => 1700000000000,
  });
  const agent = { id: sessionId };
  const source = async function* () { for (const chunk of streamChunks) yield chunk; };
  const enhancer = createEnhancer({
    getConfig: () => config,
    isLiveAgent: candidate => candidate === agent,
    runMaintenance: async (_agent, operation) => operation(),
    stream: options => listener(options, () => source()),
  });
  const result = enhancer.enhance(agent, 'Draft', enhancer.getConfig().revision, signal);
  return { accounts, result };
}

test('installed cost-meter listener receives the simulated usage once with the live session id', { skip: createLlmStreamBilling === null ? 'dsh-cost-meter not installed at the configured path' : false }, async () => {
  const { accounts, result } = simulate();
  const reply = await result;
  assert.equal(reply.text, 'Offline result');
  assert.equal(reply.usageReported, true);
  assert.equal(accounts.length, 1);
  assert.deepEqual(accounts[0].slice(0, 5), [
    { inputTokens: 7, outputTokens: 3, totalTokens: 10 },
    'offline-model:free',
    'session-1',
    1700000000000,
    'offline-route',
  ]);
});

test('missing usage is surfaced as unreported and creates no account entry', { skip: createLlmStreamBilling === null ? 'dsh-cost-meter not installed at the configured path' : false }, async () => {
  const { accounts, result } = simulate({
    streamChunks: chunks.filter(chunk => chunk.type !== 'usage'),
  });
  const reply = await result;
  assert.equal(reply.text, 'Offline result');
  assert.equal(reply.usageReported, false);
  assert.equal(accounts.length, 0);
});

test('cancel after usage propagates close without retrying or duplicating accounting', { skip: createLlmStreamBilling === null ? 'dsh-cost-meter not installed at the configured path' : false }, async () => {
  const controller = new AbortController();
  let closeCount = 0;
  const accounts = [];
  const listener = createLlmStreamBilling({ account: (...args) => accounts.push(args) });
  const agent = { id: 'session-cancel' };
  let enqueued = false;
  const source = () => ({
    [Symbol.asyncIterator]() {
      return {
        next() {
          if (enqueued) {
            controller.abort();
            return Promise.reject(controller.signal.reason);
          }
          enqueued = true;
          return Promise.resolve({ done: false, value: chunks[1] });
        },
        async return() { closeCount += 1; return { done: true }; },
      };
    },
  });
  const enhancer = createEnhancer({
    getConfig: () => config,
    isLiveAgent: candidate => candidate === agent,
    runMaintenance: async (_agent, operation) => operation(),
    stream: options => listener(options, () => source()),
  });
  await assert.rejects(enhancer.enhance(agent, 'Draft', enhancer.getConfig().revision, controller.signal), { name: 'AbortError' });
  // The upstream saw one pull, the consumer closed it through both wrappers,
  // and the already-reported usage is accounted once, not per wrapper layer.
  assert.equal(closeCount, 1);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0][2], 'session-cancel');
});
