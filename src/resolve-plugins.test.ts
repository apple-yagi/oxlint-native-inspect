import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveNameFromSpecifier } from './resolve-plugins.js';

test('deriveNameFromSpecifier: plain plugin', () => {
  assert.equal(deriveNameFromSpecifier('eslint-plugin-import'), 'import');
  assert.equal(deriveNameFromSpecifier('eslint-plugin-jsx-a11y'), 'jsx-a11y');
});

test('deriveNameFromSpecifier: scoped plugin shorthand', () => {
  assert.equal(deriveNameFromSpecifier('@typescript-eslint/eslint-plugin'), '@typescript-eslint');
});

test('deriveNameFromSpecifier: scoped plugin with name', () => {
  assert.equal(deriveNameFromSpecifier('@next/eslint-plugin-next'), '@next/next');
});

test('deriveNameFromSpecifier: non-eslint-plugin package keeps name', () => {
  assert.equal(deriveNameFromSpecifier('my-linter'), 'my-linter');
});

test('deriveNameFromSpecifier: local path uses basename without extension', () => {
  assert.equal(deriveNameFromSpecifier('./plugins/custom-plugin.js'), 'custom-plugin');
  assert.equal(deriveNameFromSpecifier('../foo/bar.mjs'), 'bar');
  assert.equal(deriveNameFromSpecifier('/abs/plugin.ts'), 'plugin');
});
