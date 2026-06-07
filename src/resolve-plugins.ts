import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { JsPluginEntry } from './config.js';

/** A jsPlugin entry resolved to the rule-key prefix it contributes. */
export interface ResolvedPlugin {
  specifier: string;
  /** The prefix that rule keys for this plugin use in config. */
  prefix: string;
  /** How the prefix was determined. */
  prefixSource: 'alias' | 'meta.name' | 'specifier-heuristic';
  /**
   * The plugin's canonical ESLint name, used to look up native equivalents.
   * Differs from `prefix` only for aliased entries (e.g. prefix `import-js`,
   * canonicalName `import`).
   */
  canonicalName: string;
}

/**
 * Derive an ESLint-style plugin name from an import specifier, mirroring
 * ESLint's own normalization. Used as a fallback when the plugin's `meta.name`
 * cannot be read by loading it.
 *
 *   eslint-plugin-foo        -> foo
 *   @scope/eslint-plugin     -> @scope
 *   @scope/eslint-plugin-foo -> @scope/foo
 *   ./local-plugin.js        -> local-plugin
 */
export function deriveNameFromSpecifier(specifier: string): string {
  // Local/relative/absolute path: use the file basename without extension.
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    const base = path.basename(specifier);
    return base.replace(/\.[mc]?[jt]sx?$/, '');
  }

  if (specifier.startsWith('@')) {
    const [scope, rest] = splitScoped(specifier);
    if (rest === 'eslint-plugin') return scope; // @scope/eslint-plugin
    const stripped = rest.replace(/^eslint-plugin-/, '');
    return `${scope}/${stripped}`;
  }

  return specifier.replace(/^eslint-plugin-/, '');
}

function splitScoped(specifier: string): [string, string] {
  const slash = specifier.indexOf('/');
  if (slash === -1) return [specifier, ''];
  return [specifier.slice(0, slash), specifier.slice(slash + 1)];
}

/**
 * Try to read a plugin's declared `meta.name` by importing it relative to the
 * config directory. Returns `undefined` on any failure (not installed, throws
 * on load, no meta.name). Best-effort: callers fall back to the heuristic.
 */
async function readMetaName(specifier: string, cwd: string): Promise<string | undefined> {
  try {
    const require = createRequire(path.join(cwd, 'noop.js'));
    let resolved: string;
    if (specifier.startsWith('.') || specifier.startsWith('/')) {
      resolved = path.resolve(cwd, specifier);
    } else {
      resolved = require.resolve(specifier);
    }
    const mod = (await import(pathToFileURL(resolved).href)) as {
      default?: { meta?: { name?: unknown } };
      meta?: { name?: unknown };
    };
    const name = mod.default?.meta?.name ?? mod.meta?.name;
    return typeof name === 'string' && name.length > 0 ? name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolve every jsPlugin entry to the rule-key prefix it contributes.
 * - Aliased entries (`{ name, specifier }`) use the alias verbatim.
 * - Bare-string entries try `meta.name`, then fall back to a specifier
 *   heuristic.
 */
export async function resolvePlugins(
  plugins: JsPluginEntry[],
  cwd: string
): Promise<ResolvedPlugin[]> {
  return Promise.all(
    plugins.map(async (entry): Promise<ResolvedPlugin> => {
      const metaName = await readMetaName(entry.specifier, cwd);
      const canonicalName = metaName ?? deriveNameFromSpecifier(entry.specifier);

      if (entry.alias) {
        return {
          specifier: entry.specifier,
          prefix: entry.alias,
          prefixSource: 'alias',
          canonicalName,
        };
      }
      if (metaName) {
        return {
          specifier: entry.specifier,
          prefix: metaName,
          prefixSource: 'meta.name',
          canonicalName,
        };
      }
      return {
        specifier: entry.specifier,
        prefix: canonicalName,
        prefixSource: 'specifier-heuristic',
        canonicalName,
      };
    })
  );
}
