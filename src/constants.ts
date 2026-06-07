/**
 * Mapping tables that bridge oxlint's internal `scope` names (as printed by
 * `oxlint --rules`) to the ESLint plugin names used in `.oxlintrc.json` rule
 * keys.
 *
 * These are ported from `eslint-plugin-oxlint`'s `src/constants.ts`. We keep our
 * own copy (rather than depending on that package) so the *rule set* always
 * comes from the user's locally installed oxlint binary while only these small,
 * rarely-changing tables are maintained here.
 *
 * Maintenance note: these tables track oxlint internals. They change roughly a
 * few times a year, only when oxlint natively adopts a new plugin. Unknown
 * scopes are surfaced as warnings at runtime (see native-rules.ts) so drift is
 * visible rather than silent.
 *
 * Reference: https://github.com/oxc-project/eslint-plugin-oxlint/blob/main/src/constants.ts
 */

/**
 * oxlint `scope` -> ESLint plugin prefix.
 * Only scopes whose oxlint name differs from the ESLint plugin name need an
 * entry. `eslint` is special: ESLint core rules have no plugin prefix.
 */
export const aliasPluginNames: Record<string, string> = {
  eslint: '',
  typescript: '@typescript-eslint',
  nextjs: '@next/next',
  node: 'n',
  react_perf: 'react-perf',
  jsx_a11y: 'jsx-a11y',
  'import-x': 'import',
};

/**
 * Rules that oxlint files under the `react` scope but actually originate from
 * `eslint-plugin-react-hooks`.
 */
export const reactHookRulesInsideReactScope = ['rules-of-hooks', 'exhaustive-deps'];

/**
 * ESLint core rules that `@typescript-eslint` re-implements. oxlint ships them
 * under the `eslint` scope but they also answer to the `@typescript-eslint/`
 * prefix, so a config key using either prefix maps to the same native rule.
 */
export const typescriptRulesExtendEslintRules = [
  'class-methods-use-this',
  'default-param-last',
  'init-declarations',
  'max-params',
  'no-array-constructor',
  'no-dupe-class-members',
  'no-empty-function',
  'no-invalid-this',
  'no-loop-func',
  'no-loss-of-precision',
  'no-magic-numbers',
  'no-redeclare',
  'no-restricted-imports',
  'no-shadow',
  'no-unused-expressions',
  'no-unused-vars',
  'no-use-before-define',
  'no-useless-constructor',
];

/**
 * oxlint scopes that have no direct ESLint plugin equivalent. Rules in these
 * scopes are oxlint-only and cannot be served by a JS plugin, so they are
 * irrelevant to the native/jsPlugins cross-check.
 */
export const ignoreScope = new Set(['oxc', 'deepscan', 'security']);
