import { createHash, randomUUID } from 'node:crypto';

const DEFAULT_MAX_TOKENS = 2048;
const MIN_MAX_TOKENS = 256;
const MAX_MAX_TOKENS = 8192;
const MAX_INPUT_LENGTH = 20000;
const MAX_PREFERENCE_LENGTH = 1000;
const REQUEST_TIMEOUT_MS = 60000;
const ITERATOR_CLOSE_TIMEOUT_MS = 1000;
const SYSTEM_RULES = [
  'Rewrite the user prompt to improve clarity while preserving its original intent.',
  'Preserve the original meaning, language, numbers, formatting, and explicit prohibitions.',
  'Do not invent facts, audiences, constraints, or requirements absent from the draft.',
  'Return only the improved prompt. If it is already clear or too short to improve, return it unchanged.',
].join(' ');

export class PromptEnhancerError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RemoteError';
    this.code = code;
    this.details = details;
  }
  isDSHRemoteError = true;
}

function fail(code, message, details) {
  return new PromptEnhancerError(code, message, details);
}

function providerFailure(reason) {
  const code = typeof reason?.failure?.code === 'string' ? reason.failure.code : '';
  if (code === 'RATE_LIMIT' || /QUOTA/i.test(code)) {
    return fail('PROVIDER_BUSY', 'The model route is busy or its free quota is exhausted');
  }
  if (code === 'TIMEOUT') return fail('TIMEOUT', 'The model request timed out');
  if (code === 'AUTH' || code === 'INVALID_REQUEST') {
    return fail('PROVIDER_CONFIG', 'The model route rejected its configuration or request');
  }
  if (code === 'EMPTY_RESPONSE') return fail('EMPTY_RESPONSE', 'Model returned no text');
  return fail('PROVIDER_ERROR', 'The model request failed');
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function revisionOf(config, generation) {
  return createHash('sha256')
    .update(JSON.stringify(stableValue(config)))
    .update(generation)
    .digest('hex');
}

function abortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('The enhancement request was aborted', 'AbortError');
}

function assertNotAborted(signal) {
  if (signal?.aborted) throw abortError(signal);
}

function nextWithSignal(iterator, signal) {
  assertNotAborted(signal);
  if (!signal) return iterator.next();
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(iterator.next()).then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort);
    });
  });
}

function resolveMaxTokens(value) {
  const maxTokens = value ?? DEFAULT_MAX_TOKENS;
  if (!Number.isInteger(maxTokens) || maxTokens < MIN_MAX_TOKENS || maxTokens > MAX_MAX_TOKENS) {
    throw fail('INVALID_CONFIG', `maxTokens must be an integer from ${MIN_MAX_TOKENS} to ${MAX_MAX_TOKENS}`);
  }
  return maxTokens;
}

async function closeIterator(iterator) {
  if (typeof iterator.return !== 'function') return;
  let timer;
  try {
    const closing = Promise.resolve(iterator.return()).catch(() => undefined);
    await Promise.race([
      closing,
      new Promise(resolve => { timer = setTimeout(resolve, ITERATOR_CLOSE_TIMEOUT_MS); }),
    ]);
  } catch {
    // 关闭是尽力而为，不能掩盖原始流结果。
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function createEnhancer({ getConfig: readConfig, isLiveAgent, runMaintenance, stream, timeoutMs = REQUEST_TIMEOUT_MS }) {
  if (typeof readConfig !== 'function' || typeof isLiveAgent !== 'function'
      || typeof runMaintenance !== 'function' || typeof stream !== 'function') {
    throw new TypeError('Enhancer dependencies are incomplete');
  }

  const generation = randomUUID();
  const lifetime = new AbortController();
  const active = new Map();
  let disposed = false;

  function currentConfig() {
    return readConfig() ?? {};
  }

  function getConfig() {
    const config = currentConfig();
    const provider = typeof config.provider === 'string' ? config.provider.trim() : '';
    const model = typeof config.model === 'string' ? config.model.trim() : '';
    const confirmedFree = provider.length > 0 && model.length > 0
      && typeof config.freeConfirmedProvider === 'string'
      && typeof config.freeConfirmedModel === 'string'
      && config.freeConfirmedProvider.trim() === provider
      && config.freeConfirmedModel.trim() === model;
    const preferenceValid = config.preference === undefined || typeof config.preference === 'string';
    const preference = typeof config.preference === 'string' ? config.preference : '';
    let maxTokens = DEFAULT_MAX_TOKENS;
    let maxTokensValid = true;
    try {
      maxTokens = resolveMaxTokens(config.maxTokens);
    } catch {
      maxTokensValid = false;
    }
    return {
      provider,
      model,
      revision: revisionOf(config, generation),
      ready: Boolean(provider && model && confirmedFree && maxTokensValid
        && preferenceValid && preference.length <= MAX_PREFERENCE_LENGTH),
      confirmedFree,
      maxTokens,
    };
  }

  async function collect(agent, text, expectedRevision, callerSignal) {
    const initial = getConfig();
    if (disposed) throw fail('PLUGIN_DISPOSED', 'The prompt enhancer is unloading');
    if (!agent || !isLiveAgent(agent)) throw fail('AGENT_NOT_LIVE', 'The target Agent is no longer live');
    if (!initial.ready) throw fail('CONFIG_NOT_READY', 'Choose a provider/model and confirm that this exact route is free');
    if (expectedRevision !== initial.revision) throw fail('CONFIG_CHANGED', 'The model configuration changed; refresh and try again');
    if (typeof text !== 'string' || !text.trim()) throw fail('EMPTY_INPUT', 'Enter a prompt before enhancing it');
    if (text.length > MAX_INPUT_LENGTH) throw fail('INPUT_TOO_LONG', `Prompt exceeds ${MAX_INPUT_LENGTH} characters`);
    if (callerSignal?.aborted) throw abortError(callerSignal);

    const config = currentConfig();
    const maxTokens = resolveMaxTokens(config.maxTokens);
    const preference = typeof config.preference === 'string' ? config.preference : '';
    if (preference.length > MAX_PREFERENCE_LENGTH) {
      throw fail('INVALID_CONFIG', `preference exceeds ${MAX_PREFERENCE_LENGTH} characters`);
    }

    const key = agent.id;
    if (active.has(key)) throw fail('AGENT_BUSY', 'An enhancement request is already active for this session');

    const schedule = () => runMaintenance(agent, async maintenanceSignal => {
      const latest = getConfig();
      if (disposed) throw fail('PLUGIN_DISPOSED', 'The prompt enhancer is unloading');
      if (!isLiveAgent(agent)) throw fail('AGENT_NOT_LIVE', 'The target Agent is no longer live');
      if (latest.revision !== expectedRevision) throw fail('CONFIG_CHANGED', 'The model configuration changed; refresh and try again');
      if (!latest.ready) throw fail('CONFIG_NOT_READY', 'The model route is not confirmed as free');

      const timeout = new AbortController();
      const timer = setTimeout(() => timeout.abort(new DOMException('Enhancement timed out', 'TimeoutError')), timeoutMs);
      const signal = AbortSignal.any([lifetime.signal, timeout.signal, ...(callerSignal ? [callerSignal] : []), ...(maintenanceSignal ? [maintenanceSignal] : [])]);
      const abortOutcome = () => {
        if (disposed) return fail('PLUGIN_DISPOSED', 'The prompt enhancer is unloading');
        if (callerSignal?.aborted) return abortError(callerSignal);
        if (timeout.signal.aborted) return fail('TIMEOUT', 'The enhancement request timed out');
        return fail('CANCELLED', 'The enhancement request was cancelled');
      };
      const system = preference ? `${SYSTEM_RULES}\nUser preference: ${preference}` : SYSTEM_RULES;
      const blocks = new Map();
      let usageReported = false;
      let finished = false;
      let iterator;

      try {
        iterator = stream({
          provider: latest.provider,
          model: latest.model,
          // DSH 的消息内容是内容块数组；字符串会在 pi-ai 适配器转换前报错。
          messages: [{ role: 'user', content: [{ type: 'text', text }] }],
          system,
          maxTokens,
          signal,
          sessionId: agent.id,
          purpose: 'prompt-enhancer',
        })[Symbol.asyncIterator]();
        while (true) {
          const item = await nextWithSignal(iterator, signal);
          if (item.done) break;
          const chunk = item.value;
          if (chunk?.type === 'usage') usageReported = true;
          if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') {
            blocks.set(chunk.index, (blocks.get(chunk.index) ?? '') + chunk.text);
          }
          if (chunk?.type === 'finish') {
            if (signal.aborted) throw abortOutcome();
            const reason = chunk.reason;
            if (reason?.kind === 'error') throw providerFailure(reason);
            if (reason?.kind === 'max-tokens') throw fail('RESPONSE_TRUNCATED', 'Model output reached the token limit');
            if (reason?.kind !== 'stop') {
              const kind = reason?.kind ?? 'unknown';
              throw fail('INCOMPLETE_RESPONSE', `Model stream ended with ${kind}`);
            }
            finished = true;
            break;
          }
        }
      } catch (error) {
        if (signal.aborted) throw abortOutcome();
        if (error instanceof PromptEnhancerError) throw error;
        throw fail('PROVIDER_ERROR', 'The model stream failed');
      } finally {
        clearTimeout(timer);
        if (iterator) await closeIterator(iterator);
      }

      const resultText = [...blocks.entries()].sort(([a], [b]) => a - b).map(([, value]) => value).join('');
      if (!finished) throw fail('INCOMPLETE_RESPONSE', 'Model stream ended without a finish marker');
      if (!resultText.trim()) throw fail('EMPTY_RESPONSE', 'Model returned no text');
      if (signal.aborted) throw abortOutcome();
      if (disposed) throw fail('PLUGIN_DISPOSED', 'The prompt enhancer is unloading');
      if (!isLiveAgent(agent)) throw fail('AGENT_NOT_LIVE', 'The target Agent is no longer live');
      if (!getConfig().ready) throw fail('CONFIG_NOT_READY', 'The model route is no longer valid');
      return { text: resultText, provider: latest.provider, model: latest.model, usageReported };
    });

    let task;
    try {
      task = Promise.resolve(schedule());
    } catch (error) {
      if (callerSignal?.aborted) throw abortError(callerSignal);
      throw fail('AGENT_BUSY', 'The session is busy');
    }
    active.set(key, task);
    try {
      return await task;
    } finally {
      if (active.get(key) === task) active.delete(key);
    }
  }

  return {
    getConfig,
    enhance(agent, text, revision, signal) {
      return collect(agent, text, revision, signal);
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      lifetime.abort(new DOMException('Prompt enhancer is unloading', 'AbortError'));
      await Promise.allSettled([...active.values()]);
    },
  };
}
