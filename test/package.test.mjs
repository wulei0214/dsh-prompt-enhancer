import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClientContribution, createCodecs } from '../lib/wire.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const manifest = JSON.parse(read('package.json'));

test('manifest, locales, patch, icon and docs are internally consistent', () => {
  assert.equal(manifest.name, '@local/dsh-prompt-enhancer');
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.private, true);
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.engines.dsh, '>=0.3.0-rc.2 <0.3.1');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-plugin-manager'));
  assert.equal(manifest.exports['.'], './index.js');
  assert.equal(manifest.exports['./client'], './client.js');
  assert.equal(manifest.exports['./icon'], './icon.svg');
  for (const relative of [...manifest.files, 'scripts/build.mjs']) {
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
  const icon = read('icon.svg');
  assert.match(icon, /^<svg[^>]+width="64"[^>]+height="64"[^>]+viewBox="0 0 64 64"/);
  assert.ok(Buffer.byteLength(icon) < 256 * 1024);
  const patch = read('cordis.patch.yml');
  for (const field of ['provider', 'model', 'freeConfirmedProvider', 'freeConfirmedModel']) {
    assert.match(patch, new RegExp(`${field}: ''`));
  }
  assert.match(patch, /maxTokens: 2048/);
  assert.match(patch, /name: '@local\/dsh-prompt-enhancer'/);
});

test('built browser artifact mounts the shared strict contribution without unsafe remote property access', async () => {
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
      getConfig: async () => ({ ok: false, error: { code: 'NOT_USED', message: '' } }),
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
          assert.ok(['conversation.input.right', 'plugins.row.config'].includes(name));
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
    assert.equal(mounted.descriptors.length, 2);
    assert.equal(registrations.length, 2);
    const composer = registrations.find(item => item.options.name === 'conversation.input.right');
    assert.equal(composer.options.id, 'prompt-enhancer');
    assert.equal(composer.options.order, 30);
    assert.equal(composer.options.locale, 'promptEnhancer');
    assert.equal(typeof composer.component, 'function');
    const settings = registrations.find(item => item.options.name === 'plugins.row.config');
    assert.equal(settings.options.key, '@local/dsh-prompt-enhancer#prompt-enhancer');
    assert.equal(settings.options.locale, 'promptEnhancer');
    assert.equal(typeof settings.component, 'function');
    assert.equal(dictionaries.namespace, 'promptEnhancer');
    assert.ok(dictionaries.values.zh.action);
    assert.ok(dictionaries.values.en.action);
    assert.ok(dictionaries.values.zh.settingsSave);
    assert.ok(dictionaries.values.en.settingsSave);
    assert.ok(dictionaries.values.zh.settingsPresetLabel);
    assert.ok(dictionaries.values.en.settingsPresetLabel);
    assert.equal(effects.length, 1);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test('browser artifact replaces drafts without submitting messages or opening its own HTTP transport', () => {
  const source = read('client.js');
  assert.match(source, /actions\.setDraft\(text\)/);
  assert.match(source, /controller\.noteDraft\(draft\)/);
  assert.doesNotMatch(source, /\bsubmit\s*\(/);
  assert.doesNotMatch(source, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /XMLHttpRequest|WebSocket\(/);
  assert.match(source, /ctx\.remote\.\$mount/);
});

test('browser artifact uses an icon-only trigger with tooltip and no legacy text-button styles', () => {
  const source = read('client.js');
  for (const className of ['dsh-pe-entry', 'dsh-pe-trigger', 'dsh-pe-tooltip', 'dsh-pe-icon', 'dsh-pe-spin', 'dsh-pe-sr']) {
    assert.ok(source.includes(`.${className}`) || source.includes(`'${className}'`), `missing ${className}`);
  }
  for (const obsolete of ['dsh-pe-button', 'dsh-pe-status', 'dsh-pe-progress', 'dsh-pe-indeterminate']) {
    assert.equal(source.includes(obsolete), false, `obsolete style ${obsolete} remains`);
  }
  assert.match(source, /aria-label/);
  assert.match(source, /aria-description/);
  assert.match(source, /role: 'tooltip'/);
  assert.match(source, /M12 3c\.8 5\.3/);
});
