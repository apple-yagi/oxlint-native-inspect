# oxlint-native-inspect

Find which rules you enable through oxlint's [`jsPlugins`](https://oxc.rs/docs/guide/usage/linter/js-plugins) are **also implemented natively** in oxlint — so you can drop the slower JS-plugin rule and switch to the native (Rust) one.

## Why

oxlint runs native rules in Rust and JS-plugin rules through the (alpha) JS plugin bridge. When a plugin rule has a native equivalent, the native one is generally faster and preferred. But oxlint ships **no built-in report** that tells you which of your enabled plugin rules overlap with native ones. This tool produces that report.

## How it works

The native rule set is read **from your locally installed `oxlint` binary** via `oxlint --rules --format=json`, so it always matches the exact oxlint version your project runs — no bundled, drift-prone rule table.

The only maintained data is a small mapping (`src/constants.ts`) that bridges oxlint's internal scope names to ESLint plugin names (e.g. `jsx_a11y` → `jsx-a11y`, `typescript` → `@typescript-eslint`, `react`'s hook rules → `react-hooks`). These are ported from [`eslint-plugin-oxlint`](https://github.com/oxc-project/eslint-plugin-oxlint) and change only when oxlint natively adopts a new plugin. When oxlint reports a scope this table doesn't know, the tool **warns** rather than silently miscategorizing it.

For each enabled rule whose prefix belongs to a declared `jsPlugins` entry, it resolves the plugin's canonical ESLint name (honoring `{ name, specifier }` aliases and reading the plugin's `meta.name` when available) and checks whether oxlint has a native rule of the same identity.

## Usage

```bash
# auto-detects .oxlintrc.json in the current directory
pnpm exec oxlint-native-inspect

# or point at a config explicitly
pnpm exec oxlint-native-inspect path/to/.oxlintrc.json

# machine-readable output
pnpm exec oxlint-native-inspect --json
```

Example output:

```
✓ 1 jsPlugins rule(s) have a native oxlint implementation:
    import-js/no-cycle → import/no-cycle  (restriction)

  → Consider enabling oxlint's native plugin for these and dropping the JS plugin rule.

· 2 jsPlugins rule(s) have no native equivalent (kept in JS):
    import-js/no-unresolved
    my-custom/no-foo
```

## Development

```bash
pnpm install
pnpm inspect examples/.oxlintrc.json   # run from source via tsx
pnpm test                              # node:test suite
pnpm build                             # emit dist/
```

## Limitations

- Plugin name resolution loads bare-string plugins to read `meta.name`. If a plugin isn't installed or fails to load, the name is guessed from the import specifier and a warning is emitted.
- The scope→plugin mapping table tracks oxlint internals and may lag when oxlint adds a brand-new native plugin; unknown scopes are surfaced as warnings.
