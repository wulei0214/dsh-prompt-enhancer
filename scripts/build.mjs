import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const stripExports = source => source.replace(/^export /gm, '');
const stripImports = source => source.replace(/^import .* from ['"].*['"];?\r?\n/gm, '');

// 浏览器产物保持自包含：DSH 的 ModuleLoader 提供 React，
// 插件逻辑均为普通 JavaScript 并由本仓库离线测试覆盖，不引入第三方打包器。
export function buildArtifact() {
  return `window.__ModuleLoader__.load({
  id: '@local/dsh-prompt-enhancer',
  factory(require) {
    'use strict';
    const React = require('react');
${stripExports(stripImports(read('lib/wire.js')))}
${stripExports(stripImports(read('client/controller.js')))}
${stripExports(stripImports(read('client/view.js')))}
    return {
      inject: ['slots', 'locale', 'remote'],
      async apply(ctx) {
        let remote = null;
        let available = false;
        try {
          await ctx.remote.$mount(createClientContribution(createCodecs()));
          remote = ctx.get('remote.promptEnhancer');
          if (!remote) throw new Error('Remote namespace did not become available');
          available = true;
        } catch (error) {
          try { ctx.logger?.error?.('prompt enhancer: remote mount unavailable: %s', error instanceof Error ? error.message : String(error)); } catch {}
        }
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'prompt enhancer: dictionaries');
        const View = createView(React, { get available() { return available; }, get remote() { return remote; } });
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'prompt-enhancer',
          order: 30,
          locale: NS,
        }, View));
      },
    };
  },
});
`;
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  const artifact = buildArtifact();
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'client.js');
  fs.writeFileSync(target, artifact, 'utf8');
  process.stdout.write(`built ${target} (${Buffer.byteLength(artifact)} bytes)\n`);
}
