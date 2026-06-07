import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  aliasPluginNames,
  ignoreScope,
  reactHookRulesInsideReactScope,
  typescriptRulesExtendEslintRules,
} from './constants.js';

const typescriptRulesExtendEslintRulesSet = new Set(typescriptRulesExtendEslintRules);

/** A single rule as emitted by `oxlint --rules --format=json`. */
interface RawOxlintRule {
  scope: string;
  value: string;
  category: string;
  type_aware: boolean;
  fix: string;
  default: boolean;
  docs_url: string;
}

/** A native oxlint rule, normalized to its ESLint-plugin-style name(s). */
export interface NativeRule {
  /** oxlint internal scope, e.g. `jsx_a11y`, `typescript`, `eslint`. */
  scope: string;
  /** Rule name without prefix, e.g. `no-unused-vars`. */
  name: string;
  /**
   * Fully-qualified names this rule answers to in `.oxlintrc.json`, e.g.
   * `["@typescript-eslint/no-unused-vars", "no-unused-vars"]`. ESLint core rules
   * are bare (no prefix).
   */
  qualifiedNames: string[];
  category: string;
  typeAware: boolean;
}

export interface NativeRuleSet {
  /** oxlint version reported by the binary. */
  version: string;
  rules: NativeRule[];
  /** Lookup from any qualified name to its NativeRule. */
  byQualifiedName: Map<string, NativeRule>;
  /**
   * Scopes present in the oxlint output that have no entry in our alias table
   * and are not ESLint-equivalent already. Surfaced so mapping drift is visible
   * rather than silently dropping rules.
   */
  unknownScopes: string[];
}

/**
 * Resolve the `oxlint` CLI entrypoint from the nearest installed package, so we
 * always query the version the project actually runs. Resolution is anchored at
 * `cwd` first, then falls back to this module's location.
 */
function resolveOxlintCli(cwd: string): string {
  const candidates = [path.join(cwd, 'noop.js'), fileURLToPath(import.meta.url)];
  for (const anchor of candidates) {
    try {
      const require = createRequire(anchor);
      const pkgJsonPath = require.resolve('oxlint/package.json');
      const pkgDir = path.dirname(pkgJsonPath);
      const pkg = require('oxlint/package.json') as { bin?: Record<string, string> | string };
      const binRel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.oxlint;
      if (binRel) {
        return path.resolve(pkgDir, binRel);
      }
    } catch {
      // try next anchor
    }
  }
  throw new Error(
    'Could not resolve the "oxlint" package. Install it as a dependency (e.g. `pnpm add -D oxlint`).'
  );
}

/** Scopes that oxlint reports but that have no ESLint-plugin counterpart. */
function isMappableScope(scope: string): boolean {
  return !ignoreScope.has(scope);
}

/**
 * Map an oxlint (scope, value) pair to the ESLint plugin prefix used in config.
 * Returns the prefix ('' for ESLint core) and whether the scope was recognized.
 */
function resolvePrefix(scope: string, value: string): { prefix: string; known: boolean } {
  // react-hooks lives under the `react` scope in oxlint.
  if (scope === 'react' && reactHookRulesInsideReactScope.includes(value)) {
    return { prefix: 'react-hooks', known: true };
  }
  // eslint-plugin-react-refresh also namespaced under `react` in oxlint.
  if (scope === 'react' && value === 'only-export-components') {
    return { prefix: 'react-refresh', known: true };
  }

  if (scope in aliasPluginNames) {
    return { prefix: aliasPluginNames[scope]!, known: true };
  }

  // Scopes whose oxlint name already equals the ESLint plugin name
  // (react, unicorn, jest, vitest, promise, jsdoc, vue, import). These need no
  // alias entry, so treat them as known.
  const selfNamed = new Set([
    'react',
    'unicorn',
    'jest',
    'vitest',
    'promise',
    'jsdoc',
    'vue',
    'import',
  ]);
  if (selfNamed.has(scope)) {
    return { prefix: scope, known: true };
  }

  // Unknown scope: still produce a best-effort prefix, but flag it.
  return { prefix: scope, known: false };
}

function toQualifiedNames(scope: string, value: string): { names: string[]; known: boolean } {
  const { prefix, known } = resolvePrefix(scope, value);
  const primary = prefix === '' ? value : `${prefix}/${value}`;
  const names = [primary];

  // ESLint core rules re-implemented by @typescript-eslint answer to both names.
  if (scope === 'eslint' && typescriptRulesExtendEslintRulesSet.has(value)) {
    names.push(`@typescript-eslint/${value}`);
  }
  // eslint-plugin-import-x is an alias of import.
  if (scope === 'import') {
    names.push(`import-x/${value}`);
  }

  return { names, known };
}

/**
 * Run `oxlint --rules --format=json` against the locally installed binary and
 * normalize the result into a {@link NativeRuleSet}.
 */
export function loadNativeRules(cwd: string = process.cwd()): NativeRuleSet {
  const cli = resolveOxlintCli(cwd);
  const stdout = execFileSync(process.execPath, [cli, '--rules', '--format=json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const versionRaw = execFileSync(process.execPath, [cli, '--version'], {
    encoding: 'utf8',
  }).trim();
  const version = versionRaw.match(/\d+\.\d+\.\d+(?:[-+][\w.]+)?/)?.[0] ?? versionRaw;

  const raw = JSON.parse(stdout) as RawOxlintRule[];

  const rules: NativeRule[] = [];
  const byQualifiedName = new Map<string, NativeRule>();
  const unknownScopes = new Set<string>();

  for (const r of raw) {
    if (!isMappableScope(r.scope)) {
      continue;
    }
    const { names, known } = toQualifiedNames(r.scope, r.value);
    if (!known) {
      unknownScopes.add(r.scope);
    }
    const rule: NativeRule = {
      scope: r.scope,
      name: r.value,
      qualifiedNames: names,
      category: r.category,
      typeAware: r.type_aware,
    };
    rules.push(rule);
    for (const n of names) {
      byQualifiedName.set(n, rule);
    }
  }

  return { version, rules, byQualifiedName, unknownScopes: [...unknownScopes].sort() };
}
