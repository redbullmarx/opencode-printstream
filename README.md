# Printstream // OpenCode UI Suite

> *A Swiss printer's proof crossed with a tactical HUD, finished in pearlescent clearcoat.*

Full-stack UI extensibility suite for **OpenCode V2** (native **Rune Desktop**, **Terminal TUI**, and **Server/RPC**), inspired by a matte-pearl monochrome aesthetic (`WHITE_1` `#F4F4F1` + ink `#101012`, `BLACK_0 / PRINTSTREAM_VOID` `#0B0B0D` + chalk `#F4F4F1`) paired with the six-stop `PEARLESCENT_6` clearcoat palette (`#5FE3F0 → #B39CFF → #EE82E6 → #FF8FCB → #FFD98A → #7DF0C8`).

## Compatibility

- **OpenCode V2** (Desktop Rune **contract 1.23**, TUI V2, Server RPC)
- **Platforms:** macOS, Windows, Linux, and Web (`wasm32` gracefully degrades WGSL shaders to zero-layer `ColorMatrix` filters)
- **Verification runtime:** Node.js `>= 22.13` (or Node.js `>= 20` with `Bun` on `PATH` for TypeScript stripping), plus `npm run typecheck` for full `tsc --noEmit` checking

## What's Included

- **Native Desktop Theme (`.opencode/themes/printstream.json`)** — Full `desktop-theme.json` schema (`palette` + 252 legacy overrides + 63 `v2-*` overrides) for `WHITE_1` (light) and `BLACK_0` (dark).
- **TUI V2 Theme (`.opencode/themes/printstream-tui.json`) & CLI Config (`configs/cli.printstream.json`)** — Full 9-step monotonic hue scales, `@dialog` + `@dialog.@footer`, diff/syntax/markdown tokens, and optional CLI settings.
- **Rune Desktop GUI Plugin (`plugins/printstream-suite/gui/`, contract `1.23`)**:
  - **WGSL Shaders (`shaders/pearlescent.wgsl`, `shaders/holo_plate.wgsl`)** — Fragment shaders with Sobel edge glint, 64-float live uniform blocks, NaN-safe math, and zero glyph distortion.
  - **8 Sanitized Geometric SVG Icons (`icons/*.svg`)** — `barcode`, `boxed-heart`, `crosshair`, `dot-matrix`, `prism`, `slashes`, `xx-eyes`, and SMIL-animated `xx-scan`.
  - **5-Tab Printstream Lab Panel (`PRNTSTRM // LAB`)** — GPU shader/filter controls, interactive 2D vector `ui.canvas` + live RGBA `ui.surface` (respects reduced motion), `Theme.Resolve` token inspector + pure-JS mechanical WAV `Audio` synth, isolated `ui.embed` CSS escape hatch (`@keyframes` + 45° `clip-path` + bidirectional `postMessage`), and sortable extensibility limits table + coverage chart + live RPC ping.
  - **Independent Chrome & Surfaces** — Separately toggleable top bar (`window.top`), bottom bar (`window.bottom`), sidebar footer barcode (`sidebar.footer` + Quick Deck trigger), and extra chrome (`sidebar.header`, `composer.before`, `session.message.footer`); frameless floating HUD window (`AddWindow`); ` ```printstream ` spec-card code-block renderer + copy action; `@ps` mention provider; `HANDLE_WITH_CARE;` modal; native View menubar items; and MCP tools (`printstream-ui_inspect`, `printstream-ui_control`).
- **Unified Server + Typed RPC + OpenTUI Solid Plugin (`plugins/printstream-suite/src/{rpc.ts,index.ts,tui.tsx}`)** — Closed-schema `PrintstreamRpc` contract bridging Server, Rune Desktop, and Terminal TUI (5 slots, Lab panel, proof-sheet dashboard route, Control Deck dialog, and ` ```printstream ` markdown code-block renderer).
- **Custom Agent & Slash Commands (`.opencode/agents/`, `.opencode/commands/`)** — `printstream-director` agent (`#5FE3F0`), `/printstream-audit`, and `/pearl-mode`.

## Quick Install (macOS / Linux)

Use the installer script (supports `--dry-run`, `--with-cli-config`, `--force`, and `--config-dir <path>`):

```sh
# Preview what will be installed
./scripts/install.sh --dry-run

# Install Desktop + TUI themes and the Rune Desktop GUI plugin
./scripts/install.sh

# Optionally also install configs/cli.printstream.json (refuses to overwrite without --force)
./scripts/install.sh --with-cli-config
```

Or install manually:

```sh
mkdir -p ~/.config/opencode/themes ~/.config/opencode/plugins/printstream-ui
cp .opencode/themes/printstream.json ~/.config/opencode/themes/
cp .opencode/themes/printstream-tui.json ~/.config/opencode/themes/
rsync -a --delete plugins/printstream-suite/gui/ ~/.config/opencode/plugins/printstream-ui/
```

To enable the unified server + TUI plugin in a project, reference `./plugins/printstream-suite` in `opencode.jsonc` (already configured in this repo).

After installing, in **OpenCode (Rune)**:
1. Open **Settings › Appearance** and select **Printstream** (`WHITE_1` Light or `BLACK_0` Dark).
2. Open **Settings › Extensions › Plugins** and enable **Printstream UI // 01** (approve its requested capabilities: `shaders`, `windows`, `embeds`, `server-rpc`).
3. Run `/printstream` (or click the `XX` icon in the sidebar footer) to open the 5-tab Printstream Lab.

## Controls, Commands & Tools

| Trigger | Keybind (Desktop) | Action |
|---|---|---|
| `/printstream [tab]` | `mod+alt+p` | Open the Lab panel (`gpu`, `vector`, `tokens`, `embed`, `limits`) |
| `/pearl` | `mod+alt+s` | Cycle `OFF → PEARL_SUBTLE → PEARL_CLEARCOAT → PRISM_EDGE → PROOF_MONO` |
| `/hud` | `mod+alt+h` | Toggle the frameless 340×184 tactical HUD window |
| `/white1` / `/black0` | — | Switch polarity to `WHITE_1` light or `BLACK_0` dark |
| `/printstream-spec` | — | Open the `HANDLE_WITH_CARE;` spec & controls dialog |
| `@ps` | — | Insert Printstream system/motif mentions |
| ```` ```printstream ```` | — | Render `KEY: VALUE` blocks as a structured spec card |
| `printstream-ui_inspect` | — | MCP tool (app half) reporting theme, polarity, preset, and session count |
| `printstream-ui_control` | — | MCP tool (window half) controlling polarity, preset, target, filter, Lab, HUD, overlay marks, and audio cues |

## Verification

Run the zero-dependency verification suite (`Node.js >= 22.13`, or `Node.js >= 20` with `Bun` — checks themes, WCAG AA contrast, Rune bundle limits, `plugin.toml` contract, ES2021 + erasable TypeScript safety, pure-module unit tests, mock Rune host smoke tests, SVG/WGSL/locale audits, TypeScript transpilation via Bun when available, preset/slot parity, secret/path leak hygiene, and an isolated installer smoke test):

```sh
node scripts/verify.mjs
sh -n scripts/install.sh
```

Run full TypeScript type-checking across `scripts/verify.mjs`, `plugins/printstream-suite/src/`, and `plugins/printstream-suite/gui/`:

```sh
npm install --no-audit --no-fund --no-package-lock
npm run typecheck
```

## Repository Layout

```text
.
├── .github/workflows/ci.yml
├── .opencode/
│   ├── agents/printstream-director.md
│   ├── commands/{pearl-mode,printstream-audit}.md
│   └── themes/{printstream,printstream-tui}.json
├── configs/cli.printstream.json
├── plugins/printstream-suite/
│   ├── package.json
│   ├── gui/          # Rune Desktop plugin (contract 1.23)
│   └── src/          # Server RPC + OpenTUI Solid plugin
├── scripts/
│   ├── install.sh
│   └── verify.mjs
├── AGENTS.md
├── LICENSE
├── opencode.jsonc
├── README.md
└── SECURITY.md
```

## Notes

All shaders, vector art, SVG icons, and synthesized PCM16 WAV cues in this repository are original assets authored for OpenCode. "Printstream" is used purely as an aesthetic homage to tactical monochrome + pearlescent finish design; this project is not affiliated with Valve or Counter-Strike.

## License

[MIT](LICENSE)
