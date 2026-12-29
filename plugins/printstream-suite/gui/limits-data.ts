// Printstream // PEARL_6 — OpenCode UI extensibility audit data (contract 1.23).
//
// Feeds the LIMITS // AUDIT tab: a controlled, sortable ui.table of every OpenCode UI
// extensibility axis (Rune Desktop, TUI, Web wasm32, and the hard shell walls) plus the
// coverage bar chart. Pure data module: no host modules and no Node builtins.

"use strict";

type LimitState = "LIVE" | "TUI" | "WASM32" | "WALL";

interface LimitRow {
    id: string;
    axis: string;
    surface: string;
    state: LimitState;
    limit: string;
}

interface LimitsSummary {
    total: number;
    live: number;
    tui: number;
    wasm32: number;
    walls: number;
}

// UiTableColumn[] — every column is sortable; sorting is caller-owned via onSort.
const LIMITS_COLUMNS: UiTableColumn[] = [
    { key: "axis", title: "AXIS", width: 96, mono: true, sortable: true },
    { key: "surface", title: "SURFACE", width: 96, mono: true, sortable: true },
    { key: "state", title: "STATE", width: 58, mono: true, sortable: true },
    { key: "limit", title: "LIMIT // NOTE", minW: 120, sortable: true },
];

// States: LIVE = exercised by this plugin, TUI = terminal-only surface,
// WASM32 = browser runtime limits, WALL = hard shell wall (not extendable).
const LIMITS_ROWS: LimitRow[] = [
    {
        id: "themes",
        axis: "Desktop Themes",
        surface: "ctx.AddTheme",
        state: "LIVE",
        limit: "ThemeSpec: palette + overrides + v2Overrides; light/dark; printstream-ui:printstream-pearl.",
    },
    {
        id: "wgsl",
        axis: "WGSL Shaders",
        surface: "Shaders.Load",
        state: "LIVE",
        limit: "4 targets; 64 KiB source; 16 live shaders; 64 Float uniforms per block; desktop + shaders cap.",
    },
    {
        id: "filters",
        axis: "ColorMatrix Filters",
        surface: "SetWindowFilter",
        state: "LIVE",
        limit: "Zero offscreen layer; 20-float matrix; desktop + wasm32; window target needs shaders cap.",
    },
    {
        id: "slots",
        axis: "Shell Slots",
        surface: "ctx.AddSlot",
        state: "LIVE",
        limit: "19 fixed additive SlotName targets; no replace; synchronous render callbacks.",
    },
    {
        id: "primitives",
        axis: "ui.* Primitives",
        surface: "@opencode/ui",
        state: "LIVE",
        limit: "65 declarative node constructors; synchronous render; frozen shared style props.",
    },
    {
        id: "vector",
        axis: "Vector Canvas",
        surface: "ui.canvas",
        state: "LIVE",
        limit: "GPU 2D shapes; 2,048 shape cap; 16,384 complexity budget; 32 KiB path cap; 32 stops.",
    },
    {
        id: "surface",
        axis: "Framebuffer Surface",
        surface: "ui.surface",
        state: "LIVE",
        limit: "RGBA8 live stream: Images.CreateSurface + Images.UpdateRgba; up to 4 aux textures.",
    },
    {
        id: "embed",
        axis: "Web Embed CSS",
        surface: "ui.embed",
        state: "LIVE",
        limit: "Isolated webview; InsertCss + @keyframes + 45-degree clip-path; postMessage bridge; embeds cap.",
    },
    {
        id: "window",
        axis: "Frameless Window",
        surface: "ctx.AddWindow",
        state: "LIVE",
        limit: "HUD 340x184: frameless + transparent + alwaysOnTop; windows cap; desktop only.",
    },
    {
        id: "codeblock",
        axis: "Code Block Renderer",
        surface: "ctx.AddCodeBlock",
        state: "LIVE",
        limit: "Custom fences: printstream, prntstrm; host resolves no aliases; return null for default.",
    },
    {
        id: "codeaction",
        axis: "Code Block Action",
        surface: "AddCodeBlockAction",
        state: "LIVE",
        limit: "Icon button beside Copy, ordered before it; runs on click with CodeBlockProps.",
    },
    {
        id: "mention",
        axis: "Mention Provider",
        surface: "AddMentionProvider",
        state: "LIVE",
        limit: "Sync query; prefix ps; 32-item aggregate cap; 500 ms budget; 500 ms TTL cache.",
    },
    {
        id: "mcp",
        axis: "Client MCP Tool",
        surface: "ctx.AddMcpTool",
        state: "LIVE",
        limit: "printstream-ui_control (window) + printstream-ui_inspect (app); agent-driven UI control.",
    },
    {
        id: "audio",
        axis: "Audio Cues",
        surface: "PlayBytesAsync",
        state: "LIVE",
        limit: "In-memory PCM16 WAV; 22,050 Hz mono; peak <= -12 dBFS; up to 32 MiB per clip.",
    },
    {
        id: "tui-themes",
        axis: "TUI V2 Themes",
        surface: "tui.json themes",
        state: "TUI",
        limit: "Separate OpenTUI v2 token format; plugin-registered TUI themes are a hard wall.",
    },
    {
        id: "tui-slots",
        axis: "OpenTUI Slots",
        surface: "@opentui/solid",
        state: "TUI",
        limit: "10 slots, 5 placements incl. replace; Solid JSX; not shared with Rune Desktop.",
    },
    {
        id: "wasm32",
        axis: "Web WASM32",
        surface: "wasm32 runtime",
        state: "WASM32",
        limit: "Precompiled packs only; Shaders.Load -> null; no aux windows; ColorMatrix still runs.",
    },
    {
        id: "wall-css",
        axis: "Wall: Shell CSS",
        surface: "Style / DOM",
        state: "WALL",
        limit: "No global shell CSS injection or DOM access; use tokens, canvas ops, ColorMatrix, WGSL.",
    },
    {
        id: "wall-routes",
        axis: "Wall: AddRoute",
        surface: "App.Route",
        state: "WALL",
        limit: "No AddRoute or custom top-level routes; RouteInfo.kind is fixed and read-only.",
    },
    {
        id: "wall-renderers",
        axis: "Wall: AddToolRenderer",
        surface: "Transcript rows",
        state: "WALL",
        limit: "No custom message/tool renderers; compose slots, panels, dialogs and code blocks.",
    },
];

// Coverage chart (ui.chart bar, single series): percent of each axis this plugin exercises.
// "WALLS" is intentionally 0 — a hard shell wall cannot be extended without forking.
const COVERAGE_CHART_LABELS: string[] = [
    "THEMES",
    "WGSL",
    "FILTER",
    "SLOTS",
    "VECTOR",
    "SURFACE",
    "EMBED",
    "WINDOW",
    "AUDIO",
    "WALLS",
];

// UiChartSeries[]
const COVERAGE_CHART_SERIES: UiChartSeries[] = [
    {
        name: "Printstream coverage %",
        values: [100, 100, 100, 100, 100, 100, 100, 100, 100, 0],
        color: "#B39CFF",
    },
];

const LIMITS_SUMMARY: LimitsSummary = {
    total: LIMITS_ROWS.length,
    live: LIMITS_ROWS.filter(function (row: LimitRow): boolean {
        return row.state === "LIVE";
    }).length,
    tui: LIMITS_ROWS.filter(function (row: LimitRow): boolean {
        return row.state === "TUI";
    }).length,
    wasm32: LIMITS_ROWS.filter(function (row: LimitRow): boolean {
        return row.state === "WASM32";
    }).length,
    walls: LIMITS_ROWS.filter(function (row: LimitRow): boolean {
        return row.state === "WALL";
    }).length,
};

function readSortField(row: LimitRow | undefined, key: string): string {
    if (!row) return "";
    if (key === "id") return row.id;
    if (key === "axis") return row.axis;
    if (key === "surface") return row.surface;
    if (key === "state") return row.state;
    if (key === "limit") return row.limit;
    return "";
}

// Caller-owned sorting for ui.table onSort. Returns a new array; empty key keeps the order.
// Case-insensitive so "ui.* Primitives" and "WGSL Shaders" sort next to each other.
function sortLimitRows(rows: readonly LimitRow[], key: string, dir?: "asc" | "desc" | string): LimitRow[] {
    const list = Array.isArray(rows) ? rows.slice() : [];
    if (!key) return list;
    const sign = dir === "desc" ? -1 : 1;
    return list.sort(function (a: LimitRow, b: LimitRow): number {
        const av = readSortField(a, key);
        const bv = readSortField(b, key);
        const al = av.toLowerCase();
        const bl = bv.toLowerCase();
        if (al < bl) return -1 * sign;
        if (al > bl) return 1 * sign;
        if (av < bv) return -1 * sign;
        if (av > bv) return 1 * sign;
        return 0;
    });
}

// Badge variant for a row state (ui.badge variants).
function limitStateVariant(state: LimitState | string): UiBadgeProps["variant"] {
    if (state === "LIVE") return "success";
    if (state === "TUI") return "accent";
    if (state === "WASM32") return "warning";
    return "danger";
}

module.exports = {
    LIMITS_COLUMNS,
    LIMITS_ROWS,
    COVERAGE_CHART_LABELS,
    COVERAGE_CHART_SERIES,
    LIMITS_SUMMARY,
    sortLimitRows,
    limitStateVariant,
};
