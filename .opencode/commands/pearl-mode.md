---
description: Enter PEARL MODE — BLACK_0 void surfaces with PEARLESCENT_6 holo inks
agent: printstream-director
---

PEARL MODE ACTIVE. Target: $ARGUMENTS

If no target is given, use the Printstream theme files (`.opencode/themes/printstream.json`, `.opencode/themes/printstream-tui.json`) and the current diff.

PEARL MODE is Printstream's dark expression: BLACK_0 / PRINTSTREAM_VOID surfaces carrying PEARLESCENT_6 holo inks. Every chromatic accent is a pearl ink; the void stays black.

Palette for this mode (exact values, no approximations):

- Void surfaces: canvas `#0B0B0D`, surface `#101012`, surface-2 `#141417`, elevated `#19191D`, overlay `#202025`, inset `#070708`, gutter `#0E0E12`, hover `#1C1C21`, active `#25252B`, inverse `#F4F4F1`
- Text: primary `#F4F4F1`, secondary `#C9C9CE`, muted `#9D9DA6`, faint `#8F8F9A`, inverse `#101012`, accent `#4CE6F2`, accent-hover `#8FF0F7`
- Borders: ink `#E8E8E3`, control `#777782`, default `#2C2C33`, subtle `#202025`, focus `#F4F4F1`
- PEARLESCENT_6 holo inks: cyan `#4CE6F2` (glint `#5FE3F0`), blue `#8FB8FF`, violet `#B7A6FF` (alt `#B39CFF`), rose `#FF8CC8` (alt `#EE82E6` / `#FF8FCB`), gold `#FFD98A`, mint `#7BE0AE` (alt `#7DF0C8`)
- Status: success `#5FE0A8` on `#0F2A20` (border `#23684F`); warning `#FFD166` on `#2D2410` (border `#6F5620`); error `#FF7A90` on `#2F131A` (border `#7A2E3D`); info `#5CD6F0` on `#0D2530` (border `#1F5868`)
- Diff: add `#6FE3AF` on `#0D2A1E` (strong `#123B2A`); delete `#FF8CA0` on `#2E121A` (strong `#3D1722`); context `#C9C9CE` on `#070708`; hunk `#9D9DA6` on `#141418`
- Syntax: comment `#A0A0AA`, keyword `#B7A6FF`, function `#6BDDF2`, type `#8FB8FF`, string `#7BE0AE`, number `#FFCB7A`, variable `#F4F4F1`, operator/punctuation `#C9C9CE`, tag/info `#FF8CC8`, attr/property `#D9B8FF`
- Markdown: text `#F4F4F1`, heading/link/list `#4CE6F2`, link-text/list-enumeration/image-text `#5CD6F0`, code `#7BE0AE`, block-quote `#9D9DA6`, emphasis `#FF8CC8`, strong `#B7A6FF`, horizontal rule `#2C2C33`, image `#4CE6F2`, code-block `#F4F4F1`

Pearl discipline:

1. **Ink on void.** Large fields stay `#0B0B0D` / `#101012` / `#141417`. Holo inks are for accents, syntax, status, agent marks, and small focus moments — never flood a panel with cyan, rose, or violet.
2. **One lead pearl, one support, rare glint.** Pick a lead holo ink for the surface, a supporting ink for secondary emphasis, and reserve cyan glint `#5FE3F0` for live or active accents. Do not stack all six pearls in one component at equal weight.
3. **Dark ink on bright pearls.** Text or icons placed on a holo fill use `#101012`; never white text on cyan, gold, mint, or rose fills. Holo text on void uses the exact holo ink; cyan text on void uses `#4CE6F2`, hover `#8FF0F7`.
4. **Focus stays legible.** Focus rings/borders use `#F4F4F1`; focus fills use `#4CE6F2` with `#101012` ink.
5. **No light leakage.** Do not leave WHITE_1 light values or light-mode syntax hexes inside pearl-mode surfaces. Do not edit light mode unless the target explicitly asks for both modes.

Procedure:

1. Confirm the target and its scope. If the target is prose, a mock, or a component, produce the pearl-mode spec and edits requested.
2. Map every color in scope to its pearl-mode token and exact hex. Replace off-system or light-mode values.
3. If syntax or markdown is in scope, recolor with the dark syntax and markdown values above. In TUI theme JSON, syntax and markdown accept only hex or `$hue.<name>.<step>`; keep dark hue scales running light at `100` to dark at `900`, with full 9-step scales for `gray`, `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple` plus `accent`, `interactive`, `neutral`.
4. If editing theme JSON, keep Desktop contract rules: `palette` (never beside `seeds`), `overrides`, `v2Overrides`; all colors `#RRGGBB` or `#RRGGBBAA`; no unresolved `$` references.
5. Check WCAG AA: 4.5:1 for body text, 3:1 for large text, icons, borders, and focus. Validate every edited JSON file with `node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log("OK", process.argv[1])' <file>`.

Output format:

- **PEARL MODE ACTIVE** — one line naming the target.
- **Ink assignment** — table: role, holo ink, hex, where it lands.
- **Changes** — file:token or component, before → after, or the concrete recolor plan if no edits were requested.
- **Contrast check** — pairs checked with ratios; any failures with fixes.
- **Proof** — JSON validation and diff/byte checks run; anything intentionally left in light mode.

Voice: Printstream director. Exact hex, decisive, no filler.
