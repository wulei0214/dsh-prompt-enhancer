import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LIMITS, createClientContribution, createCodecs } from '../lib/wire.js';
import { buildArtifact } from '../scripts/build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const manifest = JSON.parse(read('package.json'));

test('manifest, locales, patch, icon and docs are internally consistent', () => {
  assert.equal(manifest.name, '@local/dsh-prompt-enhancer');
  assert.equal(manifest.version, '0.2.1');
  assert.equal(manifest.private, true);
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.engines.dsh, '>=0.3.0-rc.2 <0.3.1');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(manifest.dependencies, undefined);
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-client-ui-conversation',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-typert-registry',
  ]);
  assert.equal(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-plugin-manager'), false);
  assert.equal(manifest.exports['.'], './index.js');
  assert.equal(manifest.exports['./client'], './client.js');
  assert.equal(manifest.exports['./icon'], './icon.svg');
  for (const relative of [...manifest.files, 'scripts/build.mjs', 'README.md']) {
    if (relative.includes('*')) continue;
    const target = path.join(root, relative);
    assert.ok(fs.existsSync(target), `missing package resource ${relative}`);
  }
  for (const locale of ['zh', 'en']) {
    const data = JSON.parse(read(`locale/${locale}.json`));
    assert.ok(data.meta.title.length > 2);
    assert.ok(data.meta.description.length > 20);
    assert.equal(data.meta.detail, 'docs/使用说明.md');
  }
  const zh = JSON.parse(read('locale/zh.json'));
  assert.match(zh.meta.description, /当前会话/);
  assert.doesNotMatch(zh.meta.description, /插件配置|免费确认/);
  const icon = read('icon.svg');
  assert.match(icon, /^<svg[^>]+width="64"[^>]+height="64"[^>]+viewBox="0 0 64 64"/);
  assert.ok(Buffer.byteLength(icon) < 256 * 1024);
  const patch = read('cordis.patch.yml');
  assert.match(patch, /name: '@local\/dsh-prompt-enhancer'/);
  assert.doesNotMatch(patch, /provider:|model:|freeConfirmed|maxTokens|preference|config:/);
});

test('built browser artifact mounts only the conversation icon and no settings page', async () => {
  const artifact = pathToFileURL(path.join(root, 'client.js')).href;
  let loaderCall;
  const previous = globalThis.window;
  globalThis.window = { __ModuleLoader__: { load(value) { loaderCall = value; } } };
  try {
    await import(`${artifact}?test=${Date.now()}`);
    assert.equal(loaderCall.id, '@local/dsh-prompt-enhancer');
    const plugin = loaderCall.factory(name => {
      assert.equal(name, 'react');
      return {};
    });
    assert.deepEqual(plugin.inject, ['slots', 'locale', 'remote']);
    let mounted;
    const registrations = [];
    let dictionaries;
    const effects = [];
    const remote = {
      enhance: async () => { throw new Error('must not send in mount test'); },
    };
    const remoteFacade = new Proxy({
      async $mount(contribution) {
        mounted = contribution;
        return async () => {};
      },
    }, {
      get(target, property) {
        if (property in target) return target[property];
        throw new Error(`cannot get property "remote.${String(property)}" without inject`);
      },
    });
    const ctx = {
      remote: remoteFacade,
      get(name) { return name === 'remote.promptEnhancer' ? remote : undefined; },
      logger: { error(...args) { throw new Error(`mount log: ${args.join(' ')}`); } },
      locale: { register(namespace, values) { dictionaries = { namespace, values }; return () => {}; } },
      effect(factory) { effects.push(factory()); return () => {}; },
      slots: {
        inject(name, callback) {
          assert.equal(name, 'conversation.input.right');
          callback();
        },
        register(options, component) { registrations.push({ options, component }); return () => {}; },
      },
    };
    await plugin.apply(ctx);
    const expected = createClientContribution(createCodecs());
    assert.equal(mounted.package, expected.package);
    assert.deepEqual(
      mounted.descriptors.map(item => [item.namespace, item.method, item.parameters.map(parameter => parameter.wire)]),
      expected.descriptors.map(item => [item.namespace, item.method, item.parameters.map(parameter => parameter.wire)]),
    );
    assert.equal(mounted.descriptors.length, 1);
    assert.deepEqual(mounted.descriptors[0].parameters.map(parameter => parameter.wire), ['agentId', 'text']);
    assert.equal(registrations.length, 1);
    const [composer] = registrations;
    assert.equal(composer.options.name, 'conversation.input.right');
    assert.equal(composer.options.id, 'prompt-enhancer');
    assert.equal(composer.options.order, 30);
    assert.equal(composer.options.locale, 'promptEnhancer');
    assert.equal(typeof composer.component, 'function');
    assert.equal(dictionaries.namespace, 'promptEnhancer');
    for (const key of ['action', 'loading', 'cancel', 'restoreOriginal', 'error_MODEL_NOT_SELECTED', 'error_PROVIDER_BUSY', 'error_REASONING_TRUNCATED']) {
      assert.ok(dictionaries.values.zh[key], `missing zh.${key}`);
      assert.ok(dictionaries.values.en[key], `missing en.${key}`);
    }
    assert.equal('settingsPresetLabel' in dictionaries.values.zh, false);
    assert.equal(effects.length, 1);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test('browser artifact replaces drafts without submitting messages, reading config or opening its own HTTP transport', () => {
  const source = read('client.js');
  assert.match(source, /actions\.setDraft\(text\)/);
  assert.match(source, /controller\.noteDraft\(draft\)/);
  assert.doesNotMatch(source, /\bsubmit\s*\(/);
  assert.doesNotMatch(source, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /XMLHttpRequest|WebSocket\(/);
  assert.doesNotMatch(source, /getConfig|refreshConfig|createSettingsView|SETTINGS_ROW_KEY|setInterval/);
  assert.match(source, /ctx\.remote\.\$mount/);
  assert.match(source, /dependencies\.remote\.enhance\(id, text, signal\)/);
});

test('browser artifact uses an icon-only trigger with tooltip and no legacy text-button or settings styles', () => {
  const source = read('client.js');
  for (const className of ['dsh-pe-entry', 'dsh-pe-trigger', 'dsh-pe-tooltip', 'dsh-pe-icon', 'dsh-pe-spin', 'dsh-pe-sr']) {
    assert.ok(source.includes(`.${className}`) || source.includes(`'${className}'`), `missing ${className}`);
  }
  for (const obsolete of [
    'dsh-pe-button', 'dsh-pe-status', 'dsh-pe-progress', 'dsh-pe-indeterminate', 'dsh-pe-settings',
  ]) {
    assert.equal(source.includes(obsolete), false, `obsolete style ${obsolete} remains`);
  }
  assert.match(source, /aria-label/);
  assert.doesNotMatch(source, /aria-description/);
  assert.match(source, /role: 'tooltip'/);
  assert.match(source, /M12 3c\.8 5\.3/);
});

test('shared limits stay centralized in the source files', () => {
  for (const relative of ['client/controller.js', 'client/view.js', 'lib/enhance.js']) {
    const source = read(relative);
    assert.doesNotMatch(source, /\b20000\b|\b2048\b|\b8192\b/);
  }
  assert.equal(LIMITS.draftMax, 20000);
  assert.equal(LIMITS.maxTokens.default, 2048);
  assert.deepEqual(LIMITS, {
    draftMax: 20000,
    maxTokens: { default: 2048 },
  });
});

test('zh and en dictionaries expose identical key sets', async () => {
  const view = await import(pathToFileURL(path.join(root, 'client/view.js')).href);
  const zhKeys = Object.keys(view.zh).sort();
  const enKeys = Object.keys(view.en).sort();
  assert.deepEqual(zhKeys, enKeys);
});

test('committed client.js matches the current source build', () => {
  assert.equal(read('client.js'), buildArtifact(), 'client.js is stale; run node scripts/build.mjs');
});
