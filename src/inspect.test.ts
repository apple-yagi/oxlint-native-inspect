import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspect } from './inspect.js';
import type { NativeRule, NativeRuleSet } from './native-rules.js';

/** Build a minimal NativeRuleSet from qualified-name -> category pairs. */
function fakeNativeSet(entries: Array<[string, string]>, unknownScopes: string[] = []): NativeRuleSet {
  const byQualifiedName = new Map<string, NativeRule>();
  const rules: NativeRule[] = [];
  for (const [qualified, category] of entries) {
    const slash = qualified.lastIndexOf('/');
    const rule: NativeRule = {
      scope: slash === -1 ? 'eslint' : qualified.slice(0, slash),
      name: slash === -1 ? qualified : qualified.slice(slash + 1),
      qualifiedNames: [qualified],
      category,
      typeAware: false,
    };
    rules.push(rule);
    byQualifiedName.set(qualified, rule);
  }
  return { version: '0.0.0-test', rules, byQualifiedName, unknownScopes };
}

function withConfig(contents: object, fn: (p: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oni-'));
  const file = path.join(dir, '.oxlintrc.json');
  fs.writeFileSync(file, JSON.stringify(contents));
  return fn(file).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

test('inspect: aliased plugin rule maps to native via canonical name', async () => {
  await withConfig(
    {
      jsPlugins: [{ name: 'import-js', specifier: 'eslint-plugin-import' }],
      rules: { 'import-js/no-cycle': 'error', 'import-js/no-unresolved': 'warn' },
    },
    async (file) => {
      const result = await inspect({
        configPath: file,
        nativeRuleSet: fakeNativeSet([['import/no-cycle', 'restriction']]),
      });
      assert.deepEqual(
        result.withNative.map((m) => m.key),
        ['import-js/no-cycle']
      );
      assert.equal(result.withNative[0]!.native!.qualifiedNames[0], 'import/no-cycle');
      assert.deepEqual(
        result.withoutNative.map((m) => m.key),
        ['import-js/no-unresolved']
      );
    }
  );
});

test('inspect: rules not from a declared jsPlugin are ignored', async () => {
  await withConfig(
    {
      jsPlugins: [{ name: 'import-js', specifier: 'eslint-plugin-import' }],
      // `unicorn/*` is enabled but NOT declared as a jsPlugin -> out of scope.
      rules: { 'unicorn/no-null': 'error', 'import-js/no-cycle': 'error' },
    },
    async (file) => {
      const result = await inspect({
        configPath: file,
        nativeRuleSet: fakeNativeSet([
          ['import/no-cycle', 'restriction'],
          ['unicorn/no-null', 'style'],
        ]),
      });
      const all = [...result.withNative, ...result.withoutNative].map((m) => m.key);
      assert.deepEqual(all, ['import-js/no-cycle']);
    }
  );
});

test('inspect: surfaces unknown-scope warning', async () => {
  await withConfig(
    { jsPlugins: [], rules: {} },
    async (file) => {
      const result = await inspect({
        configPath: file,
        nativeRuleSet: fakeNativeSet([], ['mystery']),
      });
      assert.equal(result.warnings.some((w) => w.includes('mystery')), true);
    }
  );
});
