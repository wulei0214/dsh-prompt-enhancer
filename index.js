import { createEnhancer } from './lib/enhance.js';
import { createCodecs, createContribution, NAMESPACE } from './lib/wire.js';

export const name = '@local/dsh-prompt-enhancer';
export const inject = ['llm', 'agents', 'typert'];

export function normalizeConfig(raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const strings = ['provider', 'model', 'freeConfirmedProvider', 'freeConfirmedModel', 'preference'];
  for (const field of strings) {
    if (value[field] !== undefined && typeof value[field] !== 'string') {
      throw new TypeError(`prompt enhancer: ${field} must be a string`);
    }
  }
  if (value.maxTokens !== undefined && typeof value.maxTokens !== 'number') {
    throw new TypeError('prompt enhancer: maxTokens must be a number');
  }
  return {
    provider: value.provider ?? '',
    model: value.model ?? '',
    freeConfirmedProvider: value.freeConfirmedProvider ?? '',
    freeConfirmedModel: value.freeConfirmedModel ?? '',
    maxTokens: value.maxTokens ?? 2048,
    preference: value.preference ?? '',
  };
}

// Standard Schema is the only Config hook Cordis requires. Keeping the
// normalized object shape explicit avoids a runtime dependency on packages
// that live inside the DSH installation.
export const Config = Object.freeze({
  '~standard': Object.freeze({
    version: 1,
    vendor: 'prompt-enhancer',
    validate(value) {
      try {
        return { value: normalizeConfig(value) };
      } catch (error) {
        return { issues: [{ message: error instanceof Error ? error.message : String(error) }] };
      }
    },
  }),
});

export function apply(ctx, config) {
  const enhancer = createEnhancer({
    getConfig: () => config,
    isLiveAgent: agent => ctx.agents.get(agent.id) === agent,
    runMaintenance: (agent, operation) => agent.runMaintenance(operation),
    stream: options => ctx.llm.stream(options),
  });

  const service = {
    ctx,
    typertRemote: undefined,
    getConfig() {
      return enhancer.getConfig();
    },
    enhance(agent, text, revision, signal) {
      return enhancer.enhance(agent, text, revision, signal);
    },
  };
  service.typertRemote = Object.freeze({ service, serviceKey: NAMESPACE, namespace: NAMESPACE });

  const stopTypert = ctx.typert.register(createContribution(createCodecs()));
  const stopService = ctx.provide(NAMESPACE, service);

  ctx.effect(() => async () => {
    await enhancer.dispose();
    await stopTypert();
    stopService();
  }, 'prompt enhancer: request and registration lifetime');
}
