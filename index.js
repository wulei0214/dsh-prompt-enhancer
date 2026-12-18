import { createEnhancer } from './lib/enhance.js';
import { createCodecs, createContribution, NAMESPACE } from './lib/wire.js';

export const name = '@local/dsh-prompt-enhancer';
export const inject = ['llm', 'agents', 'typert'];

export function apply(ctx) {
  const enhancer = createEnhancer({
    isLiveAgent: agent => ctx.agents.get(agent.id) === agent,
    // 与 DSH 下一会话步骤使用同一模型选择；已切换但尚未发送的 pending 选择也会被读取。
    resolveModel: agent => agent.model.current(),
    runMaintenance: (agent, operation) => agent.runMaintenance(operation),
    stream: options => ctx.llm.stream(options),
  });

  const service = {
    ctx,
    typertRemote: undefined,
    enhance(agent, text, signal) {
      return enhancer.enhance(agent, text, signal);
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
