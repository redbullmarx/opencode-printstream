# Security Policy

## Supported Versions

Security fixes are maintained for the current `1.x` release line on the `main` branch.

| Version | Supported |
|---|---|
| `1.x` / `main` | Yes |
| Older snapshots | No |

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for suspected security vulnerabilities.

Instead, use GitHub private vulnerability reporting:

- https://github.com/redbullmarx/opencode-printstream/security/advisories/new

Include in your report:

- **Affected surface** (Rune Desktop GUI plugin, OpenTUI plugin, server RPC contract, theme files, or `scripts/install.sh`).
- **Reproduction steps** or a minimal proof of concept.
- **Expected vs. actual impact** (including OpenCode version and OS, if relevant).

## Security Boundaries

This repository enforces the following design invariants (checked automatically by `scripts/verify.mjs`):

- **Rune Desktop GUI plugin (`plugins/printstream-suite/gui/`):** pure ES2021 CommonJS (erasable TypeScript) with no Node builtins, no `eval`/`new Function`, and no arbitrary process, filesystem, or network capabilities.
- **Isolated web embed (`gui/embed-lab.ts`):** renders static HTML/CSS in a sandboxed webview and validates bidirectional `postMessage` actions without `innerHTML` injection.
- **SVG icons (`gui/icons/*.svg`):** static geometric assets using `currentColor`, with no `<script>`, inline event handlers, external URLs, `data:` URIs, or dangerous embedded elements.
- **Server RPC (`plugins/printstream-suite/src/rpc.ts`):** closed object schemas (`additionalProperties: false`) for all inputs, outputs, errors, and events.
- **Installer (`scripts/install.sh`):** pure POSIX `sh` (`set -eu`), validates source files, refuses empty/`/` target paths and self-overwrites, and never modifies files outside the chosen config directory.
