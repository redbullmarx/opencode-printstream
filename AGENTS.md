# AGENTS.md

Instructions for coding agents working in `opencode-printstream`.

## Overview

`opencode-printstream` is a Printstream-inspired tactical monochrome + pearlescent UI extensibility suite for **OpenCode V2** across four separate surfaces:

1. **Rune Desktop theme** (`.opencode/themes/printstream.json`) — JSON theme loaded by OpenCode Desktop (`id: "printstream"`, `palette` + `overrides` + `v2Overrides`).
2. **TUI V2 theme & CLI config** (`.opencode/themes/printstream-tui.json`, `configs/cli.printstream.json`) — OpenTUI theme document (`base` + `light` + `dark` hue scales) and optional CLI configuration.
3. **Rune Desktop GUI plugin** (`plugins/printstream-suite/gui/`, contract `1.23`) — Psychoscript window/app halves, WGSL shaders, pure-JS WAV synth, vector canvas, isolated CSS embed, and sanitized SVGs.
4. **Server / RPC / OpenTUI plugin** (`plugins/printstream-suite/src/`) — Bun/TypeScript server plugin, closed-schema `PrintstreamRpc` contract, and Solid/OpenTUI terminal plugin.

## File Map

- `opencode.jsonc` — project OpenCode config registering `./plugins/printstream-suite`.
- `.opencode/themes/printstream.json` — Desktop Rune theme (`WHITE_1` light, `BLACK_0` dark).
- `.opencode/themes/printstream-tui.json` — TUI V2 theme (`hue` scales `100..900`, `$` refs, `@dialog` + `@dialog.@footer`).
- `.opencode/agents/printstream-director.md` — design-director agent prompt.
- `.opencode/commands/{pearl-mode,printstream-audit}.md` — slash commands for design audits and pearl-mode specs.
- `configs/cli.printstream.json` — optional TUI CLI config preset.
- `plugins/printstream-suite/package.json` — unified plugin package exports (`.`, `./server`, `./tui`, `./gui-experimental`, `./rpc`).
- `plugins/printstream-suite/src/rpc.ts` — shared `PrintstreamRpc` contract, presets, polarities, TUI slot list, and hard-limits list.
- `plugins/printstream-suite/src/index.ts` — server plugin registering `PrintstreamRpc` and `AUDIT` counts.
- `plugins/printstream-suite/src/tui.tsx` — OpenTUI Solid plugin (5 slots, Lab panel, proof-sheet route, Control Deck dialog, ` ```printstream ` code-block renderer).
- `plugins/printstream-suite/gui/plugin.toml` — Rune plugin manifest (contract `1.23`, `additionalProperties: false`).
- `plugins/printstream-suite/gui/app.ts` — app-half entry (menubar items, `printstream-ui.meta` contract, `inspect` MCP tool).
- `plugins/printstream-suite/gui/init.ts` — window-half entry (theme, 7 slots, Lab panel, HUD window, code block, mention provider, dialog, popover, settings page, menus, commands, `control` MCP tool).
- `plugins/printstream-suite/gui/{theme-data,canvas-art,audio-synth,embed-lab,limits-data}.ts` — pure CommonJS modules safe to execute in isolated `vm` contexts.
- `plugins/printstream-suite/gui/shaders/{pearlescent,holo_plate}.wgsl` — Rune WGSL fragment shaders.
- `plugins/printstream-suite/gui/icons/*.svg` — sanitized geometric SVG icons (`currentColor`, `viewBox`).
- `plugins/printstream-suite/gui/locales/en.json` — UI copy strings.
- `scripts/verify.mjs` — zero-dependency verification and smoke-test suite (`Node.js >= 22.13`, or `Node.js >= 20` with `Bun`).
- `scripts/install.sh` — POSIX installer for themes and the Rune GUI plugin.
- `.github/workflows/ci.yml` — GitHub Actions CI running `node scripts/verify.mjs`, `sh -n scripts/install.sh`, and `npm run typecheck`.

## Palette Contract & Contrast Gate

- **WHITE_1 (light):** matte pearl `#F4F4F1`, gloss ink `#101012` (or `#0B0B0D` in `theme-data.ts`).
- **BLACK_0 / PRINTSTREAM_VOID (dark):** void carbon `#0B0B0D`, chalk `#F4F4F1`.
- **PEARLESCENT_6 (dark / film stops):** `#5FE3F0 → #B39CFF → #EE82E6 → #FF8FCB → #FFD98A → #7DF0C8`.
- **WCAG AA contrast gate:** body text, semantic text tokens, syntax colors, status fg/bg pairs, and diff fg/bg pairs must achieve `>= 4.5:1`.

## Schema Separation Rules (Do Not Mix)

- **`.opencode/themes/printstream.json`:** `overrides` keys have **no** `--` prefix; `v2Overrides` keys **must** carry the `v2-` prefix. Never place `seeds` beside `palette`. All values are `#RRGGBB` or `#RRGGBBAA`.
- **`plugins/printstream-suite/gui/theme-data.ts`:** `ctx.AddTheme` expects `v2Overrides` keys **without** the `v2-` prefix. Do not add `v2-` prefixes here or strip them from `printstream.json`.
- **`.opencode/themes/printstream-tui.json`:** must keep 8 base hues (`gray`, `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple`) × 9 steps (`100..900`) plus `accent`, `interactive`, `neutral` aliases. Light scales run dark (`100`) to light (`900`); dark scales run light (`100`) to dark (`900`). Every `$` reference must resolve without cycles.

## Rune Desktop GUI Rules (`plugins/printstream-suite/gui/`)

- **CommonJS ES2021 + erasable TypeScript only:** no ESM `import`/`export`, no non-erasable TypeScript (`enum`, runtime `namespace`, `import =`, `export =`, constructor parameter properties), no Node builtins, no `Object.hasOwn`, `.at()`, or `structuredClone`. Do **not** add a `package.json`, `.mjs`, `.md`, or hidden files inside `gui/`.
- **Kept-file allowlist & limits:** only `plugin.toml`, `*.js|jsx|ts|tsx` (no `.d.ts`), `*.json`, `*.html`, `*.css`, `*.wgsl`, and `icons/**/*.svg`. Limits: ≤ 512 files, ≤ 2 MiB/file, ≤ 16 MiB total.
- **`plugin.toml`:** validated strictly with `additionalProperties: false` against contract `1.23`. Keep `[[stores]]` and `[[settings_search]]` synchronized with `init.ts` / `app.ts`.
- **Synchronous rendering:** all render/label/show/query callbacks must be synchronous. Hoist reactive reads above `view.Memo` and fold them into the memo version key.
- **Disposal:** track every `Contribution` returned by `Add*`, `Contracts.Provide`, `SetWindowShader`, and `SetWindowFilter`, and withdraw/release them (plus shaders, uniform blocks, RGBA surfaces, embeds, and signal connections) in `ctx.Disposing`.
- **WGSL safety:** do not redeclare Rune's prelude (`RuneShaderIn`, `u_rune`, `t_src`, etc.). Stay under 64 KiB. Always `clamp(0.5 + 0.5 * sin(...), 0.0, 1.0)` before `pow(...)` to avoid Metal/MSL NaNs, and guard `atan2(0, 0)`.

## Server & OpenTUI Rules (`plugins/printstream-suite/src/`)

- Keep `PRINTSTREAM_PRESETS` in `src/rpc.ts` identical to `PRESET_ORDER` in `gui/init.ts`, and keep `AUDIT.guiSlots` in `src/index.ts` equal to the number of `ctx.AddSlot(...)` calls in `gui/init.ts`.
- All `PrintstreamRpc` object schemas stay closed (`additionalProperties: false`), and event payloads must be objects.
- Guard event broadcasts against teardown races (`!disposed`).
- OpenTUI native renderables and `SyntaxStyle` must be owned by `context.renderer.nativeScene` and destroyed after `context.renderer.idle()` resolves.

## Verification & Public-Repo Hygiene

Run before finishing any change (`Node.js >= 22.13`, or `Node.js >= 20` with `Bun`):

```sh
node scripts/verify.mjs && sh -n scripts/install.sh
npm install --no-audit --no-fund --no-package-lock && npm run typecheck
```

Never commit:
- `.DS_Store`, secrets, tokens, or `.env*` files.
- Hardcoded absolute user home-directory paths.
- Temporary research notes or audit dumps in the repo root.
