// Printstream UI // 01 — window half (OpenCode Rune plugin, contract 1.23).
//
// Tactical monochrome (WHITE_1 / BLACK_0) + the live PEARLESCENT_6 film:
//   • ctx.AddTheme            printstream-ui:printstream-pearl (palette + overrides + v2Overrides)
//   • Shaders.Load + Uniforms pearlescent.wgsl window shader on "timeline" (PEARL_SUBTLE default)
//                             and holo_plate.wgsl in the Lab's hover-driven ui.shader preview
//   • SetWindowFilter         zero-layer ColorMatrix presets (desktop + wasm32)
//   • Slots                   window.top, window.bottom, window.overlay, sidebar.header,
//                             sidebar.footer, composer.before, session.message.footer
//   • Titlebar, Lab side panel (5 tabs), frameless HUD window,
//     printstream code-block spec card + COPY SPEC action, @ps mention provider,
//     care dialog + quick-deck popover, settings page, menu items, commands,
//     and the printstream-ui_control MCP tool.
//
// CommonJS, ES2021 only. Every render/label/show/match/query callback is synchronous;
// reactive host/service reads are hoisted above view.Memo and folded into its version.

"use strict";

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

// ── Local module interfaces (explicitly typed for CJS require) ──────────────────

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

interface ThemeDataModule {
    PRINTSTREAM_THEME: ThemeSpec;
    PRISM_STOPS: HexColor[];
    PRINTSTREAM_COLORS: PrintstreamColors;
    SEMANTIC_AUDIT_TOKENS: SemanticAuditToken[];
}

type CornerPosition = "tl" | "tr" | "br" | "bl";

interface CanvasArtModule {
    buildProofPlateShapes: (width: number, height: number, dark: boolean, hoverX: number, hoverY: number) => CanvasOp[];
    renderInterferenceRgba: (width: number, height: number, phase: number, dark: boolean) => Uint8Array;
    buildCornerMarkShapes: (corner: CornerPosition, color?: Color) => CanvasOp[];
    buildMiniBarcodeShapes: (width: number, height: number, color?: Color) => CanvasOp[];
}

type CueName = "KEY_PRINT_01" | "LATCH_OK" | "PEARLESCENT_6" | "CALL_ATTN" | "DROP_ERR";

interface AudioCueMeta {
    name: CueName;
    label: string;
    durationMs: number;
    icon: IconName;
    description: string;
}

interface AudioSynthModule {
    CUE_NAMES: readonly CueName[];
    AUDIO_CUES: readonly AudioCueMeta[];
    WAV_MIME: string;
    isCueName: (name: unknown) => name is CueName;
    synthesizeCue: (name: string) => Uint8Array;
}

interface EmbedActionsMap {
    polarity: string;
    cycleShader: string;
    playChime: string;
    openLab: string;
}

interface EmbedLabModule {
    BUILD_EMBED_HTML: (dark: boolean) => string;
    EMBED_CSS: string;
    EMBED_ACTIONS: EmbedActionsMap;
    EMBED_DEFAULT_WIDTH: number;
    EMBED_DEFAULT_HEIGHT: number;
}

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

interface LimitsDataModule {
    LIMITS_COLUMNS: UiTableColumn[];
    LIMITS_ROWS: LimitRow[];
    COVERAGE_CHART_LABELS: string[];
    COVERAGE_CHART_SERIES: UiChartSeries[];
    LIMITS_SUMMARY: LimitsSummary;
    sortLimitRows: (rows: readonly LimitRow[], key: string, dir: "asc" | "desc") => LimitRow[];
    limitStateVariant: (state: LimitState | string) => "success" | "accent" | "warning" | "danger";
}

const {
    PRINTSTREAM_THEME,
    PRISM_STOPS,
    PRINTSTREAM_COLORS,
    SEMANTIC_AUDIT_TOKENS,
} = require("./theme-data") as ThemeDataModule;
const {
    buildProofPlateShapes,
    renderInterferenceRgba,
    buildCornerMarkShapes,
    buildMiniBarcodeShapes,
} = require("./canvas-art") as CanvasArtModule;
const {
    synthesizeCue,
    AUDIO_CUES,
    CUE_NAMES,
    WAV_MIME,
    isCueName,
} = require("./audio-synth") as AudioSynthModule;
const {
    BUILD_EMBED_HTML,
    EMBED_CSS,
    EMBED_ACTIONS,
    EMBED_DEFAULT_WIDTH,
    EMBED_DEFAULT_HEIGHT,
} = require("./embed-lab") as EmbedLabModule;
const {
    LIMITS_COLUMNS,
    LIMITS_ROWS,
    COVERAGE_CHART_LABELS,
    COVERAGE_CHART_SERIES,
    LIMITS_SUMMARY,
    sortLimitRows,
    limitStateVariant,
} = require("./limits-data") as LimitsDataModule;

// ── Domain types ────────────────────────────────────────────────────────────────

type PresetName = "OFF" | "PEARL_SUBTLE" | "PEARL_CLEARCOAT" | "PRISM_EDGE" | "PROOF_MONO";
type TargetName = "off" | ShaderTarget;
type FilterName = "none" | "proof-crisp" | "cool-paper" | "warm-plate" | "mono-print" | "pearl-punch";
type ParamKey = "intensity" | "speed" | "edge" | "dots" | "rail";
type LabTabId = "gpu" | "vector" | "tokens" | "embed" | "limits";
type BadgeVariant = "neutral" | "accent" | "subtle" | "warning" | "danger" | "success";

interface PresetDef {
    intensity: number;
    speed: number;
    edge: number;
    dots: number;
    rail: number;
    chroma: number;
    scan: number;
    detail: string;
    hint: string;
}

interface FilterDef {
    label: string;
    detail: string;
    spec: ColorFilterSpec | null;
}

interface ParamDef {
    key: ParamKey;
    label: string;
    short: string;
    min: number;
    max: number;
    step: number;
    fallback: number;
}

interface PsMentionEntry {
    id: string;
    label: string;
    description: string;
    text: string;
    note: string;
    keywords: string[];
}

interface AppActionPayload {
    seq?: number;
    action?: string;
    id?: string;
    type?: string;
    detail?: string;
    value?: string;
    at?: number;
}

interface ToastOpts {
    variant?: ToastVariant;
    icon?: IconName;
    duration?: number;
}

interface SpecRow {
    key: string;
    value: string;
}

interface LastCueState {
    name: CueName;
    ok: boolean;
    muted: boolean;
    pending: boolean;
    at: number;
}

interface RpcState {
    status: "idle" | "pending" | "ok" | "error";
    label: string;
    detail: string;
    at: number;
}

interface McpControlArgs {
    action?: string;
    polarity?: string;
    preset?: string;
    target?: string;
    filter?: string;
    cue?: string;
    enabled?: boolean;
    tab?: string;
}

interface StateSnapshot {
    plugin: string;
    version: string;
    polarity: "BLACK_0" | "WHITE_1";
    dark: boolean;
    scheme: ThemeScheme;
    theme: string;
    preset: PresetName;
    target: TargetName;
    storedTarget: TargetName;
    filter: FilterName;
    params: Record<ParamKey, number>;
    shaders: {
        available: boolean;
        pearlescent: string | null;
        holo: string | null;
        uniforms: { pearlescent: string | null; holo: string | null };
        shaderAttached: boolean;
        filterAttached: boolean;
    };
    hudOpen: boolean;
    overlayMarks: boolean;
    chromeVisible: boolean;
    chromeTop: boolean;
    chromeBottom: boolean;
    chromeExtras: boolean;
    chromeSidebarFooter: boolean;
    audioEnabled: boolean;
    lastCue: string;
    labTab: LabTabId;
    embed: { state: string; id: string };
    rpc: { status: string; label: string; detail: string };
}

type McpControlResult = StateSnapshot & {
    ok: boolean;
    action: string;
    detail: string;
};

// ── Constants ───────────────────────────────────────────────────────────────────

const PLUGIN_ID = "printstream-ui";
const PLUGIN_VERSION = "1.0.0";
const CONTRACT_LABEL = "CONTRACT 1.23";
const FOOTER_VERSION = "PRNTSTRM // v1.23";

// Keep in sync with app.ts (it writes `app-action` as a fresh plain object on each bump).
const APP_ACTION_DEFAULT: AppActionPayload = { seq: 0, action: "", id: "", type: "", detail: "", at: 0 };

// PEARLESCENT_6 presets. PEARL_SUBTLE is the first-load default:
// intensity 0.18 · speed 0.45 · edge 0.28 · dots 0.12 · rail 1.0 (tasteful, non-intrusive).
const PRESET_ORDER: readonly PresetName[] = ["OFF", "PEARL_SUBTLE", "PEARL_CLEARCOAT", "PRISM_EDGE", "PROOF_MONO"];

const PRESET_DEFS: Record<PresetName, PresetDef> = {
    OFF: {
        intensity: 0,
        speed: 0,
        edge: 0,
        dots: 0,
        rail: 0,
        chroma: 0,
        scan: 0,
        detail: "DETACHED",
        hint: "No WGSL shader attached. Pick a preset or target to re-arm the film.",
    },
    PEARL_SUBTLE: {
        intensity: 0.18,
        speed: 0.45,
        edge: 0.28,
        dots: 0.12,
        rail: 1.0,
        chroma: 0.04,
        scan: 0.3,
        detail: "DEFAULT // TASTEFUL",
        hint: "Tasteful default film: soft pearl sweep, subtle rail, readable text.",
    },
    PEARL_CLEARCOAT: {
        intensity: 0.34,
        speed: 0.55,
        edge: 0.5,
        dots: 0.08,
        rail: 0.8,
        chroma: 0.06,
        scan: 0.24,
        detail: "WET FILM SHEEN",
        hint: "Thicker clearcoat sheen on pearl and void surfaces; low dot noise.",
    },
    PRISM_EDGE: {
        intensity: 0.22,
        speed: 0.6,
        edge: 0.85,
        dots: 0.2,
        rail: 1.0,
        chroma: 0.1,
        scan: 0.42,
        detail: "RAZOR EDGE GLINT",
        hint: "Strong 1px edge glint and prism rail; great on hairline-heavy layouts.",
    },
    PROOF_MONO: {
        intensity: 0.14,
        speed: 0.3,
        edge: 0.1,
        dots: 0.42,
        rail: 0.35,
        chroma: 0.0,
        scan: 0.52,
        detail: "DOT-MATRIX PROOF",
        hint: "Quiet film over a louder 32px proof-sheet dot matrix and scan wave.",
    },
};

const PRESET_ALIASES: Record<string, PresetName> = {
    off: "OFF",
    none: "OFF",
    subtle: "PEARL_SUBTLE",
    pearl_subtle: "PEARL_SUBTLE",
    clearcoat: "PEARL_CLEARCOAT",
    pearl_clearcoat: "PEARL_CLEARCOAT",
    edge: "PRISM_EDGE",
    prism_edge: "PRISM_EDGE",
    mono: "PROOF_MONO",
    proof_mono: "PROOF_MONO",
};

const PRESET_SHORT: Record<PresetName, string> = {
    OFF: "OFF",
    PEARL_SUBTLE: "SUBTLE",
    PEARL_CLEARCOAT: "CLEARCOAT",
    PRISM_EDGE: "EDGE",
    PROOF_MONO: "MONO",
};

const TARGETS: readonly TargetName[] = ["off", "timeline", "sidebar", "content", "window"];
const TARGET_LABELS: Record<TargetName, string> = {
    off: "OFF",
    timeline: "TIMELINE",
    sidebar: "SIDEBAR",
    content: "CONTENT",
    window: "WINDOW",
};

// ColorMatrix filters (zero offscreen layer; work on desktop and wasm32).
const FILTER_ORDER: readonly FilterName[] = ["none", "proof-crisp", "cool-paper", "warm-plate", "mono-print", "pearl-punch"];
const FILTER_DEFS: Record<FilterName, FilterDef> = {
    none: { label: "NONE", detail: "No ColorMatrix filter applied.", spec: null },
    "proof-crisp": {
        label: "PROOF_CRISP",
        detail: "contrast 1.08 · saturate 0.92",
        spec: { contrast: 1.08, saturate: 0.92 },
    },
    "cool-paper": {
        label: "COOL_PAPER",
        detail: "saturate 0.86 · contrast 1.03 · hue -8°",
        spec: { saturate: 0.86, contrast: 1.03, hueRotate: -8 },
    },
    "warm-plate": {
        label: "WARM_PLATE",
        detail: "saturate 0.88 · contrast 1.03 · hue +10°",
        spec: { saturate: 0.88, contrast: 1.03, hueRotate: 10 },
    },
    "mono-print": {
        label: "MONO_PRINT",
        detail: "grayscale 0.6 · contrast 1.1 · brightness 1.01",
        spec: { grayscale: 0.6, contrast: 1.1, brightness: 1.01 },
    },
    "pearl-punch": {
        label: "PEARL_PUNCH",
        detail: "saturate 1.22 · contrast 1.05 · brightness 1.02",
        spec: { saturate: 1.22, contrast: 1.05, brightness: 1.02 },
    },
};

const PARAM_DEFS: readonly ParamDef[] = [
    { key: "intensity", label: "SHEEN INTENSITY", short: "SHEEN", min: 0, max: 1, step: 0.01, fallback: 0.18 },
    { key: "speed", label: "SWEEP SPEED", short: "SPEED", min: 0, max: 1.5, step: 0.01, fallback: 0.45 },
    { key: "edge", label: "EDGE GLINT", short: "GLINT", min: 0, max: 1, step: 0.01, fallback: 0.28 },
    { key: "dots", label: "PROOF-SHEET DOTS", short: "DOTS", min: 0, max: 1, step: 0.01, fallback: 0.12 },
    { key: "rail", label: "PRISM RAIL", short: "RAIL", min: 0, max: 1, step: 0.01, fallback: 1.0 },
];

const LAB_TABS: UiTabItem[] = [
    { id: "gpu", label: "GPU", icon: "printstream-ui:prism" },
    { id: "vector", label: "VECTOR", icon: "printstream-ui:crosshair" },
    { id: "tokens", label: "TOKENS", icon: "printstream-ui:boxed-heart" },
    { id: "embed", label: "EMBED", icon: "printstream-ui:dot-matrix" },
    { id: "limits", label: "LIMITS", icon: "printstream-ui:barcode" },
];

const TAB_ALIASES: Record<string, LabTabId> = {
    gpu: "gpu",
    shader: "gpu",
    wgsl: "gpu",
    vector: "vector",
    canvas: "vector",
    tokens: "tokens",
    token: "tokens",
    audio: "tokens",
    theme: "tokens",
    embed: "embed",
    css: "embed",
    limits: "limits",
    limit: "limits",
    audit: "limits",
    table: "limits",
};

const TARGET_ITEMS: UiSegmentedItem[] = TARGETS.map(function (id: TargetName): UiSegmentedItem {
    return { id: id, label: TARGET_LABELS[id] };
});

const FILTER_OPTIONS: UiSelectOption[] = FILTER_ORDER.map(function (id: FilterName): UiSelectOption {
    return { value: id, label: FILTER_DEFS[id].label };
});

const SURF_W = 240;
const SURF_H = 144;
const HUD_W = 340;
const HUD_H = 184;

// Mention provider catalog (@ps).
const PS_MENTIONS: readonly PsMentionEntry[] = [
    {
        id: "prntstrm-01",
        label: "PRNTSTRM // 01",
        description: "System codename",
        text: "PRNTSTRM // 01",
        note: "Printstream system codename (PRNTSTRM // 01).",
        keywords: ["system", "codename", "prntstrm", "01"],
    },
    {
        id: "handle-with-care",
        label: "HANDLE_WITH_CARE;",
        description: "Care directive",
        text: "HANDLE_WITH_CARE;",
        note: "Printstream care directive: calibrated contrast, ink stays black, chalk stays white.",
        keywords: ["care", "handle", "spec", "heart"],
    },
    {
        id: "printstream-fn",
        label: "printStream() { PEARLESCENT_6; }",
        description: "Film motif",
        text: "printStream() { PEARLESCENT_6; }",
        note: "PEARLESCENT_6 clearcoat motif.",
        keywords: ["pearl", "pearlescent", "shader", "motif", "printstream"],
    },
    {
        id: "steady-aim",
        label: "_steady_aim;",
        description: "Aim directive",
        text: "_steady_aim;",
        note: "Steady aim directive for the Printstream crosshair.",
        keywords: ["aim", "steady", "crosshair", "reticle"],
    },
    {
        id: "white1",
        label: "WHITE_1",
        description: "Pearl light token · #F4F4F1",
        text: "WHITE_1",
        note: "Printstream WHITE_1 pearl light base token.",
        keywords: ["light", "pearl", "white", "polarity"],
    },
    {
        id: "black0",
        label: "BLACK_0",
        description: "Void dark token · #0B0B0D",
        text: "BLACK_0",
        note: "Printstream BLACK_0 void dark base token.",
        keywords: ["dark", "void", "black", "polarity"],
    },
    {
        id: "pearlescent-6",
        label: "PEARLESCENT_6",
        description: "Six-stop prism palette + WGSL film",
        text: "PEARLESCENT_6",
        note: "PEARLESCENT_6 prism stops: #5FE3F0 #B39CFF #EE82E6 #FF8FCB #FFD98A #7DF0C8.",
        keywords: ["prism", "palette", "film", "pearlescent"],
    },
    {
        id: "grip-stripe",
        label: "WHITE_1; BLACK_1; PEARLESCENT_1;",
        description: "Grip stripe inscription",
        text: "WHITE_1; BLACK_1; PEARLESCENT_1;",
        note: "Printstream grip-stripe inscription.",
        keywords: ["grip", "stripe", "inscription", "chassis"],
    },
    {
        id: "boxed-heart",
        label: "[♥]",
        description: "Boxed heart motif",
        text: "[♥]",
        note: "Printstream boxed heart motif.",
        keywords: ["heart", "boxed", "motif", "care"],
    },
];

// ── Pure helpers ────────────────────────────────────────────────────────────────

function clamp(value: number, lo: number, hi: number): number {
    return value < lo ? lo : value > hi ? hi : value;
}

function clamp01(value: number): number {
    return clamp(value, 0, 1);
}

function numOr(value: unknown, fallback: number): number {
    const x = typeof value === "number" ? value : Number(value);
    return Number.isFinite(x) ? x : fallback;
}

function clampNum(value: unknown, lo: number, hi: number, fallback: number): number {
    return clamp(numOr(value, fallback), lo, hi);
}

function boolOr(value: unknown, fallback: boolean): boolean {
    if (typeof value === "boolean") return value;
    if (value === "true" || value === 1 || value === "1") return true;
    if (value === "false" || value === 0 || value === "0") return false;
    return fallback;
}

function errMsg(err: unknown): string {
    if (err && typeof err === "object" && "message" in err && (err as { message?: unknown }).message) {
        return String((err as { message: unknown }).message);
    }
    return String(err);
}

function fmtInt(value: unknown): string {
    const x = Math.max(0, Math.round(numOr(value, 0)));
    return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function fmtCost(value: unknown): string {
    const c = Math.max(0, numOr(value, 0));
    if (c === 0) return "0.00";
    if (c < 0.1) return c.toFixed(4);
    return c.toFixed(2);
}

function shortText(value: unknown, max: number): string {
    const s = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    if (s.length <= max) return s;
    return s.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

function hashString(text: unknown): string {
    const s = String(text == null ? "" : text);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
}

function normalizePreset(name: unknown): PresetName | null {
    if (typeof name !== "string") return null;
    const raw = name.trim();
    if (Object.prototype.hasOwnProperty.call(PRESET_DEFS, raw)) return raw as PresetName;
    const key = raw.toUpperCase().replace(/[\s-]+/g, "_");
    if (Object.prototype.hasOwnProperty.call(PRESET_DEFS, key)) return key as PresetName;
    const lower = key.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(PRESET_ALIASES, lower)) return PRESET_ALIASES[lower];
    return null;
}

function normalizeTarget(name: unknown): TargetName | null {
    if (typeof name !== "string") return null;
    const t = name.trim().toLowerCase();
    return TARGETS.indexOf(t as TargetName) !== -1 ? (t as TargetName) : null;
}

function normalizeFilter(name: unknown): FilterName | null {
    if (typeof name !== "string") return null;
    const f = name.trim().toLowerCase().replace(/_/g, "-");
    return FILTER_ORDER.indexOf(f as FilterName) !== -1 ? (f as FilterName) : null;
}

function normalizeScheme(name: unknown): ThemeScheme | null {
    if (typeof name !== "string") return null;
    const s = name.trim().toLowerCase();
    return s === "light" || s === "dark" || s === "system" ? s : null;
}

function normalizeTab(name: unknown): LabTabId | null {
    if (typeof name !== "string") return null;
    const t = name.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(TAB_ALIASES, t) ? TAB_ALIASES[t] : null;
}

function normalizeCue(name: unknown): CueName | null {
    if (typeof name !== "string") return null;
    const key = name.trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (isCueName(key)) return key;
    const aliases: Record<string, CueName> = {
        KEY_PRINT: "KEY_PRINT_01",
        PRINT: "KEY_PRINT_01",
        LATCH: "LATCH_OK",
        OK: "LATCH_OK",
        PEARL: "PEARLESCENT_6",
        PEARLESCENT: "PEARLESCENT_6",
        CHIME: "PEARLESCENT_6",
        CALL: "CALL_ATTN",
        ATTN: "CALL_ATTN",
        DROP: "DROP_ERR",
        ERR: "DROP_ERR",
        ERROR: "DROP_ERR",
    };
    return Object.prototype.hasOwnProperty.call(aliases, key) ? aliases[key] : null;
}

// Parse a ```printstream block (KEY: VALUE lines) into spec rows.
function parseSpecLines(code: unknown): SpecRow[] {
    const rows: SpecRow[] = [];
    const lines = String(code == null ? "" : code).split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        if (line.charAt(0) === "#" || line.slice(0, 2) === "//") continue;
        const idx = line.indexOf(":");
        let key: string;
        let value: string;
        if (idx > 0) {
            key = line.slice(0, idx).trim();
            value = line.slice(idx + 1).trim();
        } else {
            key = "LINE " + String(rows.length + 1);
            value = line;
        }
        if (!key) continue;
        rows.push({ key: key.toUpperCase(), value: value || "—" });
    }
    return rows;
}

function stateStamp(payload: unknown): string {
    if (!payload || typeof payload !== "object") return "";
    const p = payload as AppActionPayload;
    return [p.action || p.id || "", p.seq != null ? p.seq : "", p.at != null ? p.at : ""].join("#");
}

// Chamfered HUD card art (340 x 184 viewBox) — transparent outside the chamfers.
function buildHudShapes(w: number, h: number, dark: boolean): CanvasOp[] {
    const cut = 16;
    const ink = dark ? PRINTSTREAM_COLORS.chalk1 : PRINTSTREAM_COLORS.black0;
    const hair: HexColor = dark ? "#2C2C34" : "#D6D6CF";
    const plate: HexColor = dark ? "#101013" : "#F7F7F4";
    // The 4-bar PEARLESCENT_6 grip stripe is drawn in-flow by renderHud (gradient boxes),
    // so the canvas only carries the chamfered card silhouette and registration marks.
    return [
        {
            kind: "polygon",
            points: [
                [1, 1],
                [w - cut, 1],
                [w - 1, cut],
                [w - 1, h - 1],
                [cut, h - 1],
                [1, h - cut],
            ],
            fill: plate,
            stroke: ink,
            strokeWidth: 1.5,
            join: "miter",
        },
        {
            kind: "polygon",
            points: [
                [5.5, 5.5],
                [w - cut - 1.5, 5.5],
                [w - 5.5, cut + 1.5],
                [w - 5.5, h - 5.5],
                [cut + 1.5, h - 5.5],
                [5.5, h - cut - 1.5],
            ],
            stroke: hair,
            strokeWidth: 0.75,
            join: "miter",
        },
        // Chamfer ruler.
        { kind: "line", from: [w - cut + 2, 3.5], to: [w - 3.5, cut - 2], color: PRISM_STOPS[1], width: 1.4 },
        // Prism registration brackets.
        { kind: "polyline", points: [[7, 12], [7, 7], [12, 7]], color: PRISM_STOPS[0], width: 1.4, join: "miter" },
        { kind: "polyline", points: [[w - 12, h - 7], [w - 7, h - 7], [w - 7, h - 12]], color: PRISM_STOPS[2], width: 1.4, join: "miter" },
    ];
}

// ── Window half ─────────────────────────────────────────────────────────────────

module.exports = plugin.defineWindow(function printstreamWindow(ctx: WindowContext): void {
    // ── Services (lazy, tolerant) ────────────────────────────────────────────────

    function svc(name: "App"): AppService | null;
    function svc(name: "Store"): StoreService | null;
    function svc(name: "Layout"): LayoutService | null;
    function svc(name: "Theme"): ThemeService | null;
    function svc(name: "Dialog"): DialogService | null;
    function svc(name: "Popover"): PopoverService | null;
    function svc(name: "Toast"): ToastService | null;
    function svc(name: "Sessions"): SessionsService | null;
    function svc(name: "Server"): ServerService | null;
    function svc(name: "System"): SystemService | null;
    function svc(name: "Shaders"): ShadersService | null;
    function svc(name: "Images"): ImagesService | null;
    function svc(name: "Audio"): AudioService | null;
    function svc(name: "Embeds"): EmbedsService | null;
    function svc(name: "Windows"): WindowsService | null;
    function svc(name: "Composer"): ComposerService | null;
    function svc(name: "I18n"): I18nService | null;
    function svc(name: string): unknown {
        try {
            const s = (ctx as unknown as { GetService(serviceName: string): unknown }).GetService(name);
            return s || null;
        } catch (err) {
            console.warn("[printstream-ui] service " + name + " unavailable: " + errMsg(err));
            return null;
        }
    }

    const App = svc("App");
    const Store = svc("Store");
    const Layout = svc("Layout");
    const Theme = svc("Theme");
    const Dialog = svc("Dialog");
    const Popover = svc("Popover");
    const Toast = svc("Toast");
    const Sessions = svc("Sessions");
    const Server = svc("Server");
    const System = svc("System");
    const Shaders = svc("Shaders");
    const Images = svc("Images");
    const Audio = svc("Audio");
    const Embeds = svc("Embeds");
    const Windows = svc("Windows");
    const Composer = svc("Composer");
    const I18n = svc("I18n");

    function tr(key: string, fallback: string): string {
        try {
            if (I18n && typeof I18n.Has === "function" && typeof I18n.T === "function" && I18n.Has(key)) {
                const text = I18n.T(key);
                if (typeof text === "string" && text.length > 0) return text;
            }
        } catch (_err) {
            // fall through
        }
        return fallback;
    }

    // ── Signals, connections, disposables ────────────────────────────────────────

    const changed = ctx.CreateSignal();
    const surfaceTick = ctx.CreateSignal();
    const connections: Connection[] = [];
    const contributions: Contribution[] = [];
    let disposed = false;

    function connect<T extends unknown[]>(signal: Signal<T> | null | undefined, fn: (...args: NoInfer<T>) => void): Connection | null {
        if (!signal || typeof signal.Connect !== "function") return null;
        try {
            const c = signal.Connect(fn);
            if (c) connections.push(c);
            return c;
        } catch (err) {
            console.warn("[printstream-ui] connect failed: " + errMsg(err));
            return null;
        }
    }

    function track<T extends Contribution | null | undefined>(contribution: T): T {
        if (contribution) contributions.push(contribution);
        return contribution;
    }

    function withdrawHandle(handle: Contribution | null | undefined): void {
        if (handle && typeof handle.Withdraw === "function") {
            try {
                handle.Withdraw();
            } catch (_err) {
                // already withdrawn
            }
        }
    }

    // ── Stores (names match plugin.toml [[stores]] + app-action) ─────────────────

    function memoryCell<T>(initial: T): StoreValue<T> {
        let value = initial;
        let version = 0;
        return {
            Get: function (): T {
                return value;
            },
            Set: function (next: T): void {
                value = next;
                version++;
            },
            Version: function (): number {
                return version;
            },
            Changed: null as unknown as Signal<[T]>,
        };
    }

    function storeValue<T>(name: string, fallback: T): StoreValue<T> {
        try {
            if (Store && typeof Store.Value === "function") return Store.Value<T>(name, fallback);
        } catch (err) {
            console.warn("[printstream-ui] Store.Value(" + name + ") failed: " + errMsg(err));
        }
        return memoryCell(fallback);
    }

    function storeMemory<T>(name: string, fallback: T): StoreValue<T> {
        try {
            if (Store && typeof Store.Memory === "function") return Store.Memory<T>(name, fallback);
        } catch (_err) {
            // ephemeral mirror unavailable; fall back to a local cell
        }
        return memoryCell(fallback);
    }

    const presetStore = storeValue<string>("shader-preset", "PEARL_SUBTLE");
    const targetStore = storeValue<string>("shader-target", "timeline");
    const intensityStore = storeValue<number>("shader-intensity", 0.18);
    const speedStore = storeValue<number>("shader-speed", 0.45);
    const edgeStore = storeValue<number>("shader-edge", 0.28);
    const dotsStore = storeValue<number>("shader-dots", 0.12);
    const railStore = storeValue<number>("shader-rail", 1.0);
    const filterStore = storeValue<string>("color-filter", "none");
    const overlayStore = storeValue<boolean>("overlay-marks", false);
    const chromeTopStore = storeValue<boolean>("chrome-top", true);
    const chromeBottomStore = storeValue<boolean>("chrome-bottom", true);
    const chromeExtrasStore = storeValue<boolean>("chrome-extras", true);
    const chromeSidebarFooterStore = storeValue<boolean>("chrome-sidebar-footer", true);
    const audioStore = storeValue<boolean>("audio-enabled", true);
    // app.ts bumps `app-action` as a fresh object; listen to both cells so either discipline syncs.
    const appActionValue = storeValue<AppActionPayload>("app-action", APP_ACTION_DEFAULT);
    const appActionMem = storeMemory<AppActionPayload>("app-action", APP_ACTION_DEFAULT);

    function anyChromeVisible(): boolean {
        return (
            boolOr(chromeTopStore.Get(), true) ||
            boolOr(chromeBottomStore.Get(), true) ||
            boolOr(chromeExtrasStore.Get(), true) ||
            boolOr(chromeSidebarFooterStore.Get(), true)
        );
    }

    function reducedMotion(): boolean {
        try {
            return !!(App && typeof App.ReducedMotion === "function" && App.ReducedMotion());
        } catch (_err) {
            return false;
        }
    }

    const PARAM_STORES: Record<ParamKey, StoreValue<number>> = {
        intensity: intensityStore,
        speed: speedStore,
        edge: edgeStore,
        dots: dotsStore,
        rail: railStore,
    };

    function setIfChanged<T>(cell: StoreValue<T>, value: T): void {
        if (cell.Get() !== value) cell.Set(value);
    }

    // Normalize persisted values on load and write canonical defaults, so app.ts's
    // inspect tool always reads the same preset / target strings this window uses.
    function initializeStores(): void {
        const rawPreset = presetStore.Get();
        const rawTarget = targetStore.Get();
        const preset = normalizePreset(rawPreset) || "PEARL_SUBTLE";
        let target: TargetName = normalizeTarget(rawTarget) || "timeline";
        // Migrate legacy persisted defaults ("subtle" + "window") to the canonical Printstream default: timeline + PEARL_SUBTLE.
        if (String(rawPreset).toLowerCase() === "subtle" && String(rawTarget).toLowerCase() === "window" && preset === "PEARL_SUBTLE") {
            target = "timeline";
        }
        presetStore.Set(preset);
        targetStore.Set(target);
        PARAM_DEFS.forEach(function (def: ParamDef): void {
            PARAM_STORES[def.key].Set(clampNum(PARAM_STORES[def.key].Get(), def.min, def.max, def.fallback));
        });
        filterStore.Set(normalizeFilter(filterStore.Get()) || "none");
        overlayStore.Set(boolOr(overlayStore.Get(), false));
        chromeTopStore.Set(boolOr(chromeTopStore.Get(), true));
        chromeBottomStore.Set(boolOr(chromeBottomStore.Get(), true));
        chromeExtrasStore.Set(boolOr(chromeExtrasStore.Get(), true));
        chromeSidebarFooterStore.Set(boolOr(chromeSidebarFooterStore.Get(), true));
        audioStore.Set(boolOr(audioStore.Get(), true));
    }

    // ── Shader state ─────────────────────────────────────────────────────────────

    const shaderIds: { pearl: string | null; holo: string | null } = { pearl: null, holo: null };
    const uniformIds: { pearl: string | null; holo: string | null } = { pearl: null, holo: null };
    let shadersAvailable = false;
    let windowShaderHandle: Contribution | null = null;
    let windowFilterHandle: Contribution | null = null;
    let appliedShaderKey = "";
    let appliedFilterKey = "";

    function loadShaders(): void {
        if (!Shaders) return;
        try {
            if (typeof Shaders.Load === "function") {
                shaderIds.pearl = Shaders.Load("shaders/pearlescent.wgsl") || null;
                shaderIds.holo = Shaders.Load("shaders/holo_plate.wgsl") || null;
            }
        } catch (err) {
            console.warn("[printstream-ui] Shaders.Load failed: " + errMsg(err));
        }
        if (typeof Shaders.Uniforms === "function") {
            if (shaderIds.pearl) {
                try {
                    uniformIds.pearl = Shaders.Uniforms(pearlUniformValues()) || null;
                } catch (err) {
                    console.warn("[printstream-ui] Shaders.Uniforms(pearlescent) failed: " + errMsg(err));
                }
            }
            if (shaderIds.holo) {
                try {
                    uniformIds.holo = Shaders.Uniforms(holoUniformValues()) || null;
                } catch (err) {
                    console.warn("[printstream-ui] Shaders.Uniforms(holo) failed: " + errMsg(err));
                }
            }
        }
        shadersAvailable = !!(shaderIds.pearl || shaderIds.holo);
        if (!shadersAvailable) {
            console.info("[printstream-ui] WGSL shaders unavailable on this host (wasm32 / capability); ColorMatrix filters still run.");
        }
    }

    function isDark(): boolean {
        try {
            if (Theme && typeof Theme.IsDark === "function") return !!Theme.IsDark();
        } catch (_err) {
            // fall through
        }
        return false;
    }

    function schemePref(): ThemeScheme {
        try {
            if (Theme && typeof Theme.Scheme === "function") return normalizeScheme(Theme.Scheme()) || "system";
        } catch (_err) {
            // fall through
        }
        return "system";
    }

    function themeInfo(): ThemeInfo | null {
        try {
            if (Theme && typeof Theme.Current === "function") return Theme.Current() || null;
        } catch (_err) {
            // fall through
        }
        return null;
    }

    function currentPreset(): PresetName {
        return normalizePreset(presetStore.Get()) || "PEARL_SUBTLE";
    }

    function readParam(key: ParamKey): number {
        const def = PARAM_DEFS.filter(function (d: ParamDef): boolean {
            return d.key === key;
        })[0];
        if (!def) return 0;
        return clampNum(PARAM_STORES[key].Get(), def.min, def.max, def.fallback);
    }

    // Effective region the window shader attaches to ("off" when preset is OFF or target is off).
    function effectiveTarget(): TargetName {
        const target = normalizeTarget(targetStore.Get()) || "timeline";
        if (currentPreset() === "OFF") return "off";
        return target;
    }

    // Effective region for the ColorMatrix filter (independent of the shader preset).
    function effectiveFilterTarget(): TargetName {
        return normalizeTarget(targetStore.Get()) || "timeline";
    }

    // pearlescent.wgsl params: 0 intensity · 1 speed · 2 edgeGlint · 3 dotMatrix ·
    // 4 prismRail · 5 darkMode · 6 chromaticShift · 7 scanSweep.
    function pearlUniformValues(): number[] {
        const name = currentPreset();
        const def = PRESET_DEFS[name] || PRESET_DEFS.PEARL_SUBTLE;
        const off = name === "OFF";
        const intensity = off ? 0 : readParam("intensity");
        const speed = off ? 0 : readParam("speed");
        const edge = off ? 0 : readParam("edge");
        const dots = off ? 0 : readParam("dots");
        const rail = off ? 0 : readParam("rail");
        const chroma = off ? 0 : clamp01(edge * 0.8 + def.chroma);
        const scan = off ? 0 : def.scan;
        return [intensity, speed, edge, dots, rail, isDark() ? 1 : 0, chroma, scan];
    }

    function pushPearlUniforms(): void {
        if (!uniformIds.pearl || !Shaders || typeof Shaders.SetUniforms !== "function") return;
        try {
            Shaders.SetUniforms(uniformIds.pearl, pearlUniformValues());
        } catch (err) {
            console.warn("[printstream-ui] Shaders.SetUniforms(pearlescent) failed: " + errMsg(err));
        }
    }

    function syncWindowShader(): void {
        const target = effectiveTarget();
        const shaderId = shaderIds.pearl;
        const uniformId = uniformIds.pearl;
        let key: string;
        if (!shaderId || target === "off") {
            key = "off";
        } else if (uniformId) {
            key = target + "|" + shaderId + "|live:" + uniformId;
        } else {
            key = target + "|" + shaderId + "|static:" + pearlUniformValues().map(function (v: number): string {
                return v.toFixed(3);
            }).join(",");
        }
        if (key === appliedShaderKey) return;
        appliedShaderKey = key;
        withdrawHandle(windowShaderHandle);
        windowShaderHandle = null;
        if (key === "off" || !shaderId || target === "off" || !Shaders || typeof Shaders.SetWindowShader !== "function") return;
        const spec: WindowShaderSpec = {
            shader: shaderId,
            clock: true,
            pending: "unshaded",
            order: 10,
        };
        if (uniformId) spec.uniformId = uniformId;
        else spec.uniforms = pearlUniformValues();
        try {
            windowShaderHandle = Shaders.SetWindowShader(target, spec) || null;
        } catch (err) {
            console.warn("[printstream-ui] Shaders.SetWindowShader failed: " + errMsg(err));
        }
    }

    function syncWindowFilter(): void {
        const filterId = normalizeFilter(filterStore.Get()) || "none";
        const def = FILTER_DEFS[filterId];
        const target = effectiveFilterTarget();
        const active = !!(def && def.spec && target !== "off");
        const key = active ? target + "|" + filterId : "off";
        if (key === appliedFilterKey) return;
        appliedFilterKey = key;
        withdrawHandle(windowFilterHandle);
        windowFilterHandle = null;
        if (!def || !def.spec || target === "off" || !Shaders || typeof Shaders.SetWindowFilter !== "function") return;
        try {
            windowFilterHandle = Shaders.SetWindowFilter(target, def.spec, 5) || null;
        } catch (err) {
            console.warn("[printstream-ui] Shaders.SetWindowFilter failed: " + errMsg(err));
        }
    }

    // Push live uniforms and reattach shader/filter only when their attach key changed.
    function applyShaderState(): void {
        if (disposed) return;
        pushPearlUniforms();
        syncWindowShader();
        syncWindowFilter();
    }

    function ensureTargetForShader(): void {
        const t = normalizeTarget(targetStore.Get()) || "timeline";
        if (t === "off") targetStore.Set("timeline");
    }

    function toast(title: string, description: string, opts?: ToastOpts): void {
        const o: ToastOpts = opts || {};
        try {
            if (!Toast) return;
            if (o.variant === "success" && typeof Toast.Success === "function") {
                Toast.Success(title, description);
                return;
            }
            if (o.variant === "error" && typeof Toast.Error === "function") {
                Toast.Error(title, description);
                return;
            }
            if (typeof Toast.Show === "function" && (o.icon || o.duration != null || o.variant)) {
                const spec: ToastSpec = { title: title, description: description, variant: o.variant || "default" };
                if (o.icon) spec.icon = o.icon;
                if (o.duration != null) spec.duration = o.duration;
                Toast.Show(spec);
                return;
            }
            if (typeof Toast.Info === "function") Toast.Info(title, description);
        } catch (_err) {
            // toasts are best-effort
        }
    }

    function closePopover(): void {
        try {
            if (Popover && typeof Popover.Close === "function") Popover.Close();
        } catch (_err) {
            // ignore
        }
    }

    function openCareModal(): void {
        try {
            if (Dialog && typeof Dialog.Open === "function") Dialog.Open("care-modal");
        } catch (err) {
            console.warn("[printstream-ui] Dialog.Open failed: " + errMsg(err));
        }
    }

    function closeDialog(): void {
        try {
            if (Dialog && typeof Dialog.Close === "function") Dialog.Close();
        } catch (_err) {
            // ignore
        }
    }

    // ── Preset / target / filter / polarity actions ─────────────────────────────

    function setPreset(name: unknown): PresetName {
        const canonical = normalizePreset(name);
        if (!canonical) return currentPreset();
        const def = PRESET_DEFS[canonical];
        setIfChanged(presetStore, canonical);
        setIfChanged(intensityStore, def.intensity);
        setIfChanged(speedStore, def.speed);
        setIfChanged(edgeStore, def.edge);
        setIfChanged(dotsStore, def.dots);
        setIfChanged(railStore, def.rail);
        if (canonical !== "OFF") ensureTargetForShader();
        applyShaderState();
        return canonical;
    }

    function pickPreset(name: unknown, opts?: { announce?: boolean }): PresetName {
        const picked = setPreset(name);
        if (!opts || opts.announce !== false) {
            playCue("KEY_PRINT_01");
            toast(
                "PRINTSTREAM // PEARLESCENT_6",
                "Preset → " + picked + (picked === "OFF" ? " · shader detached" : " · target " + TARGET_LABELS[effectiveTarget()]),
                { icon: "printstream-ui:prism", duration: 2 }
            );
        }
        return picked;
    }

    function cyclePreset(opts?: { announce?: boolean }): PresetName {
        const idx = PRESET_ORDER.indexOf(currentPreset());
        const next = PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
        return pickPreset(next, opts);
    }

    function selectTarget(id: unknown): void {
        const target = normalizeTarget(id);
        if (!target) return;
        setIfChanged(targetStore, target);
        if (target !== "off" && currentPreset() === "OFF") {
            setPreset("PEARL_SUBTLE");
        } else {
            applyShaderState();
        }
    }

    function pickTarget(id: unknown): void {
        const target = normalizeTarget(id);
        if (!target) return;
        selectTarget(target);
        playCue("KEY_PRINT_01");
        toast(
            "PRINTSTREAM // SHADER TARGET",
            target === "off" ? "Target → OFF" : "Target → " + TARGET_LABELS[target] + " · " + currentPreset(),
            { icon: "printstream-ui:prism", duration: 1.8 }
        );
    }

    function selectFilter(id: unknown): void {
        const filter = normalizeFilter(id);
        if (!filter) return;
        setIfChanged(filterStore, filter);
        if (filter !== "none" && (normalizeTarget(targetStore.Get()) || "timeline") === "off") {
            setIfChanged(targetStore, "timeline");
        }
        applyShaderState();
    }

    function pickFilter(id: unknown): void {
        const filter = normalizeFilter(id);
        if (!filter) return;
        selectFilter(filter);
        const def = FILTER_DEFS[filter];
        toast("PRINTSTREAM // COLORMATRIX", "Filter → " + def.label + " · " + def.detail, { icon: "printstream-ui:dot-matrix", duration: 2 });
    }

    function setParam(key: ParamKey, value: number): void {
        if (!Object.prototype.hasOwnProperty.call(PARAM_STORES, key)) return;
        const def = PARAM_DEFS.filter(function (d: ParamDef): boolean {
            return d.key === key;
        })[0];
        if (!def) return;
        const v = clamp(numOr(value, def.fallback), def.min, def.max);
        // Touching a slider while the shader is OFF re-arms it on the current target.
        if (currentPreset() === "OFF") {
            setIfChanged(presetStore, "PEARL_SUBTLE");
            ensureTargetForShader();
        }
        setIfChanged(PARAM_STORES[key], v);
        applyShaderState();
    }

    function setScheme(scheme: unknown, opts?: { sound?: boolean; announce?: boolean }): boolean {
        const s = normalizeScheme(scheme);
        if (!s) return false;
        try {
            if (!Theme || typeof Theme.SetScheme !== "function") return false;
            Theme.SetScheme(s);
        } catch (err) {
            console.warn("[printstream-ui] Theme.SetScheme failed: " + errMsg(err));
            return false;
        }
        const darkNow = s === "system" ? isDark() : s === "dark";
        if (!opts || opts.sound !== false) playCue(darkNow ? "KEY_PRINT_01" : "LATCH_OK");
        if (!opts || opts.announce !== false) {
            toast("PRINTSTREAM // POLARITY", (darkNow ? "BLACK_0" : "WHITE_1") + " // " + s.toUpperCase(), {
                icon: "printstream-ui:prism",
                duration: 2,
            });
        }
        return true;
    }

    function flipPolarity(): boolean {
        return setScheme(isDark() ? "light" : "dark");
    }

    // ── Holo plate preview uniforms (hover-driven tilt, 30 fps while hovered) ───

    const holoState = { px: 0.5, py: 0.5, intensity: 0.9, speed: 0.72, hovered: false, loop: false, startAt: 0 };

    // holo_plate.wgsl params: 0 pointerX · 1 pointerY · 2 darkMode · 3 intensity · 4 speed.
    function holoUniformValues(): number[] {
        return [clamp01(holoState.px), clamp01(holoState.py), isDark() ? 1 : 0, holoState.intensity, holoState.speed];
    }

    function pushHoloUniforms(): void {
        if (!uniformIds.holo || !Shaders || typeof Shaders.SetUniforms !== "function") return;
        try {
            Shaders.SetUniforms(uniformIds.holo, holoUniformValues());
        } catch (_err) {
            // preview only
        }
    }

    function setHoloHover(entered: boolean): void {
        holoState.hovered = !!entered;
        if (entered) startHoloLoop();
        changed.Fire();
    }

    function startHoloLoop(): void {
        if (holoState.loop || disposed || typeof task === "undefined" || typeof task.spawn !== "function") return;
        holoState.loop = true;
        holoState.startAt = Date.now();
        task.spawn(async function (): Promise<void> {
            try {
                while (!disposed && holoState.hovered) {
                    const t = (Date.now() - holoState.startAt) / 1000;
                    holoState.px = 0.5 + Math.cos(t * 1.55) * 0.34;
                    holoState.py = 0.5 + Math.sin(t * 2.05) * 0.28;
                    pushHoloUniforms();
                    await task.wait(0.033);
                }
            } finally {
                holoState.loop = false;
                holoState.px = 0.5;
                holoState.py = 0.5;
                pushHoloUniforms();
            }
        });
    }

    // ── Audio synth pad ──────────────────────────────────────────────────────────

    const wavCache: Partial<Record<CueName, Uint8Array>> = {};
    let lastCue: LastCueState | null = null;

    function cueBytes(name: CueName): Uint8Array {
        let cached = wavCache[name];
        if (!cached) {
            cached = synthesizeCue(name);
            wavCache[name] = cached;
        }
        return cached;
    }

    function audioEnabled(): boolean {
        return boolOr(audioStore.Get(), true);
    }

    function playCue(rawName: unknown): boolean {
        const name = normalizeCue(rawName);
        if (!name) return false;
        const bytes = cueBytes(name);
        if (!bytes || bytes.length === 0) return false;
        if (!audioEnabled()) {
            lastCue = { name: name, ok: false, muted: true, pending: false, at: Date.now() };
            changed.Fire();
            return false;
        }
        if (!Audio || typeof Audio.PlayBytesAsync !== "function") {
            lastCue = { name: name, ok: false, muted: false, pending: false, at: Date.now() };
            changed.Fire();
            return false;
        }
        lastCue = { name: name, ok: true, muted: false, pending: true, at: Date.now() };
        changed.Fire();
        try {
            const pending = Audio.PlayBytesAsync(bytes, WAV_MIME);
            if (pending && typeof pending.then === "function") {
                pending
                    .then(function (ok: boolean): void {
                        if (disposed) return;
                        lastCue = { name: name, ok: !!ok, muted: false, pending: false, at: Date.now() };
                        changed.Fire();
                    })
                    .catch(function (): void {
                        if (disposed) return;
                        lastCue = { name: name, ok: false, muted: false, pending: false, at: Date.now() };
                        changed.Fire();
                    });
            } else if (lastCue && lastCue.name === name) {
                lastCue.pending = false;
                changed.Fire();
            }
            return true;
        } catch (_err) {
            lastCue = { name: name, ok: false, muted: false, pending: false, at: Date.now() };
            changed.Fire();
            return false;
        }
    }

    function lastCueLine(): string {
        if (!lastCue) return "LAST CUE // — · tap a pad to synthesize and play";
        const state = lastCue.muted ? "MUTED" : lastCue.pending ? "PLAYING" : lastCue.ok ? "PLAYED" : "FAILED";
        return "LAST CUE // " + lastCue.name + " · " + state;
    }

    function copyText(text: string, title?: string, description?: string): void {
        try {
            if (System && typeof System.CopyText === "function") System.CopyText(text);
        } catch (err) {
            toast("PRINTSTREAM // CLIPBOARD", "Copy failed: " + errMsg(err), { variant: "error" });
            return;
        }
        toast(title || "PRINTSTREAM // COPIED", description || "", { variant: "success", duration: 2.2 });
        playCue("LATCH_OK");
    }

    // ── Scene state: hover, surface, lab, limits, rpc, hud, embed ───────────────

    const hoverState = { x: 0.5, y: 0.5 };
    let surfaceImage: ImageId | null = null;
    let surfacePhase = 0;
    let surfaceFrame = 0;
    let surfaceAuto = !reducedMotion();
    let surfaceLoop = false;
    let surfaceError = "";
    let labTab: LabTabId = "gpu";
    let labRenderActive = false;
    let tokenListOpen = true;
    const limitsSort: { key: string; dir: "asc" | "desc" } = { key: "", dir: "asc" };
    let limitsSelectedId = "themes";
    let limitsHoverIndex = -1;

    const rpcState: RpcState = { status: "idle", label: "STANDBY", detail: "No RPC call yet — press RPC PING.", at: 0 };
    let rpcInFlight = false;

    let hudRegistered = false;

    let embedId: string | null = null;
    let embedState: "idle" | "loading" | "ready" | "error" | "unavailable" = "idle";
    let embedError = "";
    let embedPending = false;
    let embedCssKey: string | null = null;
    let embedLast: { action: string; value: string; at: number } | null = null;

    function routedSession(): Session | null {
        try {
            if (Sessions && typeof Sessions.Routed === "function") return Sessions.Routed() || null;
        } catch (_err) {
            // ignore
        }
        return null;
    }

    function activeDirectory(): string {
        const s = routedSession();
        if (s && typeof s.directory === "string" && s.directory.length) return s.directory;
        try {
            if (Composer && typeof Composer.Directory === "function") {
                const d = Composer.Directory();
                if (typeof d === "string" && d.length) return d;
            }
        } catch (_err) {
            // ignore
        }
        try {
            if (App && typeof App.Route === "function") {
                const r = App.Route();
                if (r && typeof r.directory === "string" && r.directory.length) return r.directory;
            }
        } catch (_err) {
            // ignore
        }
        return "";
    }

    function panelStateIsOpen(): boolean {
        try {
            if (Layout && typeof Layout.PanelState === "function") {
                const st = Layout.PanelState("lab");
                return st === "visible" || st === "selected";
            }
        } catch (_err) {
            // ignore
        }
        return false;
    }

    // ── Procedural RGBA framebuffer (ui.surface) ────────────────────────────────

    function pushSurfaceFrame(silent?: boolean): boolean {
        if (!surfaceImage || !Images || typeof Images.UpdateRgba !== "function") return false;
        try {
            const rgba = renderInterferenceRgba(SURF_W, SURF_H, surfacePhase, isDark());
            const ok = Images.UpdateRgba(surfaceImage, rgba, SURF_W, SURF_H);
            if (ok !== false) surfaceFrame++;
            if (!silent) surfaceTick.Fire();
            return ok !== false;
        } catch (err) {
            surfaceError = errMsg(err);
            return false;
        }
    }

    function ensureSurface(force?: boolean): ImageId | null {
        if (surfaceImage || disposed) return surfaceImage;
        // A refused surface is retried only on explicit activation (tab switch, click), not every render.
        if (surfaceError && force !== true) return null;
        if (!Images || typeof Images.CreateSurface !== "function") {
            surfaceError = "Images service unavailable";
            return null;
        }
        try {
            const img = Images.CreateSurface(SURF_W, SURF_H);
            if (!img) {
                surfaceError = "Images.CreateSurface refused";
                return null;
            }
            surfaceImage = img;
            pushSurfaceFrame(true);
        } catch (err) {
            surfaceError = errMsg(err);
            surfaceImage = null;
        }
        return surfaceImage;
    }

    function startSurfaceLoop(): void {
        if (surfaceLoop || disposed || !surfaceImage || typeof task === "undefined" || typeof task.spawn !== "function") return;
        surfaceLoop = true;
        task.spawn(async function (): Promise<void> {
            try {
                while (!disposed && surfaceAuto && labTab === "vector" && labRenderActive && panelStateIsOpen()) {
                    surfacePhase += 0.085 + readParam("speed") * 0.05;
                    pushSurfaceFrame(false);
                    await task.wait(0.08);
                }
            } finally {
                surfaceLoop = false;
            }
        });
    }

    function stepSurface(delta?: number): void {
        ensureSurface(true);
        surfacePhase += typeof delta === "number" && Number.isFinite(delta) ? delta : 0.35;
        pushSurfaceFrame(false);
        changed.Fire();
    }

    function toggleSurfaceAuto(): void {
        surfaceAuto = !surfaceAuto;
        if (surfaceAuto) {
            ensureSurface(true);
            startSurfaceLoop();
        }
        changed.Fire();
    }

    function handleCanvasPointer(ev: UiEvent): void {
        if (!ev) return;
        let nx = ev.nx;
        let ny = ev.ny;
        if (typeof nx !== "number" && typeof ev.x === "number" && ev.width) nx = ev.x / ev.width;
        if (typeof ny !== "number" && typeof ev.y === "number" && ev.height) ny = ev.y / ev.height;
        if (typeof nx !== "number" || !Number.isFinite(nx)) return;
        const qx = Math.round(clamp01(nx) * 100) / 100;
        const qy = Math.round(clamp01(typeof ny === "number" && Number.isFinite(ny) ? ny : 0.5) * 100) / 100;
        if (qx !== hoverState.x || qy !== hoverState.y) {
            hoverState.x = qx;
            hoverState.y = qy;
            changed.Fire();
        }
    }

    function advanceSurfaceFromPointer(ev: UiEvent): void {
        const nx = ev && typeof ev.nx === "number" && Number.isFinite(ev.nx) ? clamp01(ev.nx) : 0.5;
        stepSurface(0.36 + nx * 0.4);
    }

    // ── Embed lifecycle (Embeds.CreateAsync + InsertCss + postMessage) ──────────

    function embedsAvailable(): boolean {
        try {
            return !!(Embeds && typeof Embeds.Available === "function" && Embeds.Available());
        } catch (_err) {
            return false;
        }
    }

    function injectEmbedCss(): string | null {
        if (!embedId || !Embeds || typeof Embeds.InsertCss !== "function") return null;
        try {
            const key = Embeds.InsertCss(embedId, EMBED_CSS);
            if (key) embedCssKey = key;
            return key || null;
        } catch (err) {
            embedError = errMsg(err);
            return null;
        }
    }

    function postEmbedState(extra?: Record<string, unknown>): boolean {
        if (!embedId || !Embeds || typeof Embeds.PostMessage !== "function") return false;
        try {
            const payload = Object.assign(
                {
                    type: "state",
                    dark: isDark(),
                    preset: currentPreset(),
                    target: effectiveTarget(),
                    filter: normalizeFilter(filterStore.Get()) || "none",
                    overlay: boolOr(overlayStore.Get(), false),
                    chrome: anyChromeVisible(),
                    audio: audioEnabled(),
                },
                extra || {}
            );
            return !!Embeds.PostMessage(embedId, payload);
        } catch (_err) {
            return false;
        }
    }

    function ensureEmbed(): void {
        if (embedId || embedPending || disposed) return;
        if (!embedsAvailable() || !Embeds || typeof Embeds.CreateAsync !== "function") {
            if (embedState !== "unavailable") {
                embedState = "unavailable";
                changed.Fire();
            }
            return;
        }
        embedPending = true;
        embedState = "loading";
        embedError = "";
        changed.Fire();
        const dark = isDark();
        const options: EmbedCreateOptions = {
            html: BUILD_EMBED_HTML(dark),
            css: EMBED_CSS,
            title: "PRNTSTRM // PROOF SHEET",
            width: EMBED_DEFAULT_WIDTH,
            height: EMBED_DEFAULT_HEIGHT,
            backgroundColor: dark ? PRINTSTREAM_COLORS.black0 : PRINTSTREAM_COLORS.white1,
        };
        let pending: Promise<string>;
        try {
            pending = Embeds.CreateAsync(options);
        } catch (err) {
            embedPending = false;
            embedState = "error";
            embedError = errMsg(err);
            changed.Fire();
            return;
        }
        Promise.resolve(pending)
            .then(function (id: string): void {
                embedPending = false;
                if (disposed) {
                    if (id && Embeds && typeof Embeds.Close === "function") {
                        try {
                            Embeds.Close(id);
                        } catch (_err) {
                            // ignore
                        }
                    }
                    return;
                }
                if (!id) {
                    embedState = "unavailable";
                    changed.Fire();
                    return;
                }
                embedId = id;
                embedState = "ready";
                // The CSS was passed at creation for a styled first paint; inject it again
                // through InsertCss (the escape hatch) so live stylesheets are exercised too.
                injectEmbedCss();
                postEmbedState({ type: "theme" });
                changed.Fire();
            })
            .catch(function (err: unknown): void {
                embedPending = false;
                embedState = "error";
                embedError = errMsg(err);
                changed.Fire();
            });
    }

    function reloadEmbed(): void {
        if (!embedId || !Embeds || typeof Embeds.Reload !== "function") return;
        try {
            Embeds.Reload(embedId);
            toast("PRINTSTREAM // EMBED", "Reloading proof sheet…", { icon: "printstream-ui:dot-matrix", duration: 1.6 });
        } catch (err) {
            toast("PRINTSTREAM // EMBED", "Reload failed: " + errMsg(err), { variant: "error" });
        }
    }

    function reapplyEmbedCss(): void {
        if (!embedId) return;
        try {
            if (embedCssKey && Embeds && typeof Embeds.RemoveCss === "function") Embeds.RemoveCss(embedId, embedCssKey);
        } catch (_err) {
            // ignore stale key
        }
        embedCssKey = null;
        const key = injectEmbedCss();
        if (key) {
            toast("PRINTSTREAM // INSERTCSS", "Re-injected " + EMBED_CSS.length + " bytes of CSS into the embed.", {
                variant: "success",
                duration: 2.2,
            });
            playCue("LATCH_OK");
        }
        changed.Fire();
    }

    function handleEmbedPayload(payload: unknown): void {
        if (!payload || typeof payload !== "object") return;
        const p = payload as { action?: unknown; type?: unknown; value?: unknown };
        const action = String(p.action || p.type || "");
        const value = p.value != null ? String(p.value) : "";
        if (!action) return;
        embedLast = { action: action, value: value, at: Date.now() };
        if (action === EMBED_ACTIONS.polarity) {
            flipPolarity();
            postEmbedState({ type: "ack", action: action });
        } else if (action === EMBED_ACTIONS.cycleShader) {
            const name = cyclePreset();
            postEmbedState({ type: "ack", action: action, preset: name });
        } else if (action === "preset.set") {
            const name = pickPreset(value);
            postEmbedState({ type: "ack", action: action, preset: name });
        } else if (action === EMBED_ACTIONS.playChime) {
            const cue = normalizeCue(value || "PEARLESCENT_6") || "PEARLESCENT_6";
            playCue(cue);
            postEmbedState({ type: "ack", action: action, value: cue });
        } else if (action === EMBED_ACTIONS.openLab) {
            openLab();
            postEmbedState({ type: "ack", action: action });
        } else if (action === "overlay.flip") {
            overlayStore.Set(!boolOr(overlayStore.Get(), false));
            postEmbedState({ type: "ack", action: action });
        }
        changed.Fire();
    }

    // ── HUD window ───────────────────────────────────────────────────────────────

    function hudIsOpen(): boolean {
        try {
            if (hudRegistered && Windows && typeof Windows.IsOpen === "function") return !!Windows.IsOpen("hud");
        } catch (_err) {
            // ignore
        }
        return false;
    }

    function openHud(): boolean {
        if (!hudRegistered || !Windows || typeof Windows.Open !== "function") {
            toast("PRINTSTREAM // HUD", "The tactical HUD is desktop-only on this host.", { icon: "printstream-ui:crosshair", duration: 2 });
            return false;
        }
        try {
            Windows.Open("hud", { title: "PRNTSTRM // HUD", width: HUD_W, height: HUD_H, alwaysOnTop: true });
            changed.Fire();
            return true;
        } catch (err) {
            toast("PRINTSTREAM // HUD", "Could not open HUD: " + errMsg(err), { variant: "error" });
            return false;
        }
    }

    function closeHud(): void {
        if (hudRegistered && Windows && typeof Windows.Close === "function") {
            try {
                Windows.Close("hud");
            } catch (_err) {
                // ignore
            }
        }
        changed.Fire();
    }

    function toggleHud(): boolean {
        const open = !hudIsOpen();
        if (open) openHud();
        else closeHud();
        return open;
    }

    // ── RPC ping ─────────────────────────────────────────────────────────────────

    function rpcToneVariant(): BadgeVariant {
        if (rpcState.status === "ok") return "success";
        if (rpcState.status === "error") return "danger";
        if (rpcState.status === "pending") return "warning";
        return "neutral";
    }

    function rpcTone(): Tone | undefined {
        if (rpcState.status === "ok") return "success";
        if (rpcState.status === "error") return "danger";
        if (rpcState.status === "pending") return "warning";
        return undefined;
    }

    function runPing(manual: boolean): void {
        if (rpcInFlight) return;
        if (!Server || typeof Server.RpcAsync !== "function") {
            rpcState.status = "error";
            rpcState.label = "UNAVAILABLE";
            rpcState.detail = "Server service unavailable on this host.";
            rpcState.at = Date.now();
            changed.Fire();
            if (manual) toast("PRINTSTREAM // RPC", rpcState.detail, { variant: "error" });
            return;
        }
        let live = true;
        try {
            live = typeof Server.IsLive === "function" ? !!Server.IsLive() : true;
        } catch (_err) {
            live = false;
        }
        if (!live && !manual) {
            rpcState.status = "idle";
            rpcState.label = "OFFLINE";
            rpcState.detail = "Server is not live in this window.";
            rpcState.at = Date.now();
            changed.Fire();
            return;
        }
        rpcInFlight = true;
        rpcState.status = "pending";
        rpcState.label = "PING…";
        rpcState.detail = 'RpcAsync("printstream", "getState", {}) in flight…';
        changed.Fire();
        let pending: Promise<ServerResponse<unknown>>;
        try {
            const dir = activeDirectory();
            const rpcOpts: ServerRequestOptions | undefined = dir ? { directory: dir } : undefined;
            pending = Server.RpcAsync("printstream", "getState", {}, rpcOpts);
        } catch (err) {
            rpcInFlight = false;
            rpcState.status = "error";
            rpcState.label = "ERR";
            rpcState.detail = shortText(errMsg(err), 160);
            rpcState.at = Date.now();
            changed.Fire();
            if (manual) toast("PRINTSTREAM // RPC printstream.getState", rpcState.detail, { variant: "error", icon: "printstream-ui:barcode", duration: 3 });
            return;
        }
        Promise.resolve(pending)
            .then(function (res: ServerResponse<unknown>): void {
                rpcInFlight = false;
                if (disposed) return;
                rpcState.at = Date.now();
                if (res && res.ok) {
                    rpcState.status = "ok";
                    rpcState.label = "OK " + (res.status != null ? res.status : 200);
                    let body = "";
                    try {
                        body = res.json != null ? JSON.stringify(res.json) : res.text || "";
                    } catch (_err) {
                        body = "";
                    }
                    rpcState.detail = body ? shortText(body, 160) : "OK (empty response)";
                } else {
                    rpcState.status = "error";
                    rpcState.label = "ERR " + (res && res.status != null ? res.status : "?");
                    const why = res && (res.error || res.text) ? String(res.error || res.text) : "RPC method printstream.getState did not answer ok.";
                    rpcState.detail = shortText(why, 160);
                }
                changed.Fire();
                if (manual) {
                    toast("PRINTSTREAM // RPC printstream.getState", rpcState.label + " — " + rpcState.detail, {
                        variant: rpcState.status === "ok" ? "success" : "error",
                        icon: "printstream-ui:barcode",
                        duration: 3,
                    });
                }
            })
            .catch(function (err: unknown): void {
                rpcInFlight = false;
                if (disposed) return;
                rpcState.status = "error";
                rpcState.label = "ERR";
                rpcState.detail = shortText(errMsg(err), 160);
                rpcState.at = Date.now();
                changed.Fire();
                if (manual) {
                    toast("PRINTSTREAM // RPC printstream.getState", rpcState.detail, {
                        variant: "error",
                        icon: "printstream-ui:barcode",
                        duration: 3,
                    });
                }
            });
    }

    // ── Lab navigation ───────────────────────────────────────────────────────────

    function setLabTab(id: unknown): void {
        const tab = normalizeTab(id);
        if (!tab) return;
        const next = tab;
        if (labTab !== next) {
            labTab = next;
            changed.Fire();
        }
        if (next === "embed") ensureEmbed();
        if (next === "vector") {
            ensureSurface(true);
            if (surfaceAuto) startSurfaceLoop();
        }
    }

    function openLab(tabHint?: string): void {
        if (tabHint) {
            const t = normalizeTab(String(tabHint));
            if (t) labTab = t;
        }
        try {
            if (Layout && typeof Layout.OpenPanel === "function") Layout.OpenPanel("lab");
        } catch (err) {
            console.warn("[printstream-ui] Layout.OpenPanel failed: " + errMsg(err));
        }
        if (labTab === "embed") ensureEmbed();
        if (labTab === "vector") {
            ensureSurface(true);
            if (surfaceAuto) startSurfaceLoop();
        }
        changed.Fire();
    }

    function closeLab(): void {
        try {
            if (Layout && typeof Layout.ClosePanel === "function") Layout.ClosePanel("lab");
        } catch (_err) {
            // ignore
        }
        labRenderActive = false;
        changed.Fire();
    }

    function toggleLab(): void {
        try {
            if (Layout && typeof Layout.TogglePanel === "function") Layout.TogglePanel("lab");
        } catch (_err) {
            // ignore
        }
        if (labTab === "vector" && panelStateIsOpen()) {
            ensureSurface(true);
            if (surfaceAuto) startSurfaceLoop();
        }
        if (labTab === "embed") ensureEmbed();
        changed.Fire();
    }

    function openQuickDeck(anchorKey: string): void {
        try {
            if (Popover && typeof Popover.Toggle === "function" && anchorKey) {
                Popover.Toggle({
                    id: "quick-deck",
                    anchorKey: anchorKey,
                    triggerKey: anchorKey,
                    side: "bottom",
                    align: "end",
                    gap: 6,
                });
            }
        } catch (err) {
            console.warn("[printstream-ui] Popover.Toggle failed: " + errMsg(err));
        }
    }

    function toggleOverlayMarks(): void {
        const next = !boolOr(overlayStore.Get(), false);
        overlayStore.Set(next);
        toast("PRINTSTREAM // HUD", "Overlay registration marks " + (next ? "ON" : "OFF"), { icon: "printstream-ui:crosshair", duration: 1.8 });
    }

    // ── Actions (app half menubar bumps, embed postMessage) ─────────────────────

    const actionState = { lastStamp: "", at: 0, count: 0 };

    function dispatchAction(rawName: unknown, rawDetail?: unknown): void {
        const key = String(rawName || "").trim().toLowerCase();
        const detail = rawDetail != null ? String(rawDetail) : "";
        if (!key) return;
        actionState.at = Date.now();
        actionState.count++;
        if (key === "open-lab" || key === "lab.open" || key === "lab") {
            openLab(detail);
        } else if (key === "toggle-hud" || key === "hud.toggle" || key === "hud") {
            toggleHud();
        } else if (key === "cycle-shader" || key === "shader.cycle") {
            cyclePreset();
        } else if (key === "toggle-polarity") {
            // app.ts already called Theme.SetScheme(...) before bumping app-action; just chime + toast.
            const darkNow = isDark();
            playCue("LATCH_OK");
            toast("PRINTSTREAM // POLARITY", (darkNow ? "BLACK_0" : "WHITE_1") + " // " + schemePref().toUpperCase(), {
                icon: "printstream-ui:prism",
                duration: 1.8,
            });
        } else if (key === "polarity.flip" || key === "flip-polarity") {
            flipPolarity();
        } else if (key === "white1" || key === "set-light" || key === "light") {
            setScheme("light");
        } else if (key === "black0" || key === "set-dark" || key === "dark") {
            setScheme("dark");
        } else if (key === "system" || key === "set-system") {
            setScheme("system");
        } else if (key === "audio.cue" || key === "play-cue") {
            playCue(detail || "PEARLESCENT_6");
        } else if (key === "preset.set") {
            pickPreset(detail);
        } else if (key === "target.set") {
            pickTarget(detail);
        } else if (key === "overlay.flip" || key === "toggle-overlay") {
            toggleOverlayMarks();
        } else if (key === "quick-deck.open") {
            openQuickDeck(boolOr(chromeTopStore.Get(), true) ? "ps-top-preset-btn" : "ps-side-deck");
        } else if (key === "care.open") {
            openCareModal();
        }
    }

    function handleAppActionPayload(payload: unknown): void {
        if (!payload) return;
        let name: unknown = "";
        let detail: unknown = "";
        if (typeof payload === "string") {
            name = payload;
        } else if (typeof payload === "object") {
            const p = payload as AppActionPayload;
            name = p.action || p.id || p.type || "";
            detail = p.detail != null ? p.detail : p.value != null ? p.value : "";
        }
        if (!name) return;
        const stamp = stateStamp(payload);
        if (stamp && stamp === actionState.lastStamp) return;
        if (stamp) actionState.lastStamp = stamp;
        dispatchAction(name, detail);
    }

    // ── MCP control tool + state snapshot ───────────────────────────────────────

    function stateSnapshot(): StateSnapshot {
        const info = themeInfo();
        const storedTarget = normalizeTarget(targetStore.Get()) || "timeline";
        return {
            plugin: PLUGIN_ID,
            version: PLUGIN_VERSION,
            polarity: isDark() ? "BLACK_0" : "WHITE_1",
            dark: isDark(),
            scheme: schemePref(),
            theme: info && info.id ? info.id : "",
            preset: currentPreset(),
            target: effectiveTarget(),
            storedTarget: storedTarget,
            filter: normalizeFilter(filterStore.Get()) || "none",
            params: {
                intensity: readParam("intensity"),
                speed: readParam("speed"),
                edge: readParam("edge"),
                dots: readParam("dots"),
                rail: readParam("rail"),
            },
            shaders: {
                available: shadersAvailable,
                pearlescent: shaderIds.pearl,
                holo: shaderIds.holo,
                uniforms: { pearlescent: uniformIds.pearl, holo: uniformIds.holo },
                shaderAttached: appliedShaderKey !== "off" && appliedShaderKey !== "",
                filterAttached: appliedFilterKey !== "off" && appliedFilterKey !== "",
            },
            hudOpen: hudIsOpen(),
            overlayMarks: boolOr(overlayStore.Get(), false),
            chromeVisible: anyChromeVisible(),
            chromeTop: boolOr(chromeTopStore.Get(), true),
            chromeBottom: boolOr(chromeBottomStore.Get(), true),
            chromeExtras: boolOr(chromeExtrasStore.Get(), true),
            chromeSidebarFooter: boolOr(chromeSidebarFooterStore.Get(), true),
            audioEnabled: audioEnabled(),
            lastCue: lastCue ? lastCue.name : "",
            labTab: labTab,
            embed: { state: embedId ? "ready" : embedState, id: embedId || "" },
            rpc: { status: rpcState.status, label: rpcState.label, detail: rpcState.detail },
        };
    }

    function mcpControl(rawArgs: McpControlArgs | null | undefined): McpControlResult {
        const args: McpControlArgs = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
        let action = typeof args.action === "string" ? args.action.trim().toLowerCase() : "";
        if (!action) {
            if (typeof args.polarity === "string") action = "set-polarity";
            else if (typeof args.preset === "string") action = "set-preset";
            else if (typeof args.target === "string") action = "set-target";
            else if (typeof args.filter === "string") action = "set-filter";
            else if (typeof args.cue === "string") action = "play-cue";
            else if (typeof args.enabled === "boolean") action = "toggle-overlay";
            else action = "get-state";
        }
        let ok = true;
        let detail = "";
        if (action === "set-polarity") {
            const s = normalizeScheme(args.polarity);
            if (!s) {
                ok = false;
                detail = "polarity must be light, dark or system";
            } else {
                setScheme(s, { sound: false, announce: false });
                detail = "polarity → " + s;
            }
        } else if (action === "set-preset") {
            const p = normalizePreset(args.preset);
            if (!p) {
                ok = false;
                detail = "unknown preset: " + String(args.preset);
            } else {
                setPreset(p);
                detail = "preset → " + p + " · target " + TARGET_LABELS[effectiveTarget()];
            }
        } else if (action === "set-target") {
            const t = normalizeTarget(args.target);
            if (!t) {
                ok = false;
                detail = "unknown target: " + String(args.target);
            } else {
                selectTarget(t);
                detail = "target → " + TARGET_LABELS[effectiveTarget()];
            }
        } else if (action === "set-filter") {
            const f = normalizeFilter(args.filter);
            if (!f) {
                ok = false;
                detail = "unknown filter: " + String(args.filter);
            } else {
                selectFilter(f);
                detail = "filter → " + FILTER_DEFS[f].label;
            }
        } else if (action === "open-lab") {
            if (args.tab != null) {
                const tab = normalizeTab(String(args.tab));
                if (!tab) {
                    ok = false;
                    detail = "unknown tab: " + String(args.tab);
                } else {
                    labTab = tab;
                    openLab();
                    detail = "lab opened · tab " + labTab;
                }
            } else {
                openLab();
                detail = "lab opened · tab " + labTab;
            }
        } else if (action === "toggle-hud") {
            const open = toggleHud();
            ok = hudRegistered;
            detail = hudRegistered ? "hud " + (open ? "opened" : "closed") : "hud unavailable on this host";
        } else if (action === "toggle-overlay") {
            const next = typeof args.enabled === "boolean" ? args.enabled : !boolOr(overlayStore.Get(), false);
            overlayStore.Set(next);
            detail = "overlay marks " + (next ? "on" : "off");
        } else if (action === "play-cue") {
            const cue = normalizeCue(args.cue || "PEARLESCENT_6");
            if (!cue) {
                ok = false;
                detail = "unknown cue: " + String(args.cue);
            } else {
                playCue(cue);
                detail = "cue " + cue + (audioEnabled() ? "" : " (muted)");
            }
        } else if (action === "get-state") {
            detail = "state snapshot";
        } else {
            ok = false;
            detail = "unknown action: " + action;
        }
        return Object.assign({ ok: ok, action: action, detail: detail }, stateSnapshot());
    }

    // ── Memo versions ────────────────────────────────────────────────────────────

    function coreVersion(view: View, extra?: string): string {
        const info = themeInfo();
        return [
            changed.Version(),
            view.dark ? "d" : "l",
            info && info.id ? info.id : "",
            info && info.scheme ? info.scheme : "",
            extra || "",
        ].join("|");
    }

    function sessionStamp(session: Session | null): string {
        if (!session) return "none";
        return [
            session.id,
            session.version,
            session.title || "",
            session.cost,
            session.busy ? 1 : 0,
            session.modelId || "",
            session.providerId || "",
        ].join(":");
    }

    // ── Small UI style helpers ───────────────────────────────────────────────────

    function xxTag(size?: number): UiNode {
        return ui.box({ px: 5, py: 2, radius: 2, fill: "accent" }, [
            ui.text("XX", { size: size || 9, mono: true, weight: "bold", color: "text-on-accent", tracking: 0.6 }),
        ]);
    }

    function prismHairline(key: string): UiNode {
        return ui.box({ key: key, w: "full", h: 2, gradient: PRISM_STOPS, angle: 90 });
    }

    function label(text: string): UiNode {
        return ui.text(text, { size: 10, mono: true, weight: "semibold", color: "text-weak", tracking: 0.7 });
    }

    function card(key: string, children: (UiNode | string | number | null | undefined | false)[], extra?: UiBoxProps): UiNode {
        return ui.col(
            Object.assign(
                {
                    key: key,
                    w: "full",
                    gap: 8,
                    pad: 10,
                    fill: "surface-1" as SemanticToken,
                    border: "border-base" as SemanticToken,
                    borderWidth: 1,
                    radius: 8,
                } as UiBoxProps,
                extra || {}
            ),
            children
        );
    }

    function sectionHead(index: string, title: string, badgeText?: string, badgeVariant?: BadgeVariant): UiNode {
        return ui.row({ w: "full", align: "center", gap: 6 }, [
            ui.text(index, { size: 9, mono: true, weight: "bold", color: "text-weaker", tracking: 0.8 }),
            ui.text(title, { size: 11, mono: true, weight: "bold", color: "text-strong", tracking: 0.6, grow: 1, shrink: true, truncate: true }),
            badgeText ? ui.badge({ text: badgeText, variant: badgeVariant || "neutral", mono: true, shrink: false }) : false,
        ]);
    }

    function shaderStatusInfo(id: string | null): { text: string; variant: BadgeVariant; detail: string } {
        if (!id) return { text: "UNAVAILABLE", variant: "neutral", detail: "WGSL Load returned null (wasm32 or shaders capability missing)." };
        let st: ShaderStatus = "missing";
        try {
            st = Shaders && typeof Shaders.Status === "function" ? Shaders.Status(id) : "missing";
        } catch (_err) {
            st = "missing";
        }
        if (st === "ready") return { text: "READY", variant: "success", detail: "Pipeline compiled — live on the GPU." };
        if (st === "pending") return { text: "COMPILING", variant: "warning", detail: "Pipeline is compiling asynchronously; children render unshaded meanwhile." };
        if (st === "failed") return { text: "FAILED", variant: "danger", detail: "WGSL compilation failed on this GPU." };
        return { text: "MISSING", variant: "neutral", detail: "Shader source is missing from the plugin bundle." };
    }

    function switchRow(key: string, text: string, checked: boolean, onChange: UiHandler): UiNode {
        return ui.row({ key: key + "-row", w: "full", align: "center", justify: "between", gap: 8 }, [
            ui.text(text, { size: 11, color: "text-base", grow: 1 }),
            ui.switch({ key: key, checked: !!checked, onChange: onChange }),
        ]);
    }

    // ── Reusable shader controls (GPU tab + settings page) ──────────────────────

    function presetButtonGrid(prefix: string, preset: PresetName, cols?: number): UiNode {
        return ui.box(
            { w: "full", cols: cols || 2, gap: 5 },
            PRESET_ORDER.map(function (name: PresetName): UiNode {
                return ui.button({
                    key: prefix + "-preset-" + name,
                    w: "full",
                    text: name,
                    size: "small",
                    variant: preset === name ? "primary" : "outline",
                    onPress: function (): void {
                        pickPreset(name);
                    },
                });
            })
        );
    }

    function targetSegmented(key: string): UiNode {
        return ui.segmented({
            key: key,
            items: TARGET_ITEMS,
            value: effectiveTarget(),
            onChange: function (ev: UiEvent): void {
                pickTarget(ev && ev.value);
            },
        });
    }

    function filterSelect(key: string): UiNode {
        return ui.select({
            key: key,
            w: "full",
            value: normalizeFilter(filterStore.Get()) || "none",
            options: FILTER_OPTIONS,
            onChange: function (ev: UiEvent): void {
                pickFilter(ev && ev.value);
            },
        });
    }

    function paramSliders(view: View, prefix: string): UiNode[] {
        return PARAM_DEFS.map(function (def: ParamDef): UiNode {
            return ui.col({ key: prefix + "-sl-wrap-" + def.key, w: "full", gap: 3 }, [
                ui.row({ w: "full", align: "center", justify: "between", gap: 6 }, [
                    label(def.label),
                    ui.text(readParam(def.key).toFixed(2), { size: 9, mono: true, color: "text-weaker", tabular: true }),
                ]),
                ui.slider({
                    key: prefix + "-sl-" + def.key,
                    value: readParam(def.key),
                    min: def.min,
                    max: def.max,
                    step: def.step,
                    showValue: false,
                    onChange: view.Handler(function (ev: UiEvent): void {
                        const v = ev && typeof ev.numberValue === "number" ? ev.numberValue : Number(ev && ev.value);
                        if (Number.isFinite(v)) setParam(def.key, v);
                    }),
                }),
            ]);
        });
    }

    // ── Top strip (window.top) ────────────────────────────────────────────────────

    function renderTopStrip(view: View, props: WindowEdgeSlotProps): UiNode | null {
        const dark = view.dark;
        const showTop = boolOr(chromeTopStore.Get(), true);
        const preset = currentPreset();
        const target = effectiveTarget();
        const labOpen = panelStateIsOpen();
        const hudOpen = hudIsOpen();
        const width = numOr(props && props.width, 960);
        const version = coreVersion(view, [showTop ? 1 : 0, preset, target, labOpen ? 1 : 0, hudOpen ? 1 : 0, Math.round(width / 40)].join(":"));
        return view.Memo("ps-top", version, function (): UiNode | null {
            if (!showTop) return null;
            const compact = width < 780;
            const children: UiNode[] = [
                ui.box({ key: "ps-top-mark", px: 5, py: 2, radius: 2, fill: "accent" }, [
                    ui.text("XX", { size: 9, mono: true, weight: "bold", color: "text-on-accent", tracking: 0.6 }),
                ]),
                ui.text("PRNTSTRM // 01", { size: 11, mono: true, weight: "bold", color: "text-strong", tracking: 0.5 }),
            ];
            if (!compact) {
                children.push(ui.text("PEARL_6", { size: 9, mono: true, color: "text-weaker", tracking: 1.2 }));
                children.push(ui.box({ w: 6, h: 6, radius: 3, fill: preset === "OFF" ? "text-weaker" : "status-success" }));
                children.push(
                    ui.text((preset === "OFF" ? "SHADER OFF" : "SHADER " + PRESET_SHORT[preset]) + " // " + TARGET_LABELS[target], {
                        size: 9,
                        mono: true,
                        color: "text-weak",
                        tracking: 0.4,
                        truncate: true,
                    })
                );
            }
            children.push(ui.spacer());
            children.push(
                ui.button({
                    key: "ps-top-polarity",
                    text: dark ? "BLACK_0" : "WHITE_1",
                    icon: "appearance",
                    size: "small",
                    variant: "outline",
                    help: dark ? "Polarity BLACK_0 — flip to WHITE_1" : "Polarity WHITE_1 — flip to BLACK_0",
                    onPress: function (): void {
                        flipPolarity();
                    },
                })
            );
            children.push(
                ui.button({
                    key: "ps-top-preset-btn",
                    text: "PEARL // " + PRESET_SHORT[preset],
                    icon: "printstream-ui:prism",
                    size: "small",
                    variant: "ghost",
                    help: "PEARLESCENT_6 quick deck — presets, target, polarity",
                    onPress: function (): void {
                        openQuickDeck("ps-top-preset-btn");
                    },
                })
            );
            children.push(
                ui.button({
                    key: "ps-top-lab",
                    text: "LAB",
                    icon: "printstream-ui:xx-eyes",
                    size: "small",
                    variant: "ghost",
                    pressed: labOpen,
                    help: "Toggle the Printstream UI Lab panel",
                    onPress: function (): void {
                        toggleLab();
                    },
                })
            );
            children.push(
                ui.button({
                    key: "ps-top-hud",
                    text: "HUD",
                    icon: "printstream-ui:crosshair",
                    size: "small",
                    variant: "ghost",
                    pressed: hudOpen,
                    help: "Toggle the tactical HUD window",
                    onPress: function (): void {
                        toggleHud();
                    },
                })
            );
            children.push(
                ui.iconButton({
                    key: "ps-top-collapse",
                    icon: "collapse",
                    size: "small",
                    variant: "ghost",
                    help: "Hide top Printstream bar (keeps sidebar footer)",
                    label: "Hide top Printstream bar",
                    onPress: function (): void {
                        chromeTopStore.Set(false);
                        playCue("KEY_PRINT_01");
                    },
                })
            );
            return ui.col({ key: "ps-top", w: "full" }, [
                ui.row({ w: "full", h: 28, px: 10, gap: 7, align: "center", fill: "bg-weak" }, children),
                prismHairline("ps-top-rail"),
            ]);
        });
    }

    // ── Chassis footer (window.bottom) ───────────────────────────────────────────

    function renderBottom(view: View, props: WindowEdgeSlotProps): UiNode | null {
        const showBottom = boolOr(chromeBottomStore.Get(), true);
        const session = routedSession();
        const width = numOr(props && props.width, 960);
        const rpc = rpcState.status + "|" + rpcState.label;
        const version = coreVersion(view, [showBottom ? 1 : 0, width < 760 ? 1 : 0, rpc, sessionStamp(session)].join(":"));
        return view.Memo("ps-bottom", version, function (): UiNode | null {
            if (!showBottom) return null;
            const compact = width < 760;
            let sessionLine = "IDLE // NO ROUTED SESSION";
            if (session) {
                const title = shortText(session.title || session.id || "session", compact ? 14 : 24);
                const model = session.modelId ? shortText(session.modelId, 18) : "auto";
                sessionLine = "SESS // " + title + " · " + model + " · $" + fmtCost(session.cost) + (session.busy ? " · BUSY" : "");
            }
            const pillProps: UiPillProps = {
                key: "ps-bottom-rpc",
                text: "RPC // " + rpcState.label,
                pressed: rpcState.status === "ok",
                help: 'Server.RpcAsync("printstream", "getState", {}) — click to ping',
                onPress: function (): void {
                    runPing(true);
                },
            };
            const tone = rpcTone();
            if (tone) pillProps.tone = tone;
            const children: UiNode[] = [];
            if (!compact) {
                children.push(ui.text("WHITE_1; BLACK_1; PEARLESCENT_1;", { size: 9, mono: true, tracking: 0.8, color: "text-weaker" }));
                children.push(ui.spacer());
            }
            children.push(ui.text(sessionLine, { size: 9, mono: true, color: "text-weak", tabular: true, truncate: true, grow: compact ? 1 : 0, maxW: compact ? 220 : 360 }));
            children.push(ui.pill(pillProps));
            children.push(
                ui.button({
                    key: "ps-bottom-care",
                    text: compact ? "CARE;" : "HANDLE_WITH_CARE;",
                    icon: "printstream-ui:boxed-heart",
                    size: "small",
                    variant: "ghost",
                    help: "PRNTSTRM // SPEC & CONTROLS",
                    onPress: openCareModal,
                })
            );
            children.push(
                ui.iconButton({
                    key: "ps-bottom-collapse",
                    icon: "collapse",
                    size: "small",
                    variant: "ghost",
                    help: "Hide bottom Printstream bar (keeps sidebar footer)",
                    label: "Hide bottom Printstream bar",
                    onPress: function (): void {
                        chromeBottomStore.Set(false);
                        playCue("KEY_PRINT_01");
                    },
                })
            );
            return ui.row({ key: "ps-bottom", w: "full", h: 24, px: 10, gap: 8, align: "center", fill: "bg-weak" }, children);
        });
    }

    // ── Overlay crop marks (window.overlay) — only when overlay-marks is true ────

    function renderOverlay(view: View, props: WindowOverlaySlotProps): UiNode | null {
        const on = boolOr(overlayStore.Get(), false);
        const version = coreVersion(
            view,
            [on ? 1 : 0, numOr(props && props.width, 0), numOr(props && props.height, 0)].join(":")
        );
        return view.Memo("ps-overlay", version, function (): UiNode | null {
            if (!on) return null;
            function mark(corner: CornerPosition, color: Color, pin: UiPin): UiNode {
                return ui.canvas({
                    key: "ps-mark-" + corner,
                    w: 24,
                    h: 24,
                    viewBox: [28, 28],
                    pin: pin,
                    shapes: buildCornerMarkShapes(corner, color),
                    crisp: true,
                    opacity: 0.92,
                });
            }
            // Stretch across the overlay layer and pin the four marks to content corners; the
            // boxes carry no handlers or fills, so the centre of the window stays click-through.
            return ui.box({ key: "ps-overlay", pin: { left: 0, top: 0, right: 0, bottom: 0 } }, [
                mark("tl", PRISM_STOPS[0], { left: 8, top: 76 }),
                mark("tr", PRISM_STOPS[1], { right: 8, top: 76 }),
                mark("bl", PRISM_STOPS[5], { left: 8, bottom: 34 }),
                mark("br", PRISM_STOPS[2], { right: 8, bottom: 34 }),
            ]);
        });
    }

    // ── Sidebar header / footer ─────────────────────────────────────────────────

    function renderSidebarHeader(view: View): UiNode | null {
        const showExtras = boolOr(chromeExtrasStore.Get(), true);
        const preset = currentPreset();
        const version = coreVersion(view, [showExtras ? 1 : 0, preset].join(":"));
        return view.Memo("ps-side-head", version, function (): UiNode | null {
            if (!showExtras) return null;
            return ui.col({ key: "ps-side-head", w: "full" }, [
                ui.row({ w: "full", px: 10, py: 6, gap: 6, align: "center" }, [
                    ui.box({ px: 4, py: 1, radius: 2, fill: "accent" }, [
                        ui.text("XX", { size: 8, mono: true, weight: "bold", color: "text-on-accent", tracking: 0.5 }),
                    ]),
                    ui.text("XX // SESSIONS", { size: 9, mono: true, weight: "semibold", color: "text-weak", tracking: 1.1, grow: 1, truncate: true }),
                    ui.box({ w: 6, h: 6, radius: 3, fill: preset === "OFF" ? "text-weaker" : "status-success" }),
                ]),
                ui.box({ w: "full", h: 1, fill: "border-weak" }),
            ]);
        });
    }

    function renderSidebarFooter(view: View): UiNode | null {
        const dark = view.dark;
        const showFoot = boolOr(chromeSidebarFooterStore.Get(), true);
        const version = coreVersion(view, [showFoot ? 1 : 0, dark ? "d" : "l"].join(":"));
        return view.Memo("ps-side-foot", version, function (): UiNode | null {
            if (!showFoot) return null;
            return ui.col({ key: "ps-side-foot", w: "full", px: 10, py: 8, gap: 6 }, [
                ui.box({ w: "full", h: 1, fill: "border-weak" }),
                ui.row({ w: "full", align: "center", gap: 6 }, [
                    ui.canvas({
                        key: "ps-foot-barcode",
                        w: 60,
                        h: 14,
                        viewBox: [90, 16],
                        shapes: buildMiniBarcodeShapes(90, 16, dark ? PRINTSTREAM_COLORS.chalk1 : PRINTSTREAM_COLORS.black0),
                        crisp: true,
                        opacity: 0.85,
                    }),
                    ui.col({ gap: 1, grow: 1, minW: 0, shrink: true }, [
                        ui.text(FOOTER_VERSION, { size: 9, mono: true, weight: "semibold", color: "text-weak", tracking: 0.7, truncate: true }),
                        ui.text("PEARL_6 · " + CONTRACT_LABEL, { size: 8, mono: true, color: "text-weaker", truncate: true }),
                    ]),
                    ui.iconButton({
                        key: "ps-side-deck",
                        icon: "printstream-ui:prism",
                        size: "small",
                        variant: "ghost",
                        help: "Printstream Quick Deck — chrome toggles, shader presets & polarity",
                        label: "Open Printstream Quick Deck",
                        onPress: function (): void {
                            openQuickDeck("ps-side-deck");
                        },
                    }),
                    ui.iconButton({
                        key: "ps-side-lab",
                        icon: "printstream-ui:xx-eyes",
                        size: "small",
                        variant: "ghost",
                        help: "Open the Printstream UI Lab",
                        label: "Open Printstream Lab",
                        onPress: function (): void {
                            openLab();
                        },
                    }),
                ]),
            ]);
        });
    }

    // ── Composer rail (composer.before) ─────────────────────────────────────────

    function renderComposerBefore(view: View, props: ComposerBeforeSlotProps): UiNode | null {
        const showExtras = boolOr(chromeExtrasStore.Get(), true);
        const draft = !!(props && props.draft);
        const preset = currentPreset();
        const version = coreVersion(view, [showExtras ? 1 : 0, draft ? 1 : 0, preset].join(":"));
        return view.Memo("ps-composer-before", version, function (): UiNode | null {
            if (!showExtras) return null;
            return ui.col({ key: "ps-composer-before", w: "full", gap: 2, pb: 4 }, [
                prismHairline("ps-composer-rail"),
                ui.row({ w: "full", px: 4, align: "center", gap: 6 }, [
                    ui.text("/// _steady_aim;", { size: 9, mono: true, color: "text-weaker", tracking: 0.7 }),
                    ui.spacer(),
                    ui.text(draft ? "DRAFT // 01" : "PEARL // " + PRESET_SHORT[preset], { size: 9, mono: true, color: "text-weaker", tracking: 0.7 }),
                ]),
            ]);
        });
    }

    // ── Turn stamp (session.message.footer) ─────────────────────────────────────

    function renderMessageFooter(view: View, props: MessageFooterSlotProps): UiNode | null {
        const showExtras = boolOr(chromeExtrasStore.Get(), true);
        const p: Partial<MessageFooterSlotProps> = props || {};
        const inp = fmtInt(p.inputTokens);
        const out = fmtInt(p.outputTokens);
        const cost = fmtCost(p.cost);
        const steps = Math.max(0, Math.round(numOr(p.steps, 0)));
        const completed = !!p.completed;
        const version = coreVersion(view, [showExtras ? 1 : 0, inp, out, cost, steps, completed ? 1 : 0, p.messageId || ""].join(":"));
        return view.Memo("ps-turn-footer", version, function (): UiNode | null {
            if (!showExtras) return null;
            return ui.row({ key: "ps-turn", w: "full", px: 2, py: 2, gap: 7, align: "center", wrap: true }, [
                ui.box({ w: 8, h: 8, radius: 2, gradient: PRISM_STOPS, angle: 90 }),
                ui.text("PRNTSTRM // IN " + inp + " · OUT " + out + " · $" + cost + " · " + steps + " STEPS", {
                    size: 9,
                    mono: true,
                    color: "text-weaker",
                    tabular: true,
                    tracking: 0.2,
                }),
                !completed ? ui.badge({ text: "STREAMING", variant: "accent", mono: true }) : false,
            ]);
        });
    }

    // ── Quick deck popover ──────────────────────────────────────────────────────

    function renderQuickDeck(view: View): UiNode | null {
        const scheme = schemePref();
        const topOn = boolOr(chromeTopStore.Get(), true);
        const bottomOn = boolOr(chromeBottomStore.Get(), true);
        const extrasOn = boolOr(chromeExtrasStore.Get(), true);
        const footOn = boolOr(chromeSidebarFooterStore.Get(), true);
        const version = coreVersion(
            view,
            [
                "quick-deck",
                currentPreset(),
                effectiveTarget(),
                scheme,
                topOn ? 1 : 0,
                bottomOn ? 1 : 0,
                extrasOn ? 1 : 0,
                footOn ? 1 : 0,
            ].join(":")
        );
        return view.Memo("ps-quick-deck", version, function (): UiNode {
            const dark = view.dark;
            const preset = currentPreset();
            const target = effectiveTarget();
            const overlayOn = boolOr(overlayStore.Get(), false);
            const audioOn = audioEnabled();
            const filterId = normalizeFilter(filterStore.Get()) || "none";
            return ui.col({ key: "ps-quick-deck", w: "full", gap: 8, pad: 10 }, [
                ui.row({ w: "full", align: "center", gap: 6 }, [
                    xxTag(9),
                    ui.text("PEARL // QUICK DECK", { size: 11, mono: true, weight: "bold", color: "text-strong", tracking: 0.7, grow: 1 }),
                    ui.badge({ text: dark ? "BLACK_0" : "WHITE_1", mono: true, variant: "neutral" }),
                ]),
                prismHairline("ps-deck-rail"),
                ui.row({ w: "full", gap: 6 }, [
                    ui.button({
                        key: "ps-deck-off",
                        text: "SHADER OFF",
                        icon: "circle-x",
                        grow: 1,
                        size: "small",
                        variant: preset === "OFF" ? "primary" : "outline",
                        onPress: function (): void {
                            pickPreset("OFF");
                        },
                    }),
                    ui.button({
                        key: "ps-deck-window",
                        text: "WINDOW",
                        icon: "monitor",
                        grow: 1,
                        size: "small",
                        variant: target === "window" ? "primary" : "outline",
                        onPress: function (): void {
                            pickTarget("window");
                        },
                    }),
                ]),
                ui.col({ gap: 4 }, [
                    label("PRESET // PEARLESCENT_6"),
                    presetButtonGrid("ps-deck", preset, 2),
                    ui.text(PRESET_DEFS[preset].hint, { size: 9, color: "text-weaker", wrap: true }),
                ]),
                ui.col({ gap: 4 }, [
                    label("TARGET // SHELL REGION"),
                    targetSegmented("ps-deck-target"),
                    ui.text(
                        "Attached: " + (preset === "OFF" || target === "off" ? "none" : target + " (order 10, clock on)") + " · ColorMatrix: " + FILTER_DEFS[filterId].label,
                        { size: 9, mono: true, color: "text-weaker", wrap: true }
                    ),
                ]),
                ui.col({ gap: 4 }, [label("COLORMATRIX FILTER"), filterSelect("ps-deck-filter")]),
                ui.col({ gap: 6 }, [
                    ui.box({ w: "full", h: 1, fill: "border-weak" }),
                    label("CHROME // INDEPENDENT TOGGLES"),
                    switchRow("ps-deck-chrome-top", "Top bar (window.top)", topOn, function (ev: UiEvent): void {
                        chromeTopStore.Set(!!(ev && ev.checked));
                    }),
                    switchRow("ps-deck-chrome-bottom", "Bottom bar (window.bottom)", bottomOn, function (ev: UiEvent): void {
                        chromeBottomStore.Set(!!(ev && ev.checked));
                    }),
                    switchRow("ps-deck-chrome-extras", "Header / rail / turn stamps", extrasOn, function (ev: UiEvent): void {
                        chromeExtrasStore.Set(!!(ev && ev.checked));
                    }),
                    switchRow("ps-deck-chrome-foot", "Sidebar footer (barcode)", footOn, function (ev: UiEvent): void {
                        chromeSidebarFooterStore.Set(!!(ev && ev.checked));
                    }),
                    ui.button({
                        key: "ps-deck-chrome-minimal",
                        text: topOn || bottomOn || extrasOn ? "HIDE OTHER CHROME (KEEP FOOTER)" : "RESTORE ALL CHROME",
                        icon: topOn || bottomOn || extrasOn ? "collapse" : "expand",
                        size: "small",
                        variant: "outline",
                        onPress: function (): void {
                            const collapse = topOn || bottomOn || extrasOn;
                            chromeTopStore.Set(!collapse);
                            chromeBottomStore.Set(!collapse);
                            chromeExtrasStore.Set(!collapse);
                            if (collapse) chromeSidebarFooterStore.Set(true);
                            playCue("KEY_PRINT_01");
                        },
                    }),
                    switchRow("ps-deck-overlay", "Overlay corner marks", overlayOn, function (ev: UiEvent): void {
                        overlayStore.Set(!!(ev && ev.checked));
                    }),
                    switchRow("ps-deck-audio", "Audio cues", audioOn, function (ev: UiEvent): void {
                        audioStore.Set(!!(ev && ev.checked));
                        if (ev && ev.checked) playCue("LATCH_OK");
                    }),
                ]),
                ui.row({ w: "full", gap: 6 }, [
                    ui.button({
                        key: "ps-deck-open-lab",
                        text: "OPEN LAB",
                        icon: "printstream-ui:xx-eyes",
                        size: "small",
                        variant: "primary",
                        grow: 1,
                        onPress: function (): void {
                            closePopover();
                            openLab();
                        },
                    }),
                    ui.button({
                        key: "ps-deck-care",
                        text: "CARE",
                        icon: "printstream-ui:boxed-heart",
                        size: "small",
                        variant: "outline",
                        onPress: function (): void {
                            closePopover();
                            openCareModal();
                        },
                    }),
                ]),
            ]);
        });
    }

    // ── HANDLE_WITH_CARE; modal ─────────────────────────────────────────────────

    function renderCareModal(view: View): UiNode | null {
        const scheme = schemePref();
        const version = coreVersion(view, "care:" + scheme + ":" + shaderIds.pearl);
        return view.Memo("ps-care", version, function (): UiNode {
            const darkNow = view.dark;
            const specRows: [string, string][] = [
                ["SYSTEM", "PRNTSTRM // 01 · PEARLESCENT_6"],
                ["POLARITY", (darkNow ? "BLACK_0" : "WHITE_1") + " // " + scheme.toUpperCase()],
                ["THEME", "printstream-ui:printstream-pearl"],
                ["SHADER", shaderIds.pearl ? "pearlescent.wgsl + holo_plate.wgsl" : "WGSL unavailable — ColorMatrix only"],
                ["PRESETS", PRESET_ORDER.join(" · ")],
                ["TARGETS", "OFF · TIMELINE · SIDEBAR · CONTENT · WINDOW"],
                ["AUDIO", "PCM16 WAV · 22,050 Hz mono · peak ≤ -12 dBFS"],
                ["CARE", "HANDLE_WITH_CARE;"],
            ];
            const specNode = ui.col(
                { w: "full", gap: 0, fill: "surface-1", border: "border-base", borderWidth: 1, radius: 8, clip: true },
                specRows.map(function (pair: [string, string], i: number): UiNode {
                    return ui.row({ key: "ps-care-row-" + i, w: "full", gap: 10, px: 10, py: 5, align: "start", fill: i % 2 === 1 ? "surface-2" : "surface-1" }, [
                        ui.text(pair[0], { size: 9, mono: true, weight: "semibold", color: "text-weak", w: 70, tracking: 0.7 }),
                        ui.text(pair[1], { size: 10, mono: true, color: "text-strong", grow: 1, wrap: true }),
                    ]);
                })
            );
            const bindings: [string, string, string][] = [
                ["PRNTSTRM // LAB", "printstream-ui.lab", "/printstream"],
                ["CYCLE PRESET", "printstream-ui.cycle-shader", "/pearl"],
                ["TOGGLE HUD", "printstream-ui.toggle-hud", "/hud"],
                ["WHITE_1 PEARL", "printstream-ui.white1", "/white1"],
                ["BLACK_0 VOID", "printstream-ui.black0", "/black0"],
                ["CARE SPEC", "printstream-ui.care-modal", "/printstream-spec"],
            ];
            return ui.frame({ key: "ps-care-root", w: "full", gap: 12, focusReturn: "ps-bottom-care" }, [
                ui.dialogHeader({
                    title: "HANDLE_WITH_CARE;",
                    description: "PRNTSTRM // SPEC & CONTROLS // " + CONTRACT_LABEL,
                    badge: "SPEC_01",
                    wrapTitle: false,
                }),
                ui.row({ w: "full", gap: 10, align: "start" }, [
                    ui.icon("printstream-ui:boxed-heart", { size: 28, color: "text-strong" }),
                    ui.col({ gap: 4, grow: 1, minW: 0 }, [
                        ui.text(
                            tr("care.body", "Every surface is calibrated for contrast. Ink stays black, chalk stays white, and colour lives only on the film."),
                            { size: 12, color: "text-base", wrap: true }
                        ),
                        ui.text(
                            tr("care.note", "PEARLESCENT_6 is applied after layout and never alters glyph geometry. Midtone text and syntax colours are never washed out."),
                            { size: 10, color: "text-weak", wrap: true }
                        ),
                    ]),
                ]),
                prismHairline("ps-care-rail"),
                specNode,
                ui.col({ w: "full", gap: 4 }, [
                    label("CONTROLS // KEYBINDS & SLASH COMMANDS"),
                    ui.col(
                        { w: "full", gap: 3 },
                        bindings.map(function (b: [string, string, string]): UiNode {
                            return ui.row({ key: "ps-care-bind-" + b[1], w: "full", align: "center", gap: 8, py: 2 }, [
                                ui.text(b[0], { size: 10, mono: true, weight: "semibold", color: "text-strong", w: 118 }),
                                ui.text(b[2], { size: 9, mono: true, color: "text-weaker", grow: 1 }),
                                ui.keybind({ command: b[1] }),
                            ]);
                        })
                    ),
                ]),
                ui.text(
                    tr("care.tip", "Lower Sheen or Edge glint at any time; proofs stay 100% readable in both polarities."),
                    { size: 9, mono: true, color: "text-weaker", wrap: true }
                ),
                ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
                    ui.button({ key: "ps-care-flip", text: "FLIP POLARITY", icon: "appearance", size: "small", variant: "outline", onPress: function (): void { flipPolarity(); } }),
                    ui.button({ key: "ps-care-cycle", text: "CYCLE SHADER", icon: "printstream-ui:prism", size: "small", variant: "outline", onPress: function (): void { cyclePreset(); } }),
                    ui.button({ key: "ps-care-lab", text: "OPEN LAB", icon: "printstream-ui:xx-eyes", size: "small", variant: "primary", onPress: function (): void { closeDialog(); openLab(); } }),
                    ui.spacer(),
                    ui.button({ key: "ps-care-close", text: "CLOSE", size: "small", variant: "ghost", onPress: closeDialog }),
                ]),
            ]);
        });
    }

    // ── Lab panel tabs ──────────────────────────────────────────────────────────

    function buildGpuTab(
        view: View,
        dark: boolean,
        pearlStatus: { text: string; variant: BadgeVariant; detail: string },
        holoStatus: { text: string; variant: BadgeVariant; detail: string }
    ): UiNode {
        const preset = currentPreset();
        const target = effectiveTarget();
        const filterId = normalizeFilter(filterStore.Get()) || "none";
        const holoShader = shaderIds.holo;
        const holoUniform = uniformIds.holo;
        const hovered = holoState.hovered;
        const hint = PRESET_DEFS[preset].hint + (preset === "OFF" || target === "off" ? "" : " Attached → " + target + " (order 10).");

        const controls: UiNode[] = [
            ui.col({ key: "ps-gpu-target-wrap", gap: 5 }, [
                label("SHADER TARGET // SHELL REGION"),
                targetSegmented("ps-gpu-target"),
                ui.text(
                    preset === "OFF" || target === "off"
                        ? "DETACHED — " + hint
                        : "ATTACHED → " + TARGET_LABELS[target] + " · preset " + preset + " · live uniform block, zero view rebuilds.",
                    { size: 9, mono: true, color: "text-weaker", wrap: true }
                ),
            ]),
            ui.col({ key: "ps-gpu-preset-wrap", gap: 5 }, [
                ui.row({ w: "full", align: "center", justify: "between", gap: 6 }, [
                    label("PRESET // PEARLESCENT_6"),
                    ui.button({
                        key: "ps-gpu-reset",
                        text: "RESET",
                        icon: "reset",
                        size: "small",
                        variant: "ghost",
                        help: "Reset the five live params to the active preset's values",
                        onPress: function (): void {
                            pickPreset(currentPreset() === "OFF" ? "PEARL_SUBTLE" : currentPreset());
                        },
                    }),
                ]),
                presetButtonGrid("ps-gpu", preset, 2),
                ui.text(PRESET_DEFS[preset].hint, { size: 9, color: "text-weaker", wrap: true }),
            ]),
            ui.col({ key: "ps-gpu-filter-wrap", gap: 5 }, [
                label("COLORMATRIX FILTER // ZERO-LAYER"),
                filterSelect("ps-gpu-filter"),
                ui.text(
                    FILTER_DEFS[filterId].detail + " · target " + TARGET_LABELS[effectiveFilterTarget()] + " · desktop + wasm32; window target needs shaders cap.",
                    { size: 9, mono: true, color: "text-weaker", wrap: true }
                ),
            ]),
            ui.col({ key: "ps-gpu-sliders", w: "full", gap: 8 }, paramSliders(view, "ps-gpu")),
            ui.text(
                "pearlescent.wgsl params: sheen · speed · edge glint · proof dots · prism rail · dark mode · chromatic shift (" + (preset === "OFF" ? "0.00" : clamp01(readParam("edge") * 0.8 + PRESET_DEFS[preset].chroma).toFixed(2)) + ") · scan sweep. Five sliders call Shaders.SetUniforms on the shared live block.",
                { size: 9, mono: true, color: "text-weaker", wrap: true }
            ),
        ];

        const holoProps: UiShaderProps = {
            key: "ps-holo-preview",
            w: "full",
            h: 148,
            radius: 8,
            clock: !!holoShader,
            pending: "unshaded",
            label: "Holo plate preview — hover to tilt",
            onHover: view.Handler(function (ev: UiEvent): void {
                setHoloHover(!!(ev && ev.entered));
            }),
        };
        if (holoShader) holoProps.shader = holoShader;
        if (holoUniform) holoProps.uniformId = holoUniform;

        const holo = ui.col({ key: "ps-gpu-holo", w: "full", gap: 6 }, [
            ui.row({ w: "full", align: "center", gap: 6 }, [
                label("HOLO_PLATE.WGSL // LIVE UI.SHADER PREVIEW"),
                ui.spacer(),
                ui.badge({ text: holoStatus.text, variant: holoStatus.variant, mono: true }),
            ]),
            ui.shader(
                holoProps,
                [
                    // Pad 16 keeps text clear of the plate's 1px border, corner brackets, chamfer cut
                    // and bottom-right 4-bar grip stripe; the pip row carries pr 16 for the same reason.
                    ui.col({ key: "ps-holo-children", w: "full", h: "full", pad: 16, justify: "between", gap: 4 }, [
                        ui.row({ w: "full", align: "center", justify: "between", gap: 6 }, [
                            ui.text("PEARLESCENT_6", {
                                size: 11,
                                mono: true,
                                weight: "bold",
                                color: dark ? PRINTSTREAM_COLORS.chalk1 : PRINTSTREAM_COLORS.black0,
                                tracking: 0.8,
                            }),
                            ui.text(hovered ? "TILT // ACTIVE" : "HOVER TO TILT", {
                                size: 8,
                                mono: true,
                                color: dark ? "#C9CAD1" : "#2E2F36",
                                tracking: 0.7,
                            }),
                        ]),
                        ui.row({ w: "full", align: "center", justify: "between", gap: 6 }, [
                            ui.text("HOLO_PLATE // WGSL", {
                                size: 8,
                                mono: true,
                                color: dark ? "#C9CAD1" : "#2E2F36",
                                tracking: 0.7,
                            }),
                            ui.row(
                                { gap: 3, align: "center", pr: 16 },
                                PRISM_STOPS.map(function (c: HexColor, i: number): UiNode {
                                    return ui.box({ key: "ps-holo-pip-" + i, w: 14, h: 4, radius: 2, fill: ui.hex(c) });
                                })
                            ),
                        ]),
                    ]),
                ]
            ),
            ui.text(
                holoShader
                    ? "Hover steers pointerX / pointerY in the holo uniform block (30 fps while hovered); darkMode follows the active polarity. Next: " + holoStatus.detail
                    : "WGSL unavailable on this host (wasm32 or missing shaders capability) — children render unshaded; ColorMatrix filters still run.",
                { size: 9, mono: true, color: "text-weaker", wrap: true }
            ),
        ]);

        return ui.col({ key: "ps-tab-gpu", w: "full", gap: 10 }, [
            sectionHead("01", "GPU // SHADER", pearlStatus.text, pearlStatus.variant),
            card("ps-gpu-card", controls),
            holo,
        ]);
    }

    function buildVectorTab(view: View, dark: boolean, panelWidth: number): UiNode {
        const img = surfaceImage || ensureSurface();
        const shapes = buildProofPlateShapes(360, 240, dark, hoverState.x, hoverState.y);
        const canSurface = !!img;
        const hx = hoverState.x.toFixed(2);
        const hy = hoverState.y.toFixed(2);
        // ui.surface has no `aspect` prop: size it from the panel width at the 5:3 framebuffer ratio.
        const surfW = clamp(Math.round(numOr(panelWidth, 420) - 46), 200, 540);
        const surfH = Math.max(96, Math.round((surfW * SURF_H) / SURF_W));

        const plateCard = card("ps-vector-plate-card", [
            ui.row({ w: "full", align: "center", gap: 6, wrap: true }, [
                label("VECTOR // PROOF PLATE"),
                ui.badge({ text: "GPU 2D", variant: "subtle", mono: true }),
                ui.spacer(),
                ui.text("SHAPES " + shapes.length + " · 360×240", { size: 9, mono: true, color: "text-weaker", tabular: true }),
            ]),
            ui.canvas({
                key: "ps-vector-plate",
                w: "full",
                aspect: 1.5,
                radius: 8,
                clip: true,
                viewBox: [360, 240],
                shapes: shapes,
                crisp: true,
                cursor: "crosshair",
                label: "Printstream proof plate — drag to steer the crosshair",
                onPointerDown: view.Handler(handleCanvasPointer),
                onPointerMove: view.Handler(handleCanvasPointer),
                onPointerUp: view.Handler(handleCanvasPointer),
            }),
            ui.row({ w: "full", align: "center", gap: 6, wrap: true }, [
                ui.text("POINTER // X " + hx + " · Y " + hy + " · DRAG TO STEER (+)", { size: 9, mono: true, color: "text-weaker", tabular: true, grow: 1 }),
                ui.text("2,048 shape cap · 16,384 budget", { size: 9, mono: true, color: "text-weaker" }),
            ]),
        ]);

        const surfaceFallback = ui.box(
            { key: "ps-vector-surface-fallback", w: surfW, h: surfH, radius: 8, fill: "surface-2", border: "border-weak", center: true, pad: 10 },
            [
                ui.text(
                    surfaceError ? "SURFACE UNAVAILABLE // " + surfaceError : "SURFACE UNAVAILABLE // Images.CreateSurface refused",
                    { size: 10, mono: true, color: "text-weak", textAlign: "center", wrap: true }
                ),
            ]
        );

        const surfaceNode = img
            ? ui.surface({
                  key: "ps-vector-surface",
                  image: img,
                  w: surfW,
                  h: surfH,
                  fit: "fill",
                  radius: 8,
                  placeholder: "surface-2",
                  cursor: "pointer",
                  label: "PEARLESCENT_6 interference framebuffer — click to advance phase",
                  onPointerDown: view.Handler(advanceSurfaceFromPointer),
              })
            : surfaceFallback;

        const surfaceCard = card("ps-vector-surface-card", [
            ui.row({ w: "full", align: "center", gap: 6, wrap: true }, [
                label("FRAMEBUFFER // PEARLESCENT INTERFERENCE"),
                ui.badge({ text: canSurface ? "LIVE RGBA" : "UNAVAILABLE", variant: canSurface ? "success" : "neutral", mono: true }),
            ]),
            surfaceNode,
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
                ui.button({
                    key: "ps-vector-play",
                    text: surfaceAuto ? "PAUSE STREAM" : "ANIMATE STREAM",
                    icon: surfaceAuto ? "stop" : "refresh",
                    size: "small",
                    variant: surfaceAuto ? "primary" : "outline",
                    disabled: !canSurface,
                    onPress: toggleSurfaceAuto,
                }),
                ui.button({
                    key: "ps-vector-step",
                    text: "STEP +1",
                    icon: "chevron-right",
                    size: "small",
                    variant: "outline",
                    disabled: !canSurface,
                    onPress: function (): void {
                        stepSurface(0.35);
                    },
                }),
                ui.button({
                    key: "ps-vector-flip",
                    text: "FLIP POLARITY",
                    icon: "appearance",
                    size: "small",
                    variant: "ghost",
                    onPress: function (): void {
                        flipPolarity();
                    },
                }),
                ui.spacer(),
                ui.text("FRAME " + String(surfaceFrame).padStart(4, "0") + " · PHASE " + surfacePhase.toFixed(2), {
                    size: 9,
                    mono: true,
                    color: "text-weaker",
                    tabular: true,
                }),
            ]),
            ui.text(
                "Images.CreateSurface(" + SURF_W + ", " + SURF_H + ") + Images.UpdateRgba(surface, renderInterferenceRgba(...)) — procedural pearlescent interference + dot matrix, yielded via task.wait (~12 fps while this tab is visible). Click the surface to advance the phase.",
                { size: 9, mono: true, color: "text-weaker", wrap: true }
            ),
        ]);

        return ui.col({ key: "ps-tab-vector", w: "full", gap: 10 }, [
            sectionHead("02", "VECTOR // CANVAS", "GPU + RGBA", "subtle"),
            plateCard,
            surfaceCard,
        ]);
    }

    function buildTokensTab(view: View, dark: boolean): UiNode {
        const scheme = schemePref();
        const tokenRows = SEMANTIC_AUDIT_TOKENS.map(function (item: SemanticAuditToken): UiNode {
            let hex = "#00000000";
            try {
                if (Theme && typeof Theme.Resolve === "function") hex = String(Theme.Resolve(item.token)).toUpperCase();
            } catch (_err) {
                hex = "#00000000";
            }
            return ui.row({ key: "ps-token-" + item.token, w: "full", gap: 8, py: 3, align: "center" }, [
                ui.box({ w: 24, h: 18, radius: 4, fill: item.token, border: "border-base", borderWidth: 1 }),
                ui.col({ gap: 0, grow: 1, minW: 0, shrink: true }, [
                    ui.row({ gap: 6, align: "center" }, [
                        ui.text(item.token, { size: 10, mono: true, weight: "semibold", color: "text-strong" }),
                        ui.text(item.role, { size: 9, color: "text-weaker", truncate: true }),
                    ]),
                    ui.text(item.note, { size: 9, color: "text-weak", truncate: true }),
                ]),
                ui.text(hex, { size: 9, mono: true, color: "text-weak", tabular: true, w: 86, textAlign: "end" }),
            ]);
        });

        const polarityCard = card("ps-polarity-card", [
            ui.row({ w: "full", align: "center", gap: 6 }, [
                label("POLARITY // SYSTEM THEME SCHEME"),
                ui.spacer(),
                ui.text((dark ? "BLACK_0" : "WHITE_1") + " ACTIVE", { size: 9, mono: true, color: "text-weaker" }),
            ]),
            ui.segmented({
                key: "ps-polarity-seg",
                items: [
                    { id: "light", label: "WHITE_1" },
                    { id: "dark", label: "BLACK_0" },
                    { id: "system", label: "SYSTEM" },
                ],
                value: scheme,
                onChange: function (ev: UiEvent): void {
                    setScheme(ev && ev.value);
                },
            }),
            ui.row({ w: "full", gap: 6, align: "center", wrap: true }, [
                ui.button({ key: "ps-pol-light", text: "WHITE_1", icon: "appearance", size: "small", variant: "outline", onPress: function (): void { setScheme("light"); } }),
                ui.button({ key: "ps-pol-dark", text: "BLACK_0", icon: "appearance", size: "small", variant: "outline", onPress: function (): void { setScheme("dark"); } }),
                ui.spacer(),
                ui.button({ key: "ps-pol-copy", text: "COPY TOKENS", icon: "copy", size: "small", variant: "ghost", onPress: copyTokenAudit }),
            ]),
            ui.text(
                tr("mode.description", "WHITE_1 is matte pearl with ink; BLACK_0 is void carbon with chalk. The PEARLESCENT_6 film adapts to whichever is active."),
                { size: 10, color: "text-weak", wrap: true }
            ),
        ]);

        const tokenCard = ui.col({ key: "ps-token-card", w: "full", gap: 4, pad: 10, fill: "surface-1", border: "border-base", borderWidth: 1, radius: 8 }, [
            ui.collapsible(
                {
                    key: "ps-token-list",
                    title: "LIVE SEMANTIC TOKENS // Theme.Resolve",
                    badge: SEMANTIC_AUDIT_TOKENS.length + " · " + (dark ? "BLACK_0" : "WHITE_1"),
                    open: tokenListOpen,
                    size: "small",
                    onToggle: view.Handler(function (ev: UiEvent): void {
                        tokenListOpen = !!(ev && ev.open);
                        changed.Fire();
                    }),
                },
                [ui.col({ key: "ps-token-rows", w: "full", gap: 0, pt: 4 }, tokenRows)]
            ),
        ]);

        const audioOn = audioEnabled();
        const audioCard = card("ps-audio-card", [
            ui.row({ w: "full", align: "center", gap: 8 }, [
                ui.icon("printstream-ui:prism", { size: 15, color: audioOn ? "text-strong" : "text-weaker" }),
                ui.col({ gap: 0, grow: 1, minW: 0 }, [
                    label("AUDIO PAD // SYNTHESIZED WAV CUES"),
                    ui.text("PCM16 · 22,050 Hz mono · peak ≤ -12 dBFS (-0.25 FS)", { size: 9, mono: true, color: "text-weaker" }),
                ]),
                ui.switch({
                    key: "ps-audio-switch",
                    checked: audioOn,
                    onChange: function (ev: UiEvent): void {
                        const on = !!(ev && ev.checked);
                        audioStore.Set(on);
                        if (on) playCue("LATCH_OK");
                    },
                }),
            ]),
            ui.box(
                { w: "full", cols: 2, gap: 6 },
                AUDIO_CUES.map(function (cue: AudioCueMeta): UiNode {
                    return ui.button({
                        key: "ps-cue-" + cue.name,
                        w: "full",
                        text: cue.name,
                        icon: cue.icon,
                        size: "small",
                        variant: "outline",
                        disabled: !audioOn,
                        help: cue.description + " (" + cue.durationMs + " ms)",
                        onPress: function (): void {
                            playCue(cue.name);
                        },
                    });
                })
            ),
            ui.row({ w: "full", align: "center", gap: 6, wrap: true }, [
                ui.text(lastCueLine(), { size: 9, mono: true, color: "text-weaker", grow: 1, wrap: true }),
                ui.text("Audio.PlayBytesAsync(bytes, 'audio/wav')", { size: 9, mono: true, color: "text-weaker" }),
            ]),
        ]);

        return ui.col({ key: "ps-tab-tokens", w: "full", gap: 10 }, [
            sectionHead("03", "TOKENS // AUDIO", "THEME + WAV", "subtle"),
            polarityCard,
            tokenCard,
            audioCard,
        ]);
    }

    function tokenAuditRows(): { token: SemanticToken; role: string; hex: string; note: string }[] {
        return SEMANTIC_AUDIT_TOKENS.map(function (item: SemanticAuditToken) {
            let hex = "";
            try {
                if (Theme && typeof Theme.Resolve === "function") hex = String(Theme.Resolve(item.token)).toUpperCase();
            } catch (_err) {
                hex = "";
            }
            return { token: item.token, role: item.role, hex: hex, note: item.note };
        });
    }

    function copyTokenAudit(): void {
        const payload = {
            theme: "printstream-ui:printstream-pearl",
            polarity: isDark() ? "BLACK_0" : "WHITE_1",
            scheme: schemePref(),
            tokens: tokenAuditRows(),
        };
        copyText(JSON.stringify(payload, null, 2), "PRINTSTREAM // TOKEN AUDIT COPIED", SEMANTIC_AUDIT_TOKENS.length + " tokens resolved via Theme.Resolve");
    }

    function embedFallbackText(state: string): string {
        if (state === "loading") return "CREATING ISOLATED EMBED SURFACE…";
        if (state === "error") return "EMBED ERROR // " + (embedError || "unknown error");
        if (state === "unavailable") return "EMBED UNAVAILABLE ON THIS HOST // requires the embeds capability + desktop webview. The CSS and postMessage bridge stay wired for when it is available.";
        return "EMBED NOT CREATED YET — load the proof sheet to exercise Embeds.CreateAsync + InsertCss + postMessage.";
    }

    function buildEmbedTab(_view: View, _dark: boolean): UiNode {
        const available = embedsAvailable();
        const state = embedId ? "ready" : embedPending ? "loading" : !available ? "unavailable" : embedState === "error" ? "error" : "idle";
        const badge = state === "ready" ? "LIVE WEBVIEW" : state === "loading" ? "LOADING" : state === "error" ? "ERROR" : state === "unavailable" ? "UNAVAILABLE" : "IDLE";
        const badgeVariant: BadgeVariant = state === "ready" ? "success" : state === "error" ? "danger" : state === "loading" ? "warning" : "neutral";

        const bodyNode =
            state === "ready" && embedId
                ? ui.embed({ key: "ps-embed", embed: embedId, w: "full", h: EMBED_DEFAULT_HEIGHT + 14, radius: 8, label: "Printstream proof-sheet web embed" })
                : ui.col(
                      {
                          key: "ps-embed-fallback",
                          w: "full",
                          gap: 8,
                          pad: 14,
                          fill: "surface-1",
                          border: "border-base",
                          borderWidth: 1,
                          radius: 8,
                          align: "center",
                      },
                      [
                          state === "loading" ? ui.loader({ key: "ps-embed-loader", size: 18 }) : ui.icon("printstream-ui:dot-matrix", { size: 24, color: "text-weaker" }),
                          ui.text(embedFallbackText(state), { size: 10, mono: true, color: "text-weak", textAlign: "center", wrap: true }),
                          state === "idle" || state === "error"
                              ? ui.button({
                                    key: "ps-embed-create",
                                    text: state === "error" ? "RETRY EMBED" : "LOAD PROOF SHEET",
                                    icon: "refresh",
                                    size: "small",
                                    variant: "outline",
                                    onPress: function (): void {
                                        ensureEmbed();
                                    },
                                })
                              : false,
                      ]
                  );

        const controls: UiNode[] = [];
        if (state === "ready") {
            controls.push(
                ui.button({ key: "ps-embed-reload", text: "RELOAD", icon: "refresh", size: "small", variant: "outline", onPress: reloadEmbed }),
                ui.button({ key: "ps-embed-css", text: "RE-APPLY CSS", icon: "printstream-ui:dot-matrix", size: "small", variant: "outline", onPress: reapplyEmbedCss }),
                ui.button({ key: "ps-embed-flip", text: "FLIP POLARITY", icon: "appearance", size: "small", variant: "ghost", onPress: function (): void { flipPolarity(); } }),
                ui.button({ key: "ps-embed-cycle", text: "CYCLE SHADER", icon: "printstream-ui:prism", size: "small", variant: "ghost", onPress: function (): void { cyclePreset(); } })
            );
        }

        const metaLine = [
            "CSS // " + EMBED_CSS.length + " B via Embeds.InsertCss",
            "EMBED // " + (embedId ? shortText(embedId, 22) : "—"),
            "cssKey // " + (embedCssKey ? shortText(embedCssKey, 14) : "—"),
            embedLast ? "postMessage // " + embedLast.action + (embedLast.value ? ":" + embedLast.value : "") : "postMessage // waiting",
        ].join(" · ");

        return ui.col({ key: "ps-tab-embed", w: "full", gap: 10 }, [
            sectionHead("04", "EMBED // CSS", badge, badgeVariant),
            ui.text(
                "The CSS escape hatch: an isolated webview styled through Embeds.InsertCss — real @keyframes pearlescent sheen sweep, 45° clip-path chamfers and a Swiss proof-sheet grid. Buttons inside the page call window.opencode.postMessage({ action }) to drive real native Rune actions; Embeds.PostMessage({ dark, preset }) syncs the page back.",
                { size: 10, color: "text-weak", wrap: true }
            ),
            bodyNode,
            controls.length ? ui.row({ w: "full", gap: 6, align: "center", wrap: true }, controls) : false,
            embedState === "error" && embedError && state !== "ready"
                ? ui.text("EMBED ERROR // " + shortText(embedError, 200), { size: 9, mono: true, color: "status-danger", wrap: true })
                : false,
            ui.col({ key: "ps-embed-meta", w: "full", gap: 3, pad: 9, fill: "surface-1", border: "border-weak", borderWidth: 1, radius: 6 }, [
                ui.text(metaLine, { size: 9, mono: true, color: "text-weak", tabular: true, wrap: true }),
                ui.text(
                    state === "ready"
                        ? "Embed → host actions: polarity.flip · shader.cycle · audio.cue(PEARLESCENT_6) · lab.open · overlay.flip. Host → embed: state / theme / ack messages via the opencode:message event."
                        : "Embed → host actions armed: polarity.flip · shader.cycle · audio.cue(PEARLESCENT_6) · lab.open · overlay.flip.",
                    { size: 9, mono: true, color: "text-weaker", wrap: true }
                ),
            ]),
        ]);
    }

    function buildLimitsTab(view: View, _dark: boolean): UiNode {
        const rows = sortLimitRows(LIMITS_ROWS, limitsSort.key, limitsSort.dir);
        let selected: LimitRow | null = null;
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].id === limitsSelectedId) {
                selected = rows[i];
                break;
            }
        }
        if (!selected && rows.length) selected = rows[0];
        const hoveredOk = limitsHoverIndex >= 0 && limitsHoverIndex < COVERAGE_CHART_LABELS.length;
        const hoverLabel = hoveredOk
            ? COVERAGE_CHART_LABELS[limitsHoverIndex] + " // " + COVERAGE_CHART_SERIES[0].values[limitsHoverIndex] + "% COVERED"
            : "HOVER BARS FOR AXIS DETAILS · 0% = HARD WALL";

        const rpcCard = card("ps-rpc-card", [
            ui.row({ w: "full", gap: 8, align: "center", wrap: true }, [
                ui.button({
                    key: "ps-rpc-ping",
                    text: rpcState.status === "pending" ? "PINGING…" : "RPC PING",
                    icon: "refresh",
                    size: "small",
                    variant: rpcState.status === "ok" ? "primary" : "outline",
                    loading: rpcState.status === "pending",
                    onPress: function (): void {
                        runPing(true);
                    },
                }),
                ui.badge({ text: "RPC // " + rpcState.label, variant: rpcToneVariant(), mono: true, icon: "printstream-ui:barcode" }),
                ui.text(rpcState.detail, { size: 9, mono: true, color: "text-weaker", grow: 1, minW: 120, wrap: true }),
            ]),
            ui.text('Server.RpcAsync("printstream", "getState", {}) — typed server RPC against the active server (server-rpc capability). Any answer, including a missing RPC method on an older server, is reported verbatim.', {
                size: 9,
                color: "text-weaker",
                wrap: true,
            }),
        ]);

        const chartProps: UiChartProps = {
            key: "ps-coverage-chart",
            kind: "bar",
            horizontal: true,
            labels: COVERAGE_CHART_LABELS,
            series: COVERAGE_CHART_SERIES,
            range: [0, 100],
            height: 210,
            label: "Printstream coverage of OpenCode UI extensibility axes, percent",
            onHover: view.Handler(function (ev: UiEvent): void {
                const idx = ev && typeof ev.index === "number" ? ev.index : -1;
                if (idx !== limitsHoverIndex) {
                    limitsHoverIndex = idx;
                    changed.Fire();
                }
            }),
        };
        if (hoveredOk) chartProps.hoveredIndex = limitsHoverIndex;

        const chartCard = card("ps-chart-card", [
            ui.row({ w: "full", align: "center", gap: 6 }, [
                label("COVERAGE // UI EXTENSIBILITY AXES"),
                ui.spacer(),
                ui.text("BAR · 0–100%", { size: 9, mono: true, color: "text-weaker" }),
            ]),
            ui.chart(chartProps),
            ui.text(hoverLabel, { size: 9, mono: true, color: "text-weak", wrap: true }),
            ui.text(
                "AXES " + LIMITS_SUMMARY.total + " · LIVE " + LIMITS_SUMMARY.live + " · TUI " + LIMITS_SUMMARY.tui + " · WASM32 " + LIMITS_SUMMARY.wasm32 + " · HARD WALLS " + LIMITS_SUMMARY.walls + " · 65 ui.* primitives · 19 shell slots · 14 capabilities",
                { size: 9, mono: true, color: "text-weaker", tabular: true, wrap: true }
            ),
        ]);

        const tableProps: UiTableProps = {
            key: "ps-limits-table",
            columns: LIMITS_COLUMNS,
            rows: rows,
            rowKey: "id",
            sortDir: limitsSort.dir,
            stickyHeader: true,
            striped: true,
            compact: true,
            h: 326,
            label: "OpenCode UI extensibility limits",
            onSort: view.Handler(function (ev: UiEvent): void {
                const key = ev && ev.key ? String(ev.key) : "";
                if (!key) return;
                let dir: "asc" | "desc" | "" = ev && (ev.dir === "desc" || ev.dir === "asc") ? ev.dir : "";
                if (!dir) dir = limitsSort.key === key && limitsSort.dir === "asc" ? "desc" : "asc";
                limitsSort.key = key;
                limitsSort.dir = dir;
                changed.Fire();
            }),
            onRowPress: view.Handler(function (ev: UiEvent): void {
                const row = ev && ev.row;
                const id = row && row.id ? String(row.id) : ev && ev.key ? String(ev.key) : "";
                if (id) {
                    limitsSelectedId = id;
                    changed.Fire();
                }
            }),
        };
        if (limitsSort.key) tableProps.sortKey = limitsSort.key;
        if (selected) tableProps.selectedKey = selected.id;

        const tableCard = card("ps-table-card", [
            ui.row({ w: "full", align: "center", gap: 6, wrap: true }, [
                label("EXTENSIBILITY AXES // SORTABLE TABLE"),
                ui.spacer(),
                ui.text(
                    limitsSort.key ? "SORT " + limitsSort.key.toUpperCase() + " " + limitsSort.dir.toUpperCase() : "CLICK A HEADER TO SORT · CLICK A ROW FOR DETAIL",
                    { size: 9, mono: true, color: "text-weaker" }
                ),
            ]),
            ui.table(tableProps),
            selected
                ? ui.col({ key: "ps-limit-detail", w: "full", gap: 4, pad: 9, fill: "surface-2", radius: 6 }, [
                      ui.row({ w: "full", align: "center", gap: 6, wrap: true }, [
                          ui.badge({ text: selected.state, variant: limitStateVariant(selected.state), mono: true }),
                          ui.text(selected.axis, { size: 11, mono: true, weight: "bold", color: "text-strong", grow: 1 }),
                          ui.text(selected.surface, { size: 9, mono: true, color: "text-weaker" }),
                      ]),
                      ui.text(selected.limit, { size: 10, color: "text-weak", wrap: true }),
                  ])
                : false,
        ]);

        return ui.col({ key: "ps-tab-limits", w: "full", gap: 10 }, [
            sectionHead("05", "LIMITS // AUDIT", CONTRACT_LABEL, "neutral"),
            rpcCard,
            chartCard,
            tableCard,
        ]);
    }

    function buildLab(
        view: View,
        dark: boolean,
        pearlStatus: { text: string; variant: BadgeVariant; detail: string },
        holoStatus: { text: string; variant: BadgeVariant; detail: string },
        panelWidth: number
    ): UiNode {
        const tab = labTab;
        let body: UiNode;
        if (tab === "vector") body = buildVectorTab(view, dark, panelWidth);
        else if (tab === "tokens") body = buildTokensTab(view, dark);
        else if (tab === "embed") body = buildEmbedTab(view, dark);
        else if (tab === "limits") body = buildLimitsTab(view, dark);
        else body = buildGpuTab(view, dark, pearlStatus, holoStatus);

        return ui.col({ key: "ps-lab", w: "full", h: "full", fill: "bg-base" }, [
            prismHairline("ps-lab-rail"),
            ui.row({ key: "ps-lab-head", w: "full", px: 12, pt: 9, pb: 4, gap: 8, align: "center" }, [
                xxTag(11),
                ui.col({ gap: 1, grow: 1, minW: 0 }, [
                    ui.text("PRNTSTRM // LAB", { size: 12, mono: true, weight: "bold", color: "text-strong", tracking: 0.7 }),
                    ui.text("UI EXTENSIBILITY LAB // " + CONTRACT_LABEL + " // " + PLUGIN_VERSION, {
                        size: 8,
                        mono: true,
                        color: "text-weaker",
                        tracking: 0.8,
                        truncate: true,
                    }),
                ]),
                ui.badge({ text: dark ? "BLACK_0" : "WHITE_1", mono: true, variant: "neutral" }),
                ui.iconButton({
                    key: "ps-lab-close",
                    icon: "close",
                    size: "small",
                    variant: "ghost",
                    help: "Close the Lab panel",
                    label: "Close Lab panel",
                    onPress: closeLab,
                }),
            ]),
            ui.box({ key: "ps-lab-tabbox", w: "full", px: 10, pb: 8 }, [
                ui.tabs({
                    key: "ps-lab-tabbar",
                    items: LAB_TABS,
                    value: tab,
                    variant: "pill",
                    size: "small",
                    onChange: function (ev: UiEvent): void {
                        setLabTab(ev && ev.value);
                    },
                }),
            ]),
            ui.box({ key: "ps-lab-divider", w: "full", h: 1, fill: "border-weak" }),
            ui.col({ key: "ps-lab-body", w: "full", grow: 1, minH: 0, scrollY: true, pad: 12, gap: 12 }, [body]),
        ]);
    }

    function renderLab(view: View, props: PanelProps): UiNode | null {
        const dark = view.dark;
        const tick = surfaceTick.Version();
        const pearlStatus = shaderStatusInfo(shaderIds.pearl);
        const holoStatus = shaderStatusInfo(shaderIds.holo);
        const p: Partial<PanelProps> = props || {};
        labRenderActive = !!p.active && !disposed;
        if (labTab === "vector") {
            ensureSurface();
            if (surfaceAuto) startSurfaceLoop();
        }
        if (labTab === "embed") ensureEmbed();
        const useTick = labTab === "vector" ? tick : 0;
        const version = coreVersion(
            view,
            [
                "lab",
                useTick,
                labTab,
                pearlStatus.text,
                holoStatus.text,
                p.sessionId || "",
                p.active ? 1 : 0,
                Math.round(numOr(p.width, 440)),
                p.placement || "",
            ].join(":")
        );
        return view.Memo("ps-lab", version, function (): UiNode {
            return buildLab(view, dark, pearlStatus, holoStatus, numOr(p.width, 440));
        });
    }

    // ── Settings page ───────────────────────────────────────────────────────────

    function buildShaderSettingsControl(view: View): UiNode {
        const preset = currentPreset();
        const filterId = normalizeFilter(filterStore.Get()) || "none";
        return ui.col({ key: "ps-settings-shader", w: 300, gap: 8 }, [
            ui.col({ gap: 4 }, [label("PRESET"), presetButtonGrid("ps-set", preset, 2)]),
            ui.col({ gap: 4 }, [label("TARGET"), targetSegmented("ps-set-target")]),
            ui.col({ gap: 4 }, [label("COLORMATRIX FILTER"), filterSelect("ps-set-filter"), ui.text(FILTER_DEFS[filterId].detail, { size: 9, mono: true, color: "text-weaker", wrap: true })]),
            ui.col({ gap: 6 }, paramSliders(view, "ps-set")),
        ]);
    }

    function buildHudSettingsControl(_view: View): UiNode {
        const overlayOn = boolOr(overlayStore.Get(), false);
        const topOn = boolOr(chromeTopStore.Get(), true);
        const bottomOn = boolOr(chromeBottomStore.Get(), true);
        const extrasOn = boolOr(chromeExtrasStore.Get(), true);
        const footOn = boolOr(chromeSidebarFooterStore.Get(), true);
        const railOn = readParam("rail") >= 0.5;
        return ui.col({ key: "ps-settings-hud", w: 260, gap: 6 }, [
            switchRow("ps-set-hud", "Tactical HUD window", hudIsOpen(), function (ev: UiEvent): void {
                if (ev && ev.checked) openHud();
                else closeHud();
            }),
            switchRow("ps-set-chrome-top", "Top bar (window.top)", topOn, function (ev: UiEvent): void {
                chromeTopStore.Set(!!(ev && ev.checked));
            }),
            switchRow("ps-set-chrome-bottom", "Bottom bar (window.bottom)", bottomOn, function (ev: UiEvent): void {
                chromeBottomStore.Set(!!(ev && ev.checked));
            }),
            switchRow("ps-set-chrome-extras", "Header / rail / turn stamps", extrasOn, function (ev: UiEvent): void {
                chromeExtrasStore.Set(!!(ev && ev.checked));
            }),
            switchRow("ps-set-chrome-foot", "Sidebar footer (barcode)", footOn, function (ev: UiEvent): void {
                chromeSidebarFooterStore.Set(!!(ev && ev.checked));
            }),
            switchRow("ps-set-overlay", "Overlay corner marks", overlayOn, function (ev: UiEvent): void {
                overlayStore.Set(!!(ev && ev.checked));
            }),
            switchRow("ps-set-rail", "Shader prism rail", railOn, function (ev: UiEvent): void {
                if (ev && ev.checked) setParam("rail", 1);
                else setParam("rail", 0);
            }),
        ]);
    }

    function renderSettings(view: View, props: SettingsPageProps): UiNode | null {
        const scheme = schemePref();
        const version = coreVersion(
            view,
            [
                "settings",
                scheme,
                props && props.target ? props.target : "",
                boolOr(overlayStore.Get(), false) ? 1 : 0,
                boolOr(chromeTopStore.Get(), true) ? 1 : 0,
                boolOr(chromeBottomStore.Get(), true) ? 1 : 0,
                boolOr(chromeExtrasStore.Get(), true) ? 1 : 0,
                boolOr(chromeSidebarFooterStore.Get(), true) ? 1 : 0,
                audioEnabled() ? 1 : 0,
                hudIsOpen() ? 1 : 0,
                currentPreset(),
                effectiveTarget(),
                normalizeFilter(filterStore.Get()) || "none",
            ].join(":")
        );
        return view.Memo("ps-settings", version, function (): UiNode {
            const darkNow = view.dark;
            const audioOn = audioEnabled();
            const shaderBadge = shaderStatusInfo(shaderIds.pearl);
            return ui.col({ key: "ps-settings", w: "full", maxW: 780, gap: 16, pb: 24 }, [
                ui.col({ key: "ps-settings-hero", w: "full", gap: 0, fill: "surface-1", border: "border-base", borderWidth: 1, radius: 10, clip: true }, [
                    prismHairline("ps-settings-rail"),
                    ui.row({ w: "full", px: 14, py: 12, gap: 12, align: "center" }, [
                        ui.box({ px: 7, py: 4, radius: 3, fill: "accent" }, [
                            ui.text("XX", { size: 13, mono: true, weight: "bold", color: "text-on-accent", tracking: 0.6 }),
                        ]),
                        ui.col({ gap: 2, grow: 1, minW: 0 }, [
                            ui.text("Printstream UI // 01", { size: 15, weight: "semibold", color: "text-strong" }),
                            ui.text("PRNTSTRM // 01 · PEARLESCENT_6 · " + CONTRACT_LABEL + " · v" + PLUGIN_VERSION, {
                                size: 10,
                                mono: true,
                                color: "text-weaker",
                                tracking: 0.5,
                                truncate: true,
                            }),
                        ]),
                        ui.badge({ text: darkNow ? "BLACK_0" : "WHITE_1", mono: true, variant: "neutral" }),
                        ui.badge({ text: "SHADER " + shaderBadge.text, mono: true, variant: shaderBadge.variant }),
                    ]),
                ]),
                ui.settingsList({ title: "PEARLESCENT_6 // SHADER & POLARITY" }, [
                    ui.settingsRow(
                        {
                            id: "settings-shader-preset",
                            title: "PEARLESCENT_6 shader",
                            description: "Choose the live shader preset, target surface, sheen intensity, sweep speed, edge glint, proof-sheet dots and prism rail.",
                        },
                        buildShaderSettingsControl(view)
                    ),
                    ui.settingsRow(
                        {
                            id: "settings-theme-polarity",
                            title: "Theme polarity (WHITE_1 / BLACK_0)",
                            description: "Flip between WHITE_1 pearl light and BLACK_0 void dark; SYSTEM follows the operating system.",
                        },
                        ui.col({ gap: 5 }, [
                            ui.segmented({
                                key: "ps-set-polarity",
                                items: [
                                    { id: "light", label: "WHITE_1" },
                                    { id: "dark", label: "BLACK_0" },
                                    { id: "system", label: "SYSTEM" },
                                ],
                                value: scheme,
                                onChange: function (ev: UiEvent): void {
                                    setScheme(ev && ev.value);
                                },
                            }),
                            ui.text("Active: " + (darkNow ? "BLACK_0 // VOID" : "WHITE_1 // PEARL"), { size: 9, mono: true, color: "text-weaker" }),
                        ])
                    ),
                ]),
                ui.settingsList({ title: "TACTICAL HUD // CHROME // AUDIO" }, [
                    ui.settingsRow(
                        {
                            id: "settings-tactical-hud",
                            title: "Tactical HUD",
                            description: "Show or hide the tactical HUD window, overlay registration marks, window chrome marks and the prism rail.",
                        },
                        buildHudSettingsControl(view)
                    ),
                    ui.settingsRow(
                        {
                            id: "settings-audio-enabled",
                            title: "Interface audio",
                            description: "Enable or mute Printstream synthetic interface audio cues (PCM16 WAV, 22,050 Hz mono, peak ≤ -12 dBFS).",
                        },
                        ui.row({ gap: 8, align: "center" }, [
                            ui.button({
                                key: "ps-set-cue",
                                text: "TEST PEARLESCENT_6",
                                icon: "printstream-ui:prism",
                                size: "small",
                                variant: "outline",
                                onPress: function (): void {
                                    if (!audioEnabled()) audioStore.Set(true);
                                    playCue("PEARLESCENT_6");
                                },
                            }),
                            ui.switch({
                                key: "ps-set-audio",
                                checked: audioOn,
                                onChange: function (ev: UiEvent): void {
                                    const on = !!(ev && ev.checked);
                                    audioStore.Set(on);
                                    if (on) playCue("LATCH_OK");
                                },
                            }),
                        ])
                    ),
                ]),
                ui.text(
                    "Also in this plugin: Lab panel (PRNTSTRM // LAB), command palette commands, /printstream · /pearl · /hud · /white1 · /black0 · /printstream-spec, @ps mentions, printstream code blocks, the tactical HUD window, and the printstream-ui_control MCP tool.",
                    { size: 9, mono: true, color: "text-weaker", wrap: true }
                ),
            ]);
        });
    }

    // ── HUD window render ───────────────────────────────────────────────────────

    function renderHud(view: View, props: WindowProps): UiNode | null {
        const dark = view.dark;
        const session = routedSession();
        const p: Partial<WindowProps> = props || {};
        const version = coreVersion(
            view,
            ["hud", sessionStamp(session), currentPreset(), effectiveTarget(), Math.round(numOr(p.width, HUD_W)), Math.round(numOr(p.height, HUD_H))].join(":")
        );
        return view.Memo("ps-hud", version, function (): UiNode {
            const sessionNow = session;
            const preset = currentPreset();
            // Explicit sizes (props.width/height) keep the frameless transparent HUD exact.
            const hudW = Math.max(280, Math.round(numOr(p.width, HUD_W)));
            const hudH = Math.max(160, Math.round(numOr(p.height, HUD_H)));
            const title = sessionNow ? shortText(sessionNow.title || sessionNow.id || "Untitled session", 36) : "STANDBY // NO ROUTED SESSION";
            const model = sessionNow
                ? (sessionNow.providerId ? shortText(sessionNow.providerId, 12) + "/" : "") + shortText(sessionNow.modelId || "auto", 20)
                : "PRNTSTRM // 01";
            const status = sessionNow ? (sessionNow.busy ? "BUSY" : (sessionNow.status || "idle").toUpperCase()) : "IDLE";
            const cost = sessionNow ? fmtCost(sessionNow.cost) : "0.00";
            const gripWidths = [196, 162, 196, 124];
            return ui.box({ key: "ps-hud", w: hudW, h: hudH }, [
                ui.canvas({
                    key: "ps-hud-bg",
                    w: hudW,
                    h: hudH,
                    viewBox: [HUD_W, HUD_H],
                    shapes: buildHudShapes(HUD_W, HUD_H, dark),
                    crisp: true,
                    opacity: 1,
                }),
                ui.col({ key: "ps-hud-content", w: hudW, h: hudH, pad: 14, gap: 5, justify: "between" }, [
                    ui.row({ w: "full", align: "center", gap: 6 }, [
                        ui.box({ px: 5, py: 2, radius: 2, fill: "accent" }, [
                            ui.text("XX", { size: 9, mono: true, weight: "bold", color: "text-on-accent", tracking: 0.6 }),
                        ]),
                        ui.text("PRNTSTRM // HUD", { size: 10, mono: true, weight: "bold", color: "text-strong", tracking: 0.9, grow: 1 }),
                        ui.box({ w: 6, h: 6, radius: 3, fill: sessionNow && sessionNow.busy ? "status-warning" : "status-success" }),
                        ui.iconButton({
                            key: "ps-hud-close",
                            icon: "close",
                            size: "small",
                            variant: "ghost",
                            help: "Close the tactical HUD",
                            label: "Close tactical HUD",
                            onPress: closeHud,
                        }),
                    ]),
                    ui.col({ key: "ps-hud-session", w: "full", gap: 1 }, [
                        ui.text(title, { size: 14, weight: "semibold", color: "text-strong", truncate: true }),
                        ui.row({ w: "full", align: "end", gap: 8 }, [
                            ui.col({ gap: 0, grow: 1, minW: 0 }, [
                                ui.text(model, { size: 9, mono: true, color: "text-weak", truncate: true }),
                                ui.text(status + " · " + (preset === "OFF" ? "SHADER OFF" : PRESET_SHORT[preset] + " // " + TARGET_LABELS[effectiveTarget()]), {
                                    size: 8,
                                    mono: true,
                                    color: "text-weaker",
                                    tracking: 0.4,
                                    truncate: true,
                                }),
                            ]),
                            ui.metric({ value: numOr(sessionNow && sessionNow.cost, 0), text: "$" + cost, size: 18, weight: "semibold", tabular: true, color: "text-strong" }),
                        ]),
                    ]),
                    ui.col(
                        { key: "ps-hud-grip", w: "full", gap: 3, align: "end" },
                        gripWidths.map(function (gw: number, i: number): UiNode {
                            return ui.box({ key: "ps-hud-grip-" + i, w: gw, h: 3.5, radius: 2, gradient: PRISM_STOPS, angle: 90 });
                        })
                    ),
                    ui.row({ key: "ps-hud-actions", w: "full", align: "center", gap: 6 }, [
                        ui.button({
                            key: "ps-hud-polarity",
                            text: dark ? "BLACK_0" : "WHITE_1",
                            icon: "appearance",
                            size: "small",
                            variant: "outline",
                            onPress: function (): void {
                                flipPolarity();
                            },
                        }),
                        ui.button({
                            key: "ps-hud-cycle",
                            text: "PEARL // " + PRESET_SHORT[preset],
                            icon: "printstream-ui:prism",
                            size: "small",
                            variant: "outline",
                            onPress: function (): void {
                                cyclePreset();
                            },
                        }),
                        ui.spacer(),
                        ui.button({
                            key: "ps-hud-lab",
                            text: "LAB",
                            icon: "printstream-ui:xx-eyes",
                            size: "small",
                            variant: "ghost",
                            onPress: function (): void {
                                openLab();
                            },
                        }),
                    ]),
                ]),
            ]);
        });
    }

    // ── Code block: ```printstream spec card ────────────────────────────────────

    function renderSpecCard(view: View, props: CodeBlockProps): UiNode | null {
        const p: Partial<CodeBlockProps> = props || {};
        const code = p.code != null ? String(p.code) : "";
        const rows = parseSpecLines(code);
        const version = coreVersion(
            view,
            ["spec", hashString(code), rows.length, p.streaming ? 1 : 0, p.language || ""].join(":")
        );
        return view.Memo("ps-spec-card", version, function (): UiNode | null {
            if (!rows.length) return null;
            const header: (UiNode | false)[] = [
                ui.box({ px: 5, py: 2, radius: 2, fill: "accent" }, [
                    ui.text("XX", { size: 9, mono: true, weight: "bold", color: "text-on-accent", tracking: 0.6 }),
                ]),
                ui.text("PRNTSTRM // SPEC CARD", { size: 10, mono: true, weight: "bold", color: "text-strong", tracking: 0.8, grow: 1 }),
                p.language ? ui.badge({ text: String(p.language).toUpperCase(), variant: "subtle", mono: true }) : false,
                ui.badge({ text: rows.length + " KEYS", variant: "neutral", mono: true }),
                p.streaming ? ui.badge({ text: "STREAMING", variant: "accent", mono: true }) : false,
            ];
            return ui.col(
                {
                    key: "ps-spec-card",
                    w: "full",
                    my: 4,
                    gap: 0,
                    fill: "surface-1",
                    border: "border-base",
                    borderWidth: 1,
                    radius: 8,
                    clip: true,
                },
                [
                    prismHairline("ps-spec-rail"),
                    ui.row({ w: "full", px: 12, py: 8, gap: 8, align: "center" }, header),
                    ui.box({ w: "full", h: 1, fill: "border-weak" }),
                    ui.col(
                        { key: "ps-spec-rows", w: "full", gap: 0, py: 2 },
                        rows.map(function (r: SpecRow, i: number): UiNode {
                            return ui.row(
                                {
                                    key: "ps-spec-row-" + i,
                                    w: "full",
                                    gap: 10,
                                    px: 12,
                                    py: 4,
                                    align: "start",
                                    fill: i % 2 === 1 ? "surface-2" : "surface-1",
                                },
                                [
                                    ui.text(r.key, { size: 9, mono: true, weight: "semibold", color: "text-weak", w: 112, tracking: 0.6, wrap: true }),
                                    ui.text(r.value, { size: 11, mono: true, color: "text-strong", grow: 1, wrap: true, tabular: true, selectable: true }),
                                ]
                            );
                        })
                    ),
                ]
            );
        });
    }

    // ── Mention provider (@ps) ──────────────────────────────────────────────────

    function publicMention(item: PsMentionEntry): MentionItem {
        return { id: item.id, label: item.label, description: item.description, text: item.text, note: item.note };
    }

    function queryMentions(text: string): MentionItem[] {
        const raw = String(text == null ? "" : text).trim().toLowerCase();
        const tokens = raw.split(/\s+/).filter(Boolean);
        if (!tokens.length) return PS_MENTIONS.map(publicMention);
        return PS_MENTIONS.filter(function (item: PsMentionEntry): boolean {
            const hay = (item.label + " " + item.description + " " + item.keywords.join(" ")).toLowerCase();
            return tokens.every(function (t: string): boolean {
                return hay.indexOf(t) !== -1;
            });
        })
            .slice(0, 12)
            .map(publicMention);
    }

    // ── Wiring: stores, signals, shaders, embed, hud ────────────────────────────

    initializeStores();

    [presetStore, targetStore, intensityStore, speedStore, edgeStore, dotsStore, railStore, filterStore, overlayStore, chromeTopStore, chromeBottomStore, chromeExtrasStore, chromeSidebarFooterStore, audioStore, appActionValue, appActionMem].forEach(function (cell: StoreValue<unknown>): void {
        connect(cell && cell.Changed, function (): void {
            changed.Fire();
        });
    });
    [presetStore, targetStore, intensityStore, speedStore, edgeStore, dotsStore, railStore, filterStore].forEach(function (cell: StoreValue<unknown>): void {
        connect(cell && cell.Changed, function (): void {
            applyShaderState();
        });
    });
    [presetStore, targetStore, filterStore, overlayStore, chromeTopStore, chromeBottomStore, chromeExtrasStore, chromeSidebarFooterStore, audioStore].forEach(function (cell: StoreValue<unknown>): void {
        connect(cell && cell.Changed, function (): void {
            postEmbedState({ type: "state" });
        });
    });
    connect(Theme && Theme.Changed, function (): void {
        applyShaderState();
        pushHoloUniforms();
        if (surfaceImage) pushSurfaceFrame(true);
        postEmbedState({ type: "theme" });
        changed.Fire();
    });
    connect(Sessions && Sessions.Changed, function (): void {
        changed.Fire();
    });
    connect(Sessions && Sessions.RoutedChanged, function (): void {
        changed.Fire();
    });
    connect(Windows && Windows.Changed, function (): void {
        changed.Fire();
    });
    connect(Embeds && Embeds.Changed, function (): void {
        changed.Fire();
    });
    connect(Embeds && Embeds.Message, function (id: string, payload: unknown): void {
        if (embedId && id === embedId) handleEmbedPayload(payload);
    });
    connect(appActionValue && appActionValue.Changed, handleAppActionPayload);
    connect(appActionMem && appActionMem.Changed, handleAppActionPayload);
    // Do not replay the last app-half action when this window mounts.
    try {
        actionState.lastStamp = stateStamp(appActionValue && typeof appActionValue.Get === "function" ? appActionValue.Get() : null);
    } catch (_err) {
        actionState.lastStamp = "";
    }

    loadShaders();
    ensureSurface();
    applyShaderState();

    // ── Contributions ───────────────────────────────────────────────────────────

    // 1. Theme
    track(ctx.AddTheme(PRINTSTREAM_THEME));

    // 2. Shell slots
    track(ctx.AddSlot({ id: "top-strip", at: "window.top", order: 10, render: renderTopStrip }));
    track(ctx.AddSlot({ id: "chassis-footer", at: "window.bottom", order: 10, render: renderBottom }));
    track(ctx.AddSlot({ id: "overlay-marks", at: "window.overlay", order: 0, render: renderOverlay }));
    track(ctx.AddSlot({ id: "sidebar-head", at: "sidebar.header", order: 20, render: renderSidebarHeader }));
    track(ctx.AddSlot({ id: "sidebar-foot", at: "sidebar.footer", order: 20, render: renderSidebarFooter }));
    track(ctx.AddSlot({ id: "composer-rail", at: "composer.before", order: 10, render: renderComposerBefore }));
    track(ctx.AddSlot({ id: "turn-stamp", at: "session.message.footer", order: 10, render: renderMessageFooter }));

    // 3. Titlebar polarity pill
    track(
        ctx.AddTitlebarItem({
            id: "polarity",
            alwaysInTitlebar: true,
            show: function (): TitlebarItemView {
                const dark = isDark();
                return {
                    label: dark ? "BLACK_0" : "WHITE_1",
                    title: dark ? "Polarity BLACK_0 — click for WHITE_1" : "Polarity WHITE_1 — click for BLACK_0",
                    icon: "appearance",
                    pressed: false,
                };
            },
            run: function (): void {
                flipPolarity();
            },
        })
    );

    // 4. Composer pill intentionally omitted to keep the composer clean.

    // 5. Lab side panel (5 tabs)
    track(
        ctx.AddPanel({
            id: "lab",
            title: "PRNTSTRM // LAB",
            description: "PEARLESCENT_6 shader, vector canvas, tokens, audio, embed CSS & limits audit",
            icon: "printstream-ui:xx-eyes",
            width: 440,
            order: 40,
            mobile: { title: "Printstream Lab", order: 40, kind: "drawer", icon: "printstream-ui:xx-eyes" },
            onFocus: function (): void {
                labRenderActive = true;
                if (labTab === "vector") {
                    ensureSurface(true);
                    if (surfaceAuto) startSurfaceLoop();
                }
                if (labTab === "embed") ensureEmbed();
            },
            onClose: function (): void {
                labRenderActive = false;
                changed.Fire();
            },
            render: renderLab,
        })
    );

    // 6. Floating frameless HUD window
    try {
        const hudContribution = ctx.AddWindow({
            id: "hud",
            title: "PRNTSTRM // HUD",
            width: HUD_W,
            height: HUD_H,
            minWidth: 320,
            minHeight: 176,
            resizable: false,
            alwaysOnTop: true,
            frameless: true,
            transparent: true,
            render: renderHud,
            onClose: function (): void {
                changed.Fire();
            },
        });
        if (hudContribution) {
            track(hudContribution);
            hudRegistered = true;
        }
    } catch (err) {
        console.warn("[printstream-ui] ctx.AddWindow(hud) unavailable: " + errMsg(err));
        hudRegistered = false;
    }

    // 7. Code block renderer + COPY SPEC action
    track(
        ctx.AddCodeBlock({
            id: "spec-card",
            languages: ["printstream", "prntstrm"],
            render: renderSpecCard,
        })
    );
    track(
        ctx.AddCodeBlockAction({
            id: "copy-spec",
            languages: ["printstream", "prntstrm"],
            icon: "copy",
            title: "[COPY SPEC] Copy Printstream spec as JSON",
            order: 5,
            run: function (props: CodeBlockProps): void {
                const rows = parseSpecLines(props && props.code);
                const payload = {
                    kind: "printstream-spec",
                    language: (props && props.language) || "printstream",
                    keys: rows.length,
                    spec: rows,
                };
                copyText(JSON.stringify(payload, null, 2), "PRINTSTREAM // SPEC COPIED", rows.length + " keys copied to the clipboard");
            },
        })
    );

    // 8. Mention provider
    track(
        ctx.AddMentionProvider({
            id: "ps",
            label: "Printstream",
            icon: "printstream-ui:xx-eyes",
            prefix: "ps",
            query: function (text: string): MentionItem[] {
                return queryMentions(text);
            },
        })
    );

    // 9. Dialog: HANDLE_WITH_CARE; spec modal
    track(
        ctx.AddDialog({
            id: "care-modal",
            title: "HANDLE_WITH_CARE;",
            size: "normal",
            radius: 10,
            render: renderCareModal,
        })
    );

    // 10. Popover: quick shader / polarity deck
    track(
        ctx.AddPopover({
            id: "quick-deck",
            title: "PEARL // QUICK DECK",
            width: 304,
            render: renderQuickDeck,
        })
    );

    // 11. Settings page (matches plugin.toml [[settings_search]] ids)
    track(
        ctx.AddSettingsPage({
            id: "printstream",
            title: "Printstream UI",
            description: "WHITE_1 / BLACK_0 polarity, the PEARLESCENT_6 WGSL shader, ColorMatrix filter, tactical HUD and interface audio.",
            icon: "printstream-ui:xx-eyes",
            entries: [
                {
                    id: "settings-shader-preset",
                    title: "PEARLESCENT_6 shader",
                    description: "Choose the live shader preset, target surface, sheen intensity, sweep speed, edge glint, proof-sheet dots and prism rail.",
                    keywords: "printstream shader wgsl pearlescent 6 clearcoat subtle off edge glint dots rail holo iridescent film sweep",
                },
                {
                    id: "settings-theme-polarity",
                    title: "Theme polarity (WHITE_1 / BLACK_0)",
                    description: "Flip between WHITE_1 pearl light and BLACK_0 void dark.",
                    keywords: "printstream theme polarity white1 black0 light dark mode scheme monochrome appearance",
                },
                {
                    id: "settings-tactical-hud",
                    title: "Tactical HUD",
                    description: "Show or hide the tactical HUD, overlay marks, prism rail and chrome marks.",
                    keywords: "printstream hud overlay marks crosshair chrome rail barcode tactical telemetry",
                },
                {
                    id: "settings-audio-enabled",
                    title: "Interface audio",
                    description: "Enable or mute Printstream interface audio cues.",
                    keywords: "printstream audio sound mute cues clicks volume",
                },
            ],
            render: renderSettings,
        })
    );

    // 12. Host menus: session.panel, composer.add, session.message
    track(
        ctx.AddMenuItem({
            id: "open-lab",
            menu: "session.panel",
            title: "Printstream // Lab",
            description: "PEARLESCENT_6 shader, vector canvas, tokens, embed CSS & limits audit",
            icon: "printstream-ui:xx-eyes",
            order: 50,
            keybind: PLUGIN_ID + ".lab",
            opened: function (): boolean {
                return panelStateIsOpen();
            },
            run: function (): void {
                openLab();
            },
        })
    );
    track(
        ctx.AddMenuItem({
            id: "insert-care",
            menu: "composer.add",
            title: "Printstream // Insert HANDLE_WITH_CARE; motif",
            icon: "printstream-ui:boxed-heart",
            order: 60,
            run: function (): void {
                const motif = "HANDLE_WITH_CARE; ";
                if (Composer && typeof Composer.InsertText === "function") {
                    try {
                        Composer.InsertText(motif);
                        if (typeof Composer.Focus === "function") Composer.Focus();
                        toast("PRINTSTREAM // MOTIF", "Inserted HANDLE_WITH_CARE; into the composer.", { icon: "printstream-ui:boxed-heart", duration: 1.8 });
                        playCue("KEY_PRINT_01");
                    } catch (err) {
                        toast("PRINTSTREAM // MOTIF", "Insert failed: " + errMsg(err), { variant: "error" });
                    }
                } else {
                    copyText(motif.trim(), "PRINTSTREAM // MOTIF COPIED", "Composer unavailable — motif copied to clipboard.");
                }
            },
        })
    );
    track(
        ctx.AddMenuItem({
            id: "copy-turn-stamp",
            menu: "session.message",
            title: "Printstream // Copy Turn Stamp",
            icon: "printstream-ui:barcode",
            order: 70,
            run: function (messageId: string, context?: MessageMenuContext): void {
                const ctxInfo: Partial<MessageMenuContext> = context || {};
                const stamp = "PRNTSTRM // " + (ctxInfo.role || "message").toUpperCase() + " // " + (ctxInfo.sessionId || "session") + " // " + (messageId || "");
                const body = ctxInfo.text ? "\n" + shortText(ctxInfo.text, 160) : "";
                copyText(stamp + body, "PRINTSTREAM // TURN STAMP COPIED", shortText(stamp, 80));
            },
        })
    );

    // 13. Commands (palette + keybinds + slash)
    track(
        ctx.AddCommand({
            id: "lab",
            title: "Printstream: Open Lab",
            description: "Open the Printstream UI Lab panel (shader, vector canvas, tokens, audio, embed CSS, limits audit)",
            keywords: "printstream prntstrm lab panel shader canvas tokens embed limits",
            group: "Printstream",
            order: 10,
            section: "navigation",
            bind: "mod+alt+p",
            editable: true,
            slash: { name: "printstream", arguments: true },
            run: function (input?: string): void {
                openLab(input && String(input).trim() ? String(input).trim() : "");
            },
        })
    );
    track(
        ctx.AddCommand({
            id: "cycle-shader",
            title: "Printstream: Cycle PEARLESCENT_6 Shader Preset",
            description: "Step through OFF → PEARL_SUBTLE → PEARL_CLEARCOAT → PRISM_EDGE → PROOF_MONO",
            keywords: "printstream pearlescent 6 shader preset wgsl cycle subtle clearcoat edge mono off",
            group: "Printstream",
            order: 11,
            bind: "mod+alt+s",
            editable: true,
            slash: { name: "pearl" },
            run: function (): PresetName {
                return cyclePreset();
            },
        })
    );
    track(
        ctx.AddCommand({
            id: "toggle-hud",
            title: "Printstream: Toggle Tactical HUD",
            description: "Open or close the frameless 340×184 Printstream telemetry HUD",
            keywords: "printstream hud tactical window telemetry floating",
            group: "Printstream",
            order: 12,
            section: "navigation",
            bind: "mod+alt+h",
            editable: true,
            slash: { name: "hud" },
            run: function (): boolean {
                return toggleHud();
            },
        })
    );
    track(
        ctx.AddCommand({
            id: "white1",
            title: "Printstream: Polarity WHITE_1 (Pearl Light)",
            description: "Switch the theme scheme to light — WHITE_1 #F4F4F1 with ink",
            keywords: "printstream white1 pearl light polarity theme",
            group: "Printstream",
            order: 13,
            slash: { name: "white1" },
            run: function (): void {
                setScheme("light");
            },
        })
    );
    track(
        ctx.AddCommand({
            id: "black0",
            title: "Printstream: Polarity BLACK_0 (Void Dark)",
            description: "Switch the theme scheme to dark — BLACK_0 #0B0B0D with chalk",
            keywords: "printstream black0 void dark polarity theme",
            group: "Printstream",
            order: 14,
            slash: { name: "black0" },
            run: function (): void {
                setScheme("dark");
            },
        })
    );
    track(
        ctx.AddCommand({
            id: "care-modal",
            title: "Printstream: HANDLE_WITH_CARE; Spec & Controls",
            description: "Open the Printstream spec sheet, care notes and control bindings",
            keywords: "printstream care handle spec modal controls about",
            group: "Printstream",
            order: 15,
            slash: { name: "printstream-spec" },
            run: function (): void {
                openCareModal();
            },
        })
    );

    // 14. Client MCP tool: agent-driven control
    track(
        ctx.AddMcpTool<McpControlArgs, McpControlResult>({
            name: "control",
            description:
                "Control the Printstream UI plugin in this window: flip theme polarity (light = WHITE_1, dark = BLACK_0, system), switch the PEARLESCENT_6 WGSL shader preset or target, choose the ColorMatrix filter, open the Lab panel, toggle the tactical HUD, toggle overlay marks, play a synthesized audio cue, or read the state snapshot.",
            inputSchema: {
                type: "object",
                properties: {
                    action: {
                        type: "string",
                        enum: ["get-state", "set-polarity", "set-preset", "set-target", "set-filter", "open-lab", "toggle-hud", "toggle-overlay", "play-cue"],
                        description: "Operation to run. Optional when a typed argument (polarity/preset/target/filter/cue/enabled) implies one.",
                    },
                    polarity: { type: "string", enum: ["light", "dark", "system"], description: "light = WHITE_1, dark = BLACK_0, system = follow the OS." },
                    preset: { type: "string", enum: PRESET_ORDER.slice(), description: "PEARLESCENT_6 shader preset." },
                    target: { type: "string", enum: TARGETS.slice(), description: "Shell region for the window shader and ColorMatrix filter; off detaches." },
                    filter: { type: "string", enum: FILTER_ORDER.slice(), description: "Zero-layer ColorMatrix filter." },
                    cue: { type: "string", enum: CUE_NAMES.slice(), description: "Synthesized WAV cue to play." },
                    enabled: { type: "boolean", description: "For toggle-overlay: true shows registration marks, false hides them." },
                    tab: { type: "string", enum: ["gpu", "vector", "tokens", "embed", "limits"], description: "For open-lab: Lab tab to select." },
                },
                additionalProperties: false,
            },
            call: function (args: McpControlArgs): McpControlResult {
                return mcpControl(args);
            },
        })
    );

    // ── Cleanup ─────────────────────────────────────────────────────────────────

    function dispose(): void {
        if (disposed) return;
        disposed = true;
        labRenderActive = false;
        holoState.hovered = false;
        surfaceAuto = false;

        // Withdraw contributions first so no render callback runs mid-teardown.
        for (let i = contributions.length - 1; i >= 0; i--) withdrawHandle(contributions[i]);
        contributions.length = 0;

        // GPU: window shader/filter handles, shaders, live uniform blocks.
        withdrawHandle(windowShaderHandle);
        windowShaderHandle = null;
        withdrawHandle(windowFilterHandle);
        windowFilterHandle = null;
        appliedShaderKey = "";
        appliedFilterKey = "";
        if (Shaders) {
            if (shaderIds.pearl && typeof Shaders.Release === "function") {
                try {
                    Shaders.Release(shaderIds.pearl);
                } catch (_err) {
                    // ignore
                }
            }
            if (shaderIds.holo && typeof Shaders.Release === "function") {
                try {
                    Shaders.Release(shaderIds.holo);
                } catch (_err) {
                    // ignore
                }
            }
            if (uniformIds.pearl && typeof Shaders.ReleaseUniforms === "function") {
                try {
                    Shaders.ReleaseUniforms(uniformIds.pearl);
                } catch (_err) {
                    // ignore
                }
            }
            if (uniformIds.holo && typeof Shaders.ReleaseUniforms === "function") {
                try {
                    Shaders.ReleaseUniforms(uniformIds.holo);
                } catch (_err) {
                    // ignore
                }
            }
        }
        shaderIds.pearl = null;
        shaderIds.holo = null;
        uniformIds.pearl = null;
        uniformIds.holo = null;

        // Framebuffer surface.
        if (surfaceImage && Images && typeof Images.Release === "function") {
            try {
                Images.Release(surfaceImage);
            } catch (_err) {
                // ignore
            }
        }
        surfaceImage = null;

        // Embed: scoped CSS, then the isolated web surface.
        if (embedId && Embeds) {
            if (embedCssKey && typeof Embeds.RemoveCss === "function") {
                try {
                    Embeds.RemoveCss(embedId, embedCssKey);
                } catch (_err) {
                    // ignore
                }
            }
            if (typeof Embeds.Close === "function") {
                try {
                    Embeds.Close(embedId);
                } catch (_err) {
                    // ignore
                }
            }
        }
        embedId = null;
        embedCssKey = null;
        embedPending = false;

        // Auxiliary HUD window.
        if (hudRegistered && Windows && typeof Windows.Close === "function") {
            try {
                Windows.Close("hud");
            } catch (_err) {
                // ignore
            }
        }
        hudRegistered = false;

        // Signal connections.
        for (let i = 0; i < connections.length; i++) {
            try {
                if (connections[i] && typeof connections[i].Disconnect === "function") connections[i].Disconnect();
            } catch (_err) {
                // ignore
            }
        }
        connections.length = 0;
    }

    connect(ctx.Disposing, dispose);

    // Initial quiet RPC ping so the chassis badge and audit tab show a live status.
    try {
        task.delay(1.4, function (): void {
            if (!disposed) runPing(false);
        });
    } catch (_err) {
        // scheduling is best-effort
    }
});
