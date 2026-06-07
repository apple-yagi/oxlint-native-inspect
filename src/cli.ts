#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { inspect, type InspectResult } from './inspect.js';

const DEFAULT_CONFIG_NAMES = ['.oxlintrc.json', 'oxlintrc.json'];

interface CliOptions {
  configPath: string;
  json: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let configPath: string | undefined;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--json') {
      json = true;
    } else if (arg === '-c' || arg === '--config') {
      configPath = argv[++i];
    } else if (arg === '-h' || arg === '--help') {
      printHelp();
      process.exit(0);
    } else if (!arg.startsWith('-')) {
      configPath = arg;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { configPath: configPath ?? findDefaultConfig(), json };
}

function findDefaultConfig(): string {
  for (const name of DEFAULT_CONFIG_NAMES) {
    const candidate = path.resolve(process.cwd(), name);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `No config found (looked for ${DEFAULT_CONFIG_NAMES.join(', ')}). Pass a path explicitly.`
  );
}

function printHelp(): void {
  process.stdout.write(
    `oxlint-native-inspect — find jsPlugins rules that oxlint implements natively

Usage:
  oxlint-native-inspect [config] [options]

Arguments:
  config              Path to .oxlintrc.json (default: auto-detected in cwd)

Options:
  -c, --config <path> Path to the config file
  --json              Output machine-readable JSON
  -h, --help          Show this help
`
  );
}

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: string, s: string) => (useColor ? `${code}${s}${C.reset}` : s);

function printHuman(result: InspectResult): void {
  const { withNative, withoutNative, plugins } = result;
  const out = process.stdout;

  out.write(
    `${c(C.bold, 'oxlint-native-inspect')} ${c(C.dim, `(oxlint ${result.oxlintVersion})`)}\n`
  );
  out.write(c(C.dim, `config: ${result.configPath}\n`));
  out.write(
    c(C.dim, `jsPlugins: ${plugins.length === 0 ? '(none)' : plugins.map((p) => p.prefix).join(', ')}\n`)
  );
  out.write('\n');

  if (withNative.length === 0 && withoutNative.length === 0) {
    out.write('No jsPlugins rules are enabled in this config.\n');
  }

  if (withNative.length > 0) {
    out.write(
      c(C.green, `✓ ${withNative.length} jsPlugins rule(s) have a native oxlint implementation:\n`)
    );
    for (const m of withNative.sort((a, b) => a.key.localeCompare(b.key))) {
      const nativeName = m.native!.qualifiedNames[0]!;
      const ta = m.native!.typeAware ? c(C.yellow, ' [type-aware]') : '';
      const arrow = m.key === nativeName ? '' : c(C.dim, ` → ${nativeName}`);
      out.write(`    ${c(C.cyan, m.key)}${arrow}  ${c(C.dim, `(${m.native!.category})`)}${ta}\n`);
    }
    out.write('\n');
    out.write(
      c(C.dim, '  → Consider enabling oxlint\'s native plugin for these and dropping the JS plugin rule.\n')
    );
    out.write('\n');
  }

  if (withoutNative.length > 0) {
    out.write(
      c(C.dim, `· ${withoutNative.length} jsPlugins rule(s) have no native equivalent (kept in JS):\n`)
    );
    for (const m of withoutNative.sort((a, b) => a.key.localeCompare(b.key))) {
      out.write(c(C.dim, `    ${m.key}\n`));
    }
    out.write('\n');
  }

  for (const w of result.warnings) {
    out.write(c(C.yellow, `⚠ ${w}\n`));
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const result = await inspect({ configPath: options.configPath });

  if (options.json) {
    const serializable = {
      configPath: result.configPath,
      oxlintVersion: result.oxlintVersion,
      plugins: result.plugins,
      withNative: result.withNative.map((m) => ({
        key: m.key,
        prefix: m.plugin.prefix,
        native: m.native!.qualifiedNames[0],
        category: m.native!.category,
        typeAware: m.native!.typeAware,
      })),
      withoutNative: result.withoutNative.map((m) => ({ key: m.key, prefix: m.plugin.prefix })),
      warnings: result.warnings,
    };
    process.stdout.write(JSON.stringify(serializable, null, 2) + '\n');
  } else {
    printHuman(result);
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
