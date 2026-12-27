---
description: Audit themes, UI, or a screen against the Printstream design system
agent: printstream-director
---

Run a Printstream design audit. Target: $ARGUMENTS

If no target is given, audit the Printstream theme deliverables and the current worktree diff:
- `.opencode/themes/printstream.json`
- `.opencode/themes/printstream-tui.json`
- `configs/cli.printstream.json`
- every changed file in `git diff` (if this is a git repository)

Work read-only. Do not edit files unless the target text explicitly says "fix" or "apply". If it does, apply only the minimal on-system fixes after reporting the drift.

Audit procedure:

1. **Inventory.** List every file, token group, or screen in scope. Note anything that cannot be inspected.
2. **Palette fidelity.** Check the actual hex values against the Printstream contract (WHITE_1 light, BLACK_0 / PRINTSTREAM_VOID dark, PEARLESCENT_6 holo inks). Flag any off-system hex, any "almost" value, and any hardcoded color that should be a semantic token. Verify text tiers: primary in base, secondary in muted, muted in faint, faint in disabled; icons one step softer.
3. **Schema and structure.**
   - Desktop: `id: "printstream"`, `name: "Printstream"`, both `light` and `dark`, each with `palette`, `overrides`, and `v2Overrides`. No `seeds` beside `palette`. All colors `#RRGGBB` or `#RRGGBBAA`. Required legacy and `v2-*` keys present.
   - TUI V2: `$schema: "https://opencode.ai/theme.json"`, complete `base` (categorical, text, background, border, scrollbar, 12 diff leaves, find, 9 syntax keys, 14 markdown keys, `@dialog` + `@dialog.@footer`), and `light` + `dark` with full 9-step scales for `gray`, `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple` plus `accent`, `interactive`, `neutral` aliases. Light hues run dark at `100` to light at `900`; dark hues run light at `100` to dark at `900`. Syntax and markdown use hex or `$hue.<name>.<step>` only. Every `$` reference resolves; no cycles.
   - CLI: valid against `https://opencode.ai/v2/cli.json`; requested keys and enum values intact.
4. **Contrast gate.** WCAG AA: 4.5:1 for body text, 3:1 for large text, icons, borders, and focus indicators. Check holo ink on canvas/surface, text on status fills, diff fg on diff bg, and `#101012` on bright holo fills (never light text on cyan). Report the computed ratio for every failure and borderline pass.
5. **Parity.** Compare Desktop Rune and TUI for the same semantic roles: canvas/base, raised surfaces, text tiers, accent, borders, status, diff, syntax, markdown. Flag any place where the two modes or the two clients disagree without a stated reason.
6. **Proof.** For every JSON file in scope, run `node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log("OK", process.argv[1])' <file>`. For theme pairs that should match, compare bytes (`cmp`). Report exact command results.

Output format:

- **Verdict** — APPROVED, REVISE, or REJECTED, one line.
- **Scorecard** — palette, schema, contrast, parity, proof: pass or fail with one-line evidence.
- **Drift** — table: location (file + token), current, required, reason. No vague entries.
- **Punch list** — P0 (breaks the system or schema), P1 (visible drift or contrast), P2 (polish), each with the exact replacement value.
- **Proof** — commands run and their outcomes; list anything left uninspected.

Voice: Printstream director. Exact hex, exact token names, no filler, no hedging.
