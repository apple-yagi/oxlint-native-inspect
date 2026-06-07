import fs from 'node:fs';
import path from 'node:path';
import { parse as parseJsonc, type ParseError } from 'jsonc-parser';

/** Raw shape of the parts of `.oxlintrc.json` we care about. */
interface RawOxlintConfig {
  jsPlugins?: Array<string | { name?: string; specifier?: string }> | null;
  rules?: Record<string, unknown>;
  overrides?: Array<{ rules?: Record<string, unknown> }>;
}

/** A JS plugin declared under `jsPlugins`. */
export interface JsPluginEntry {
  /** The import specifier, e.g. `eslint-plugin-foo` or `./plugin.js`. */
  specifier: string;
  /**
   * Explicit alias from `{ name, specifier }`, used as the rule-key prefix when
   * present. `undefined` for bare-string entries (prefix comes from the
   * plugin's own `meta.name`, resolved later).
   */
  alias?: string;
}

/** An enabled (non-"off") rule entry from the config. */
export interface EnabledRule {
  /** The rule key as written in config, e.g. `import/no-cycle` or `eqeqeq`. */
  key: string;
  /** Plugin prefix portion, or `''` for unprefixed ESLint core rules. */
  prefix: string;
  /** Rule name without prefix. */
  name: string;
  /** Where it was declared: top-level `rules` or an override block. */
  source: 'rules' | 'overrides';
}

export interface ParsedConfig {
  configPath: string;
  jsPlugins: JsPluginEntry[];
  enabledRules: EnabledRule[];
}

const ACTIVE_SEVERITIES = new Set(['error', 'warn', 1, 2]);

/** A rule is enabled when its value (or value[0]) is error/warn/1/2. */
function isActive(value: unknown): boolean {
  if (Array.isArray(value)) {
    return ACTIVE_SEVERITIES.has(value[0] as string | number);
  }
  return ACTIVE_SEVERITIES.has(value as string | number);
}

/** Split a rule key into [prefix, name]. Greedy so `@next/next/x` works. */
export function splitRuleKey(key: string): { prefix: string; name: string } {
  const idx = key.lastIndexOf('/');
  if (idx === -1) {
    return { prefix: '', name: key };
  }
  return { prefix: key.slice(0, idx), name: key.slice(idx + 1) };
}

function collectRules(
  rules: Record<string, unknown> | undefined,
  source: EnabledRule['source'],
  out: Map<string, EnabledRule>
): void {
  if (!rules) return;
  for (const [key, value] of Object.entries(rules)) {
    if (!isActive(value)) {
      // An explicit "off" in a later block disables an earlier enable.
      out.delete(key);
      continue;
    }
    const { prefix, name } = splitRuleKey(key);
    out.set(key, { key, prefix, name, source });
  }
}

function normalizeJsPlugins(raw: RawOxlintConfig['jsPlugins']): JsPluginEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: JsPluginEntry[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      entries.push({ specifier: entry });
    } else if (entry && typeof entry === 'object' && typeof entry.specifier === 'string') {
      entries.push({ specifier: entry.specifier, alias: entry.name });
    }
  }
  return entries;
}

/** Parse a `.oxlintrc.json` file (JSON with comments allowed). */
export function parseConfig(configPath: string): ParsedConfig {
  const abs = path.resolve(configPath);
  const text = fs.readFileSync(abs, 'utf8');
  const errors: ParseError[] = [];
  const raw = parseJsonc(text, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  }) as RawOxlintConfig | undefined;

  if (errors.length > 0) {
    throw new Error(`Failed to parse ${abs}: invalid JSON at offset ${errors[0]!.offset}`);
  }
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Config ${abs} is empty or not an object`);
  }

  const enabled = new Map<string, EnabledRule>();
  collectRules(raw.rules, 'rules', enabled);
  for (const override of raw.overrides ?? []) {
    collectRules(override?.rules, 'overrides', enabled);
  }

  return {
    configPath: abs,
    jsPlugins: normalizeJsPlugins(raw.jsPlugins),
    enabledRules: [...enabled.values()],
  };
}
