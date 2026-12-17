import z from '@deepseek-ai/schemastery';
import { createEnhancer } from './lib/enhance.js';
import { createCodecs, createContribution, NAMESPACE } from './lib/wire.js';

export const name = '@local/dsh-prompt-enhancer';
export const inject = ['llm', 'agents', 'typert'];

const CONFIG_FIELDS = ['provider', 'model', 'freeConfirmedProvider', 'freeConfirmedModel', 'maxTokens', 'preference'];

function unwrapConfigValue(value) {
  return value && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value;
}

export function normalizeConfig(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const value = Object.fromEntries(CONFIG_FIELDS.map(field => [field, unwrapConfigValue(source[field])]));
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

// 使用 DSH 原生支持的可变 Schemastery 字段，让插件管理页可以显式填写并实时保存配置。
export const Config = z.object({
  provider: z.string().default('')
    .description('模型提供商的精确路由标识，只填写你已确认免费的路由。')
    .volatile(),
  model: z.string().default('')
    .description('模型标识，与 provider 组成一条完整路由。')
    .volatile(),
  freeConfirmedProvider: z.string().default('')
    .description('必须与 provider 完全一致，表示你已核实该路由免费。')
    .volatile(),
  freeConfirmedModel: z.string().default('')
    .description('必须与 model 完全一致，表示你已核实该路由免费。')
    .volatile(),
  maxTokens: z.number().default(2048)
    .description('输出上限，必须是 256 到 8192 的整数；默认 2048。')
    .volatile(),
  preference: z.string().default('')
    .description('可选的简短改写偏好，最多 1000 字符。')
    .volatile(),
});

export function apply(ctx, config) {
  const enhancer = createEnhancer({
    getConfig: () => normalizeConfig(config),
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
