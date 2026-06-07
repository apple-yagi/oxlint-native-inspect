import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseConfig, splitRuleKey } from './config.js';

function withConfig(contents: string, fn: (p: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oni-'));
  const file = path.join(dir, '.oxlintrc.json');
  fs.writeFileSync(file, contents);
  try {
    fn(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('splitRuleKey: greedy on last slash', () => {
  assert.deepEqual(splitRuleKey('eqeqeq'), { prefix: '', name: 'eqeqeq' });
  assert.deepEqual(splitRuleKey('import/no-cycle'), { prefix: 'import', name: 'no-cycle' });
  assert.deepEqual(splitRuleKey('@next/next/no-img-element'), {
    prefix: '@next/next',
    name: 'no-img-element',
  });
});

test('parseConfig: collects active rules, ignores off, handles severities', () => {
  withConfig(
    JSON.stringify({
      rules: {
        'a/one': 'error',
        'a/two': ['warn', { opt: true }],
        'a/three': 2,
        'a/four': 'off',
        'a/five': 0,
        'a/six': ['off'],
      },
    }),
    (file) => {
      const cfg = parseConfig(file);
      const keys = cfg.enabledRules.map((r) => r.key).sort();
      assert.deepEqual(keys, ['a/one', 'a/three', 'a/two']);
    }
  );
});

test('parseConfig: overrides rules merge; later off disables earlier on', () => {
  withConfig(
    JSON.stringify({
      rules: { 'a/keep': 'error', 'a/drop': 'error' },
      overrides: [{ files: ['*.ts'], rules: { 'a/extra': 'warn', 'a/drop': 'off' } }],
    }),
    (file) => {
      const cfg = parseConfig(file);
      const keys = cfg.enabledRules.map((r) => r.key).sort();
      assert.deepEqual(keys, ['a/extra', 'a/keep']);
    }
  );
});

test('parseConfig: normalizes jsPlugins string and alias entries', () => {
  withConfig(
    JSON.stringify({
      jsPlugins: ['./p.js', { name: 'import-js', specifier: 'eslint-plugin-import' }],
      rules: {},
    }),
    (file) => {
      const cfg = parseConfig(file);
      assert.deepEqual(cfg.jsPlugins, [
        { specifier: './p.js' },
        { specifier: 'eslint-plugin-import', alias: 'import-js' },
      ]);
    }
  );
});

test('parseConfig: tolerates comments and trailing commas', () => {
  withConfig('{\n  // hi\n  "rules": { "a/x": "error", },\n}', (file) => {
    const cfg = parseConfig(file);
    assert.deepEqual(
      cfg.enabledRules.map((r) => r.key),
      ['a/x']
    );
  });
});
