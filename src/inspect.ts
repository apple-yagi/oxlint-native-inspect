import path from 'node:path';
import { parseConfig, type EnabledRule } from './config.js';
import { loadNativeRules, type NativeRule, type NativeRuleSet } from './native-rules.js';
import { resolvePlugins, type ResolvedPlugin } from './resolve-plugins.js';

/** A jsPlugin-enabled rule that has (or lacks) a native oxlint equivalent. */
export interface RuleMatch {
  /** Rule key as written in config. */
  key: string;
  /** The plugin that serves this rule. */
  plugin: ResolvedPlugin;
  /** The matching native rule, if one exists. */
  native: NativeRule | null;
}

export interface InspectResult {
  configPath: string;
  oxlintVersion: string;
  /** jsPlugin rules that have a native oxlint implementation. */
  withNative: RuleMatch[];
  /** jsPlugin rules with no native implementation (custom / unsupported). */
  withoutNative: RuleMatch[];
  /** Resolved jsPlugins from the config. */
  plugins: ResolvedPlugin[];
  /** Warnings: oxlint scopes unknown to our mapping, plugins resolved by heuristic. */
  warnings: string[];
}

export interface InspectOptions {
  configPath: string;
  cwd?: string;
  /** Inject a native rule set (for tests); otherwise loaded from oxlint. */
  nativeRuleSet?: NativeRuleSet;
}

/** Look up a jsPlugin rule's native equivalent by its canonical name. */
function findNative(
  rule: EnabledRule,
  plugin: ResolvedPlugin,
  native: NativeRuleSet
): NativeRule | null {
  const lookup = plugin.canonicalName === '' ? rule.name : `${plugin.canonicalName}/${rule.name}`;
  return native.byQualifiedName.get(lookup) ?? null;
}

export async function inspect(options: InspectOptions): Promise<InspectResult> {
  const cwd = options.cwd ?? process.cwd();
  const config = parseConfig(options.configPath);
  const native = options.nativeRuleSet ?? loadNativeRules(cwd);
  // Relative plugin specifiers in oxlint resolve relative to the config file.
  const configDir = path.dirname(config.configPath);
  const plugins = await resolvePlugins(config.jsPlugins, configDir);

  const byPrefix = new Map<string, ResolvedPlugin>();
  for (const p of plugins) {
    byPrefix.set(p.prefix, p);
  }

  const withNative: RuleMatch[] = [];
  const withoutNative: RuleMatch[] = [];

  for (const rule of config.enabledRules) {
    const plugin = byPrefix.get(rule.prefix);
    // Only consider rules whose prefix belongs to a declared jsPlugin.
    if (!plugin) continue;

    const nativeRule = findNative(rule, plugin, native);
    const match: RuleMatch = { key: rule.key, plugin, native: nativeRule };
    (nativeRule ? withNative : withoutNative).push(match);
  }

  const warnings: string[] = [];
  if (native.unknownScopes.length > 0) {
    warnings.push(
      `oxlint reported scope(s) not in the mapping table: ${native.unknownScopes.join(', ')}. ` +
        `Native equivalents in these scopes may be missed; consider updating constants.ts.`
    );
  }
  for (const p of plugins.filter((p) => p.prefixSource === 'specifier-heuristic')) {
    warnings.push(
      `Could not read meta.name for "${p.specifier}" (not installed or failed to load); ` +
        `guessed prefix "${p.prefix}" from the specifier. Matching may be inaccurate.`
    );
  }

  return {
    configPath: config.configPath,
    oxlintVersion: native.version,
    withNative,
    withoutNative,
    plugins,
    warnings,
  };
}
