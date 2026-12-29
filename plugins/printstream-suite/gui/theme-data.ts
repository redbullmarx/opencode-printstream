// Printstream // PEARL_6 — theme + palette data (contract 1.23).
//
// Pure data module: no host modules and no Node builtins, so it can be required both by
// the window half (init.ts, canvas-art.ts, embed-lab.ts) and by plain Node for checks.
//
// Two polarities, one calibrated system:
//   WHITE_1  #F4F4F1  pearl light — matte pearl paper, ink marks
//   BLACK_0  #0B0B0D  void dark   — void carbon, chalk marks, PEARLESCENT_6 film
//
// `overrides` holds legacy v1 Desktop theme tokens (without the `--` prefix).
// `v2Overrides` holds v2 tokens (without the `v2-` prefix; the resolver adds it) plus a
// few `printstream-*` extras. Colours stay monochrome; prism colour lives on the film.

"use strict";

interface PrintstreamColors {
    white1: HexColor;
    white2: HexColor;
    white3: HexColor;
    white4: HexColor;
    white5: HexColor;
    ink1: HexColor;
    ink2: HexColor;
    ink3: HexColor;
    ink4: HexColor;
    black0: HexColor;
    black1: HexColor;
    black2: HexColor;
    black3: HexColor;
    black4: HexColor;
    chalk1: HexColor;
    chalk2: HexColor;
    chalk3: HexColor;
    chalk4: HexColor;
    cyan: HexColor;
    violet: HexColor;
    orchid: HexColor;
    rose: HexColor;
    amber: HexColor;
    mint: HexColor;
    violetInk: HexColor;
    violetInkHover: HexColor;
}

interface SemanticAuditToken {
    token: SemanticToken;
    role: string;
    note: string;
}

// ── Core Printstream tokens ─────────────────────────────────────────────────────

const WHITE_1: HexColor = "#F4F4F1";
const BLACK_0: HexColor = "#0B0B0D";

// PEARLESCENT_6 — the six-stop prism palette, in order.
const PRISM_STOPS: HexColor[] = ["#5FE3F0", "#B39CFF", "#EE82E6", "#FF8FCB", "#FFD98A", "#7DF0C8"];

const PRINTSTREAM_COLORS: PrintstreamColors = {
    // WHITE_1 scale (pearl light)
    white1: WHITE_1,
    white2: "#FFFFFF",
    white3: "#EAEAE5",
    white4: "#DDDDD6",
    white5: "#CBCBC3",
    // Ink scale
    ink1: "#0B0B0D",
    ink2: "#2C2D34",
    ink3: "#5B5D68",
    ink4: "#878996",
    // BLACK_0 scale (void dark)
    black0: BLACK_0,
    black1: "#101013",
    black2: "#151518",
    black3: "#1C1C21",
    black4: "#26262D",
    // Chalk scale
    chalk1: "#F4F4F1",
    chalk2: "#C9CAD1",
    chalk3: "#9A9CA6",
    chalk4: "#666873",
    // PEARLESCENT_6 stops
    cyan: PRISM_STOPS[0],
    violet: PRISM_STOPS[1],
    orchid: PRISM_STOPS[2],
    rose: PRISM_STOPS[3],
    amber: PRISM_STOPS[4],
    mint: PRISM_STOPS[5],
    // Readable violet ink for light-mode links and syntax
    violetInk: "#5847D6",
    violetInkHover: "#4636BC",
};

// Custom tokens appended to v2Overrides so the host can expose them as CSS variables.
const CUSTOM_HOLO_TOKENS: Record<string, HexColor> = {
    "printstream-white-1": WHITE_1,
    "printstream-black-0": BLACK_0,
    "printstream-cyan": PRISM_STOPS[0],
    "printstream-violet": PRISM_STOPS[1],
    "printstream-orchid": PRISM_STOPS[2],
    "printstream-rose": PRISM_STOPS[3],
    "printstream-amber": PRISM_STOPS[4],
    "printstream-mint": PRISM_STOPS[5],
};

// ── Light variant: WHITE_1 // PEARL ─────────────────────────────────────────────

const LIGHT_OVERRIDES: Record<string, HexColor> = {
    // Legacy v1 Desktop tokens
    "text-stronger": "#0B0B0D",
    "text-strong": "#0B0B0D",
    "text-base": "#2E2F36",
    "text-weak": "#5B5D68",
    "text-weaker": "#64646E",
    "text-interactive": "#5847D6",
    "background-stronger": "#FFFFFF",
    "surface-raised-stronger-non-alpha": "#FFFFFF",
    "surface-raised-base-hover": "#EDEDE9",
    "icon-base": "#2E2F36",
    "icon-weak-base": "#8A8C97",
    "icon-interactive-base": "#5847D6",
    // Syntax
    "syntax-comment": "#62626C",
    "syntax-string": "#0B7A5A",
    "syntax-keyword": "#6A3BD1",
    "syntax-primitive": "#A63A86",
    "syntax-property": "#8F4A05",
    "syntax-type": "#2B5FC4",
    "syntax-constant": "#0B6E82",
    "syntax-punctuation": "#5B5D68",
    "syntax-operator": "#5B5D68",
    "syntax-regexp": "#8F4A05",
    "syntax-info": "#6A3BD1",
    "syntax-variable": "#16171B",
    "syntax-diff-add": "#0B7A5A",
    "syntax-diff-delete": "#C23643",
};

const LIGHT_V2_OVERRIDES: Record<string, HexColor> = Object.assign(
    {
        // Background layers
        "background-bg-base": "#F4F4F1",
        "background-bg-deep": "#E9E9E4",
        "background-bg-layer-01": "#EDEDE9",
        "background-bg-layer-02": "#F9F9F7",
        "background-bg-layer-03": "#E5E5E0",
        "background-bg-layer-04": "#D8D8D2",
        "background-bg-contrast": "#0B0B0D",
        "background-bg-inverse": "#0B0B0D",
        "background-bg-accent": "#0E0E11",
        "background-bg-button-neutral": "#FBFBF9",
        "background-bg-code-path": "#DDEEF0",
        "background-bg-icon-button-contrast": "#0B0B0D",
        // Text
        "text-text-base": "#131317",
        "text-text-muted": "#5B5D68",
        "text-text-faint": "#64646E",
        "text-text-accent": "#5847D6",
        "text-text-accent-hover": "#4636BC",
        "text-text-inverse": "#F7F7F4",
        "text-text-contrast": "#F7F7F4",
        "text-text-code-accent": "#5847D6",
        "text-text-code-path": "#0B6470",
        // Icons
        "icon-icon-base": "#2A2B32",
        "icon-icon-muted": "#666875",
        "icon-icon-faint": "#9496A1",
        "icon-icon-contrast": "#F7F7F4",
        "icon-icon-inverse": "#F7F7F4",
        "icon-icon-accent": "#5847D6",
        "icon-icon-accent-hover": "#4636BC",
        // Borders
        "border-border-base": "#C9C9C2",
        "border-border-muted": "#DEDED8",
        "border-border-strong": "#9799A3",
        "border-border-inverse": "#0B0B0D",
        "border-border-focus": "#6F5AE8",
        // Overlays (straight-alpha hex)
        "overlay-simple-overlay-hover": "#0B0B0D0D",
        "overlay-simple-overlay-pressed": "#0B0B0D17",
        "overlay-simple-overlay-contrast-hover": "#F7F7F424",
        "overlay-simple-overlay-contrast-pressed": "#F7F7F43D",
        "overlay-simple-overlay-scrim": "#0B0B0D66",
        // States
        "state-bg-success": "#DDF4EA",
        "state-fg-success": "#0A6B4C",
        "state-border-success": "#A8DEC9",
        "state-bg-warning": "#FBF0D6",
        "state-fg-warning": "#855608",
        "state-border-warning": "#ECD28E",
        "state-bg-danger": "#FBE1E3",
        "state-fg-danger": "#9B2430",
        "state-border-danger": "#F0B2B8",
        "state-bg-info": "#E0EDFB",
        "state-fg-info": "#1E5794",
        "state-border-info": "#B2D1F2",
        // Agents
        "agent-plan-solid": "#C247B9",
        "agent-build-solid": "#4C46C8",
        "agent-explore-solid": "#B7791F",
        "agent-review-solid": "#0E8F68",
        "agent-writer-solid": "#6D4FD8",
    } as Record<string, HexColor>,
    CUSTOM_HOLO_TOKENS
);

// ── Dark variant: BLACK_0 // VOID ───────────────────────────────────────────────

const DARK_OVERRIDES: Record<string, HexColor> = {
    // Legacy v1 Desktop tokens
    "text-stronger": "#F4F4F1",
    "text-strong": "#F4F4F1",
    "text-base": "#C9CAD1",
    "text-weak": "#A2A4AE",
    "text-weaker": "#828590",
    "text-interactive": "#B39CFF",
    "background-stronger": "#111114",
    "surface-raised-stronger-non-alpha": "#17181C",
    "surface-raised-base-hover": "#22242A",
    "icon-base": "#B7B9C2",
    "icon-weak-base": "#6D707B",
    "icon-interactive-base": "#B39CFF",
    // Syntax — pearlescent ink on carbon
    "syntax-comment": "#7C7F8B",
    "syntax-string": "#7DF0C8",
    "syntax-keyword": "#B39CFF",
    "syntax-primitive": "#FF8FCB",
    "syntax-property": "#FFD98A",
    "syntax-type": "#5FE3F0",
    "syntax-constant": "#EE82E6",
    "syntax-punctuation": "#A2A4AE",
    "syntax-operator": "#A2A4AE",
    "syntax-regexp": "#FFD98A",
    "syntax-info": "#B39CFF",
    "syntax-variable": "#F4F4F1",
    "syntax-diff-add": "#7DF0C8",
    "syntax-diff-delete": "#FF8FA3",
};

const DARK_V2_OVERRIDES: Record<string, HexColor> = Object.assign(
    {
        // Background layers
        "background-bg-base": "#0B0B0D",
        "background-bg-deep": "#070709",
        "background-bg-layer-01": "#101013",
        "background-bg-layer-02": "#151518",
        "background-bg-layer-03": "#1B1B20",
        "background-bg-layer-04": "#24242A",
        "background-bg-contrast": "#F4F4F1",
        "background-bg-inverse": "#F4F4F1",
        "background-bg-accent": "#F4F4F1",
        "background-bg-button-neutral": "#1B1B20",
        "background-bg-code-path": "#0F2A2E",
        "background-bg-icon-button-contrast": "#F4F4F1",
        // Text
        "text-text-base": "#ECECE8",
        "text-text-muted": "#A2A4AE",
        "text-text-faint": "#828590",
        "text-text-accent": "#B39CFF",
        "text-text-accent-hover": "#CDBBFF",
        "text-text-inverse": "#0B0B0D",
        "text-text-contrast": "#0B0B0D",
        "text-text-code-accent": "#B39CFF",
        "text-text-code-path": "#7DF0C8",
        // Icons
        "icon-icon-base": "#C4C6CE",
        "icon-icon-muted": "#8A8C97",
        "icon-icon-faint": "#54565F",
        "icon-icon-contrast": "#0B0B0D",
        "icon-icon-inverse": "#0B0B0D",
        "icon-icon-accent": "#B39CFF",
        "icon-icon-accent-hover": "#CDBBFF",
        // Borders
        "border-border-base": "#2B2B32",
        "border-border-muted": "#1F1F25",
        "border-border-strong": "#45454F",
        "border-border-inverse": "#F4F4F1",
        "border-border-focus": "#B39CFF",
        // Overlays (straight-alpha hex)
        "overlay-simple-overlay-hover": "#F4F4F10F",
        "overlay-simple-overlay-pressed": "#F4F4F11A",
        "overlay-simple-overlay-contrast-hover": "#0B0B0D3D",
        "overlay-simple-overlay-contrast-pressed": "#0B0B0D66",
        "overlay-simple-overlay-scrim": "#000000A6",
        // States
        "state-bg-success": "#0D2A21",
        "state-fg-success": "#6BE8B8",
        "state-border-success": "#1C5442",
        "state-bg-warning": "#2C2411",
        "state-fg-warning": "#FFD98A",
        "state-border-warning": "#5A481B",
        "state-bg-danger": "#32141A",
        "state-fg-danger": "#FF93A0",
        "state-border-danger": "#632733",
        "state-bg-info": "#11233A",
        "state-fg-info": "#8FC6FF",
        "state-border-info": "#234469",
        // Agents — pearlescent
        "agent-plan-solid": "#FF8FCB",
        "agent-build-solid": "#8FB8FF",
        "agent-explore-solid": "#FFD98A",
        "agent-review-solid": "#7DF0C8",
        "agent-writer-solid": "#B39CFF",
    } as Record<string, HexColor>,
    CUSTOM_HOLO_TOKENS
);

// ── ThemeSpec (ctx.AddTheme) ────────────────────────────────────────────────────

const PRINTSTREAM_THEME: ThemeSpec = {
    id: "printstream-pearl",
    name: "Printstream // PEARL_6",
    light: {
        palette: {
            neutral: WHITE_1,
            ink: "#121216",
            primary: "#0E0E11",
            accent: "#8B6BF2",
            success: "#0E9F6E",
            warning: "#C98A12",
            error: "#D64550",
            info: "#3B82D6",
            interactive: "#5847D6",
            diffAdd: "#0E9F6E",
            diffDelete: "#D64550",
        },
        overrides: LIGHT_OVERRIDES,
        v2Overrides: LIGHT_V2_OVERRIDES,
    },
    dark: {
        palette: {
            neutral: BLACK_0,
            ink: "#F4F4F1",
            primary: "#F4F4F1",
            accent: "#B39CFF",
            success: "#2FBF8F",
            warning: "#F0B24A",
            error: "#F26B78",
            info: "#5FA8F5",
            interactive: "#B39CFF",
            diffAdd: "#2FBF8F",
            diffDelete: "#F26B78",
        },
        overrides: DARK_OVERRIDES,
        v2Overrides: DARK_V2_OVERRIDES,
    },
};

// ── Semantic tokens audited live with Theme.Resolve(token) ──────────────────────

const SEMANTIC_AUDIT_TOKENS: SemanticAuditToken[] = [
    { token: "bg-base", role: "Base canvas", note: "WHITE_1 pearl / BLACK_0 void window background." },
    { token: "bg-weak", role: "Chassis", note: "Top strip, footer and sidebar chrome." },
    { token: "bg-strong", role: "Title layer", note: "Raised chrome and header blocks." },
    { token: "surface-1", role: "Cards", note: "First raised layer: proof cards and lists." },
    { token: "surface-2", role: "Controls", note: "Second raised layer: control fills." },
    { token: "surface-3", role: "Tracks", note: "Slider and switch tracks." },
    { token: "surface-hover", role: "Pointer", note: "Row and button hover fill." },
    { token: "surface-press", role: "Press", note: "Row and button press fill." },
    { token: "surface-selected", role: "Selection", note: "Selected tab and active row." },
    { token: "surface-inverse", role: "Inverse fill", note: "High-contrast inverse fill." },
    { token: "text-strong", role: "Headings", note: "Primary ink: #0B0B0D / #F4F4F1." },
    { token: "text-base", role: "Body", note: "Body copy in both polarities." },
    { token: "text-weak", role: "Secondary", note: "Descriptions and control labels." },
    { token: "text-weaker", role: "Tertiary", note: "Mono telemetry and timestamps." },
    { token: "text-interactive", role: "Links", note: "Interactive ink with a violet shift." },
    { token: "icon-base", role: "Icons", note: "Default icon ink." },
    { token: "border-base", role: "Hairlines", note: "Default border and card outline." },
    { token: "border-weak", role: "Dividers", note: "Quiet hairline dividers." },
    { token: "border-focus", role: "Focus ring", note: "Keyboard focus ring." },
    { token: "accent", role: "Primary fill", note: "Monochrome primary button fill." },
    { token: "accent-subtle", role: "Accent tint", note: "Quiet selected-chip tint." },
    { token: "status-success", role: "OK", note: "RPC ok, shader ready." },
    { token: "status-warning", role: "Warn", note: "Compile pending or degraded." },
    { token: "status-danger", role: "Error", note: "Failed RPC or shader." },
    { token: "status-info", role: "Info", note: "Informational status." },
    { token: "markdown-code", role: "Inline code", note: "Inline code and syntax accent." },
];

module.exports = {
    WHITE_1,
    BLACK_0,
    PRISM_STOPS,
    PRINTSTREAM_COLORS,
    PRINTSTREAM_THEME,
    SEMANTIC_AUDIT_TOKENS,
};
