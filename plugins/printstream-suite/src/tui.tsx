import { Plugin, usePlugin } from "@opencode/plugin/tui"
import type { Destination, PanelInput } from "@opencode/plugin/tui/context"
import { For, Show, createMemo, createSignal } from "solid-js"
import type { Accessor } from "solid-js"
import type { Store } from "solid-js/store"
import {
  BoxRenderable,
  CodeRenderable,
  RGBA,
  StyledText,
  SyntaxStyle,
  TextAttributes,
  TextRenderable,
} from "@opentui/core"
import type { MarkdownCodeBlock } from "@opentui/core"
import {
  PRINTSTREAM_HARD_LIMITS,
  PRINTSTREAM_POLARITIES,
  PRINTSTREAM_PRESETS,
  PrintstreamRpc,
  isPrintstreamPolarity,
  isPrintstreamPreset,
} from "./rpc.js"
import type { PrintstreamPolarity, PrintstreamPreset } from "./rpc.js"

// ─────────────────────────────────────────────────────────────────────────────
// Identity, copy, and palette
// ─────────────────────────────────────────────────────────────────────────────

const PANEL_NAME = "printstream.lab"
const ROUTE_NAME = "printstream"
const DEFAULT_PRESET: PrintstreamPreset = "PEARL_SUBTLE"
const DEFAULT_SYSTEM_TAG = "XX PRNTSTRM // 01"
const HEARTBEAT_MS = 12_000

const PRESET_DETAILS: Record<PrintstreamPreset, string> = {
  OFF: "Raw terminal · no finish treatment",
  PEARL_SUBTLE: "Soft pearl sheen · low-diffusion default",
  PEARL_CLEARCOAT: "High-gloss clearcoat · crisp specular lift",
  PRISM_EDGE: "Spectral edge split · full six-cell prism",
  PROOF_MONO: "Press proof · monochrome ink only",
}

// PEARLESCENT_6 holo inks (BLACK_0) and their light-safe counterparts (WHITE_1).
const PRISM_DARK_HEX = ["#4CE6F2", "#8FB8FF", "#B7A6FF", "#FF8CC8", "#FFD98A", "#7BE0AE"] as const
const PRISM_LIGHT_HEX = ["#0A6A7E", "#1B56A6", "#5A3CC8", "#AE2265", "#7D5200", "#0A6B4E"] as const
const PRISM_DARK = PRISM_DARK_HEX.map((hex) => RGBA.fromHex(hex))
const PRISM_LIGHT = PRISM_LIGHT_HEX.map((hex) => RGBA.fromHex(hex))

const CURATED_THEME_TOKENS: ReadonlyArray<{ readonly label: string; readonly path: readonly string[] }> = [
  { label: "text.base", path: ["text", "base"] },
  { label: "text.muted", path: ["text", "muted"] },
  { label: "text.action.primary", path: ["text", "action", "primary", "base"] },
  { label: "text.feedback.success", path: ["text", "feedback", "success", "base"] },
  { label: "text.feedback.error", path: ["text", "feedback", "error", "base"] },
  { label: "background.base", path: ["background", "base"] },
  { label: "background.raised", path: ["background", "raised", "base"] },
  { label: "border.base", path: ["border", "base"] },
  { label: "hue.accent.500", path: ["hue", "accent", "500"] },
  { label: "diff.text.added", path: ["diff", "text", "added"] },
  { label: "diff.text.removed", path: ["diff", "text", "removed"] },
  { label: "syntax.keyword", path: ["syntax", "keyword"] },
  { label: "syntax.function", path: ["syntax", "function"] },
  { label: "syntax.string", path: ["syntax", "string"] },
  { label: "markdown.heading", path: ["markdown", "heading"] },
  { label: "markdown.code", path: ["markdown", "code"] },
]

const SESSION_ID_WIDTH = 12
const SESSION_TITLE_MIN = 16
const SESSION_TITLE_MAX = 52

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type TuiContext = ReturnType<typeof usePlugin>
type TuiTheme = TuiContext["theme"]

interface PrintstreamSettings {
  preset: string
  chrome: boolean
  compact: boolean
}

interface PrintstreamAudit {
  surfaces: number
  guiSlots: number
  tuiSlots: number
  themeTokensDesktop: number
  themeTokensTui: number
  hardLimits: string[]
}

type RpcLinkStatus = "connecting" | "synced" | "offline"

interface LinkState {
  status: RpcLinkStatus
  activeClients: number
  updatedAt: string
  systemTag: string
  lastSource: string
  detail: string | undefined
}

interface RemoteState {
  preset: PrintstreamPreset
  polarity: PrintstreamPolarity
  activeClients: number
  updatedAt: string
  systemTag: string
}

interface ThemeSwatch {
  label: string
  color: RGBA
  hex: string
}

interface PrintstreamController {
  readonly settings: Store<PrintstreamSettings>
  readonly preset: Accessor<PrintstreamPreset>
  readonly polarity: Accessor<PrintstreamPolarity>
  readonly link: Accessor<LinkState>
  readonly audit: Accessor<PrintstreamAudit | undefined>
  readonly limits: Accessor<readonly string[]>
  readonly busy: Accessor<boolean>
  readonly systemTag: Accessor<string>
  readonly backLabel: Accessor<string>
  setPreset(nextPreset: string, nextPolarity?: PrintstreamPolarity): Promise<boolean>
  flipPolarity(): void
  toggleChrome(): void
  toggleCompact(): void
  refresh(): Promise<void>
  openLab(): void
  openDashboard(): void
  goBack(): void
  openPresetPicker(): Promise<void>
  openControlDeck(): void
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers
// ─────────────────────────────────────────────────────────────────────────────

function prismInks(mode: "light" | "dark"): readonly RGBA[] {
  // Pick inks for the surface they sit on: light-safe inks on pearl light
  // themes, PEARLESCENT_6 holo inks on void dark themes.
  return mode === "light" ? PRISM_LIGHT : PRISM_DARK
}

function polarityTag(polarity: PrintstreamPolarity): "WHITE_1" | "BLACK_0" {
  return polarity === "light" ? "WHITE_1" : "BLACK_0"
}

function presetTone(preset: PrintstreamPreset, theme: TuiTheme): RGBA {
  switch (preset) {
    case "OFF":
      return theme.text.muted
    case "PEARL_SUBTLE":
      return theme.text.base
    case "PEARL_CLEARCOAT":
      return theme.text.feedback.info.base
    case "PRISM_EDGE":
      return theme.text.action.primary.base
    case "PROOF_MONO":
      return theme.text.feedback.success.base
  }
}

function linkTone(status: RpcLinkStatus, theme: TuiTheme): RGBA {
  if (status === "synced") return theme.text.feedback.success.base
  if (status === "connecting") return theme.text.feedback.warning.base
  return theme.text.feedback.error.base
}

function linkLabel(status: RpcLinkStatus, busy = false): string {
  if (busy) return "◌ APPLYING"
  if (status === "synced") return "● SYNCED"
  if (status === "connecting") return "◌ CONNECTING"
  return "○ OFFLINE · LOCAL"
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

function isRgbaLike(value: unknown): value is RGBA {
  if (value instanceof RGBA) return true
  if (typeof value !== "object" || value === null) return false
  const candidate = value as { toInts?: unknown; map?: unknown }
  return typeof candidate.toInts === "function" && typeof candidate.map === "function"
}

function rgbaHex(color: RGBA): string {
  const [red, green, blue] = color.toInts()
  const part = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, "0")
  return `#${part(red)}${part(green)}${part(blue)}`.toUpperCase()
}

function collectThemeColors(
  value: unknown,
  out: RGBA[] = [],
  seen: WeakSet<object> = new WeakSet(),
  depth = 0,
): RGBA[] {
  if (isRgbaLike(value)) {
    // `categorical` aliases scales already present under `hue`; count each
    // resolved RGBA token once.
    if (!seen.has(value)) {
      seen.add(value)
      out.push(value)
    }
    return out
  }
  if (value === null || typeof value !== "object" || depth > 8) return out
  if (seen.has(value)) return out
  seen.add(value)
  if (Array.isArray(value)) {
    for (const child of value) collectThemeColors(child, out, seen, depth + 1)
  } else {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === "surface" || typeof child === "function") continue
      collectThemeColors(child, out, seen, depth + 1)
    }
  }
  return out
}

function countThemeTokens(theme: TuiTheme): number {
  return collectThemeColors(theme).length
}

function readTokenAt(value: unknown, path: readonly string[]): RGBA | undefined {
  let current: unknown = value
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return isRgbaLike(current) ? current : undefined
}

function readThemeSwatches(theme: TuiTheme): ThemeSwatch[] {
  return CURATED_THEME_TOKENS.flatMap(({ label, path }) => {
    const color = readTokenAt(theme, path)
    return color ? [{ label, color, hex: rgbaHex(color) }] : []
  })
}

function clip(value: string, max: number): string {
  if (max <= 0) return ""
  if (value.length <= max) return value
  if (max === 1) return "…"
  return value.slice(0, max - 1) + "…"
}

function sessionIdColumn(sessionID: string): string {
  if (sessionID.length === SESSION_ID_WIDTH) return sessionID
  if (sessionID.length < SESSION_ID_WIDTH) return sessionID.padEnd(SESSION_ID_WIDTH)
  return "…" + sessionID.slice(-(SESSION_ID_WIDTH - 1))
}

function sessionTableHeader(titleWidth: number): string {
  return (
    " #  " +
    "SESSION ID".padEnd(SESSION_ID_WIDTH) +
    "  " +
    "TITLE".padEnd(titleWidth) +
    "  " +
    "STATE".padEnd(7) +
    "  " +
    "COST".padStart(9) +
    "  " +
    "UPDATED"
  )
}

function formatUsd(value: number): string {
  return `$${(Number.isFinite(value) ? value : 0).toFixed(4)}`
}

function formatTokens(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0"
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(Math.round(value))
}

function clockFromMs(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "--:--:--"
  const date = new Date(value)
  const pad = (part: number) => String(part).padStart(2, "0")
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function clockFromIso(value: string): string {
  if (!value) return "--:--:--"
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? "--:--:--" : clockFromMs(parsed)
}

function parseRemoteState(value: unknown, fallbackUpdatedAt: string): RemoteState | undefined {
  const record = asRecord(value)
  if (!record || !isPrintstreamPreset(record.preset)) return undefined
  return {
    preset: record.preset,
    polarity: isPrintstreamPolarity(record.polarity) ? record.polarity : "light",
    activeClients: Math.max(0, Math.round(numberOr(record.activeClients, 0))),
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : fallbackUpdatedAt,
    systemTag:
      typeof record.systemTag === "string" && record.systemTag.length > 0
        ? record.systemTag
        : DEFAULT_SYSTEM_TAG,
  }
}

function parseAudit(value: unknown): PrintstreamAudit | undefined {
  const record = asRecord(value)
  if (!record) return undefined
  return {
    surfaces: Math.max(0, Math.round(numberOr(record.surfaces, 0))),
    guiSlots: Math.max(0, Math.round(numberOr(record.guiSlots, 0))),
    tuiSlots: Math.max(0, Math.round(numberOr(record.tuiSlots, 0))),
    themeTokensDesktop: Math.max(0, Math.round(numberOr(record.themeTokensDesktop, 0))),
    themeTokensTui: Math.max(0, Math.round(numberOr(record.themeTokensTui, 0))),
    hardLimits: Array.isArray(record.hardLimits)
      ? record.hardLimits.filter((entry): entry is string => typeof entry === "string")
      : [],
  }
}

function asRpcFailure(error: unknown): { type: string; message: string | undefined } | undefined {
  const record = asRecord(error)
  if (!record || typeof record.type !== "string") return undefined
  return {
    type: record.type,
    message: typeof record.message === "string" ? record.message : undefined,
  }
}

function errorDetail(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === "string" && error.length > 0) return error
  return asRpcFailure(error)?.message ?? "Server RPC unavailable"
}

// ─────────────────────────────────────────────────────────────────────────────
// Native OpenTUI renderer for ```printstream markdown blocks
// ─────────────────────────────────────────────────────────────────────────────

let codeBlockSequence = 0

function buildPrintstreamCodeBlock(
  context: TuiContext,
  block: MarkdownCodeBlock,
  syntaxStyle: SyntaxStyle,
  mode: "light" | "dark",
): BoxRenderable {
  const theme = context.theme
  const id = `printstream-code-${++codeBlockSequence}`

  const root = new BoxRenderable(context.renderer, {
    id,
    flexDirection: "column",
    width: "100%",
    flexShrink: 0,
    border: true,
    borderStyle: "rounded",
    borderColor: theme.border.base,
    backgroundColor: theme.background.raised.base,
    paddingX: 1,
    rowGap: 0,
  })

  try {
    const headerText = new StyledText([
      { __isChunk: true, text: "▌ ", fg: theme.text.action.primary.base },
      { __isChunk: true, text: "PRNTSTRM", fg: theme.text.base, attributes: TextAttributes.BOLD },
      { __isChunk: true, text: " // PROOF BLOCK", fg: theme.text.muted },
      { __isChunk: true, text: block.closed ? "  [closed]" : "  [streaming]", fg: theme.text.faint },
    ])
    const header = new TextRenderable(context.renderer, {
      id: `${id}-header`,
      content: headerText,
      flexShrink: 0,
    })
    root.add(header)

    const code = new CodeRenderable(context.renderer, {
      id: `${id}-code`,
      content: block.text.replace(/\s+$/, "") || " ",
      syntaxStyle,
      fg: theme.text.base,
      bg: theme.background.raised.base,
      width: "100%",
      flexShrink: 0,
      wrapMode: "word",
      drawUnstyledText: true,
      selectable: true,
    })
    root.add(code)

    const footerText = new StyledText([
      { __isChunk: true, text: "PEARLESCENT_6 ", fg: theme.text.faint },
      ...prismInks(mode).map((color) => ({ __isChunk: true as const, text: "▰", fg: color })),
      { __isChunk: true, text: "  WHITE_1; BLACK_1; PEARLESCENT_1;", fg: theme.text.faint },
    ])
    const footer = new TextRenderable(context.renderer, {
      id: `${id}-footer`,
      content: footerText,
      flexShrink: 0,
    })
    root.add(footer)

    return root
  } catch (error) {
    root.destroyRecursively()
    throw error
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Presentational components
// ─────────────────────────────────────────────────────────────────────────────

function PrismBar(props: { mode: "light" | "dark" }) {
  return (
    <span>
      <For each={prismInks(props.mode)}>{(color) => <span style={{ fg: color }}>▰</span>}</For>
    </span>
  )
}

function HomeFooterStatus(props: { ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme
  const tagColor = () =>
    props.ps.polarity() === "light" ? theme().text.base : theme().text.action.primary.base

  return (
    <Show when={props.ps.settings.chrome}>
      <text fg={theme().text.faint}>
        <span style={{ fg: theme().text.base }}>{props.ps.systemTag()}</span>
        <span> · </span>
        <span style={{ fg: tagColor() }}>{polarityTag(props.ps.polarity())}</span>
        <span> · </span>
        <Show when={!props.ps.settings.compact}>
          <span style={{ fg: theme().text.muted }}>PEARLESCENT_6 </span>
        </Show>
        <PrismBar mode={context.themeMode} />
      </text>
    </Show>
  )
}

function PromptFooterStatus(props: { ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme

  return (
    <Show when={props.ps.settings.chrome}>
      <text>
        <span style={{ fg: theme().text.faint }}>[</span>
        <span style={{ fg: presetTone(props.ps.preset(), theme()) }}>{props.ps.preset()}</span>
        <span style={{ fg: theme().text.faint }}>]</span>
        <span style={{ fg: theme().text.muted }}> /// </span>
        <span style={{ fg: theme().text.base }}>_steady_aim;</span>
        <Show when={props.ps.link().status === "offline" && !props.ps.settings.compact}>
          <span style={{ fg: theme().text.feedback.warning.base }}>  LOCAL</span>
        </Show>
      </text>
    </Show>
  )
}

function ComposerTelemetry(props: { ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme
  const prefix = () => (props.ps.settings.compact ? " " : " PRNTSTRM // ")

  return (
    <Show when={props.ps.settings.chrome}>
      <text>
        <span style={{ fg: presetTone(props.ps.preset(), theme()) }}>▌</span>
        <span style={{ fg: theme().text.muted }}>{prefix()}</span>
        <span style={{ fg: theme().text.base }}>{props.ps.preset()}</span>
        <span style={{ fg: theme().text.faint }}> · </span>
        <span style={{ fg: theme().text.action.primary.base }}>{polarityTag(props.ps.polarity())}</span>
        <span style={{ fg: theme().text.faint }}> · </span>
        <PrismBar mode={context.themeMode} />
      </text>
    </Show>
  )
}

function SidebarFooterBadge(props: { ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme

  return (
    <Show when={props.ps.settings.chrome}>
      <text>
        <span style={{ fg: presetTone(props.ps.preset(), theme()) }}>▌▌▌▌</span>
        <span style={{ fg: theme().text.faint }}>▏▏</span>
        <Show when={!props.ps.settings.compact}>
          <span style={{ fg: theme().text.muted }}> PRNTSTRM // 01</span>
        </Show>
      </text>
    </Show>
  )
}

function SectionLabel(props: { index: string; title: string; note?: string }) {
  const context = usePlugin()
  const theme = () => context.theme

  return (
    <text wrapMode="word">
      <span style={{ fg: theme().text.action.primary.base }}>▌ </span>
      <span style={{ fg: theme().text.base }}>
        <b>
          {props.index} // {props.title}
        </b>
      </span>
      <Show when={props.note}>
        <span style={{ fg: theme().text.faint }}> · {props.note}</span>
      </Show>
    </text>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Printstream Control Deck (dialog.show, large + centered)
// ─────────────────────────────────────────────────────────────────────────────

function ControlDeck(props: { ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme
  const audit = () => props.ps.audit()

  context.keymap.layer(() => ({
    mode: "global",
    priority: 40,
    commands: [
      ...PRINTSTREAM_PRESETS.map((candidate, index) => ({
        bind: String(index + 1),
        run: () => {
          void props.ps.setPreset(candidate, props.ps.polarity())
        },
      })),
      {
        bind: "p",
        run: () => props.ps.openPresetPicker(),
      },
      {
        bind: "t",
        run: () => {
          props.ps.flipPolarity()
        },
      },
      {
        bind: "h",
        run: () => {
          props.ps.toggleChrome()
        },
      },
      {
        bind: "m",
        run: () => {
          props.ps.toggleCompact()
        },
      },
      {
        bind: "escape",
        run: () => {
          context.ui.dialog.clear()
        },
      },
    ],
  }))

  return (
    <box flexDirection="column" width="100%" rowGap={1}>
      <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
        <text>
          <span style={{ fg: theme().text.action.primary.base }}>▌</span>
          <span style={{ fg: theme().text.base }}>
            {" "}
            <b>PRNTSTRM // CONTROL DECK</b>
          </span>
        </text>
        <text fg={linkTone(props.ps.link().status, theme())}>
          {linkLabel(props.ps.link().status, props.ps.busy())}
        </text>
      </box>

      <box height={1} border={["bottom"]} borderColor={theme().border.base} flexShrink={0} />

      <box
        flexDirection="column"
        flexShrink={0}
        paddingLeft={1}
        border={["left"]}
        borderColor={presetTone(props.ps.preset(), theme())}
      >
        <text>
          <span style={{ fg: theme().text.faint }}>ACTIVE FINISH  </span>
          <span style={{ fg: presetTone(props.ps.preset(), theme()) }}>
            <b>{props.ps.preset()}</b>
          </span>
          <span style={{ fg: theme().text.faint }}> · </span>
          <span style={{ fg: theme().text.action.primary.base }}>{polarityTag(props.ps.polarity())}</span>
          <span style={{ fg: theme().text.faint }}> · PEARLESCENT_6 </span>
          <PrismBar mode={context.themeMode} />
        </text>
        <text fg={theme().text.muted}>{PRESET_DETAILS[props.ps.preset()]}  /// _steady_aim;</text>
      </box>

      <box flexDirection="column" flexShrink={0}>
        <SectionLabel index="01" title="FINISH PRESETS" note="[1-5] APPLY · KEEPS POLARITY" />
        <For each={PRINTSTREAM_PRESETS}>
          {(candidate, index) => {
            const active = () => props.ps.preset() === candidate
            return (
              <text wrapMode="none">
                <span style={{ fg: active() ? presetTone(candidate, theme()) : theme().text.faint }}>
                  {active() ? "▸ " : "  "}
                  {index() + 1}  {candidate.padEnd(16)}
                </span>
                <span style={{ fg: active() ? theme().text.muted : theme().text.faint }}>
                  {PRESET_DETAILS[candidate]}
                </span>
                <Show when={active()}>
                  <span style={{ fg: theme().text.faint }}>  ACTIVE</span>
                </Show>
              </text>
            )
          }}
        </For>
      </box>

      <box flexDirection="column" flexShrink={0}>
        <text wrapMode="word">
          <span style={{ fg: theme().text.faint }}>CHROME </span>
          <span style={{ fg: props.ps.settings.chrome ? theme().text.feedback.success.base : theme().text.muted }}>
            [{props.ps.settings.chrome ? "ON" : "OFF"}]
          </span>
          <span style={{ fg: theme().text.faint }}>  [H]    COMPACT </span>
          <span style={{ fg: props.ps.settings.compact ? theme().text.feedback.success.base : theme().text.muted }}>
            [{props.ps.settings.compact ? "ON" : "OFF"}]
          </span>
          <span style={{ fg: theme().text.faint }}>  [M]    POLARITY </span>
          <span style={{ fg: theme().text.action.primary.base }}>{polarityTag(props.ps.polarity())}</span>
          <span style={{ fg: theme().text.faint }}>  [T]</span>
        </text>
        <text wrapMode="word">
          <span style={{ fg: theme().text.faint }}>AUDIT  </span>
          <span style={{ fg: theme().text.muted }}>SURFACES </span>
          <span style={{ fg: theme().text.base }}>{audit()?.surfaces ?? "—"}</span>
          <span style={{ fg: theme().text.faint }}> · GUI SLOTS </span>
          <span style={{ fg: theme().text.base }}>{audit()?.guiSlots ?? "—"}</span>
          <span style={{ fg: theme().text.faint }}> · TUI SLOTS </span>
          <span style={{ fg: theme().text.base }}>{audit()?.tuiSlots ?? "—"}</span>
          <span style={{ fg: theme().text.faint }}> · DESKTOP TOKENS </span>
          <span style={{ fg: theme().text.base }}>{audit()?.themeTokensDesktop ?? "—"}</span>
          <span style={{ fg: theme().text.faint }}> · TUI TOKENS </span>
          <span style={{ fg: theme().text.base }}>{audit()?.themeTokensTui ?? "—"}</span>
        </text>
      </box>

      <text fg={theme().text.faint} wrapMode="word">
        [1-5] PRESET  [P] PICKER  [T] POLARITY  [H] CHROME  [M] COMPACT  [ESC] CLOSE
      </text>
    </box>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Printstream Lab (session.panel: "printstream.lab")
// ─────────────────────────────────────────────────────────────────────────────

function PrintstreamLabPanel(props: { panel: PanelInput; ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme
  const wide = () => props.panel.width >= 82

  const swatches = createMemo(() => readThemeSwatches(context.theme))
  const liveTokenCount = createMemo(() => countThemeTokens(context.theme))
  const tokenRows = createMemo(() => {
    const list = swatches()
    if (!wide()) return list.map((token) => [token])
    const rows: ThemeSwatch[][] = []
    for (let index = 0; index < list.length; index += 2) rows.push(list.slice(index, index + 2))
    return rows
  })

  const session = createMemo(() => context.data.session.get(props.panel.sessionID))
  const sessionStatus = createMemo(() => context.data.session.status(props.panel.sessionID))
  const sessionCost = createMemo(() => context.data.session.cost(props.panel.sessionID))
  const sessionTitle = () => clip(session()?.title?.trim() || "(untitled)", wide() ? 64 : 30)

  context.keymap.layer(() => ({
    mode: "global",
    priority: 20,
    commands: [
      ...PRINTSTREAM_PRESETS.map((candidate, index) => ({
        bind: String(index + 1),
        run: () => {
          void props.ps.setPreset(candidate, props.ps.polarity())
        },
      })),
      {
        bind: "p",
        run: () => props.ps.openPresetPicker(),
      },
      {
        bind: "c",
        run: () => {
          props.ps.openControlDeck()
        },
      },
      {
        bind: "t",
        run: () => {
          props.ps.flipPolarity()
        },
      },
      {
        bind: "h",
        run: () => {
          props.ps.toggleChrome()
        },
      },
      {
        bind: "m",
        run: () => {
          props.ps.toggleCompact()
        },
      },
      {
        bind: "f",
        run: () => {
          props.panel.toggleFullscreen()
        },
      },
      {
        bind: "r",
        run: () => props.ps.refresh(),
      },
    ],
  }))

  return (
    <box flexDirection="column" flexGrow={1} width="100%">
      <box flexDirection="row" justifyContent="space-between" flexShrink={0} paddingX={1}>
        <text>
          <span style={{ fg: theme().text.action.primary.base }}>▌</span>
          <span style={{ fg: theme().text.base }}>
            {" "}
            <b>PRNTSTRM // LAB</b>
          </span>
        </text>
        <text fg={linkTone(props.ps.link().status, theme())}>
          {linkLabel(props.ps.link().status, props.ps.busy())}
        </text>
      </box>
      <box height={1} border={["bottom"]} borderColor={theme().border.base} flexShrink={0} />

      <scrollbox flexGrow={1} width="100%" scrollY={true} scrollX={false}>
        <box flexDirection="column" width="100%" paddingX={1} paddingTop={1} rowGap={1}>
          <text>
            <span style={{ fg: theme().text.faint }}>FINISH </span>
            <span style={{ fg: presetTone(props.ps.preset(), theme()) }}>
              <b>{props.ps.preset()}</b>
            </span>
            <span style={{ fg: theme().text.faint }}> · </span>
            <span style={{ fg: theme().text.action.primary.base }}>{polarityTag(props.ps.polarity())}</span>
            <span style={{ fg: theme().text.faint }}> · </span>
            <PrismBar mode={context.themeMode} />
            <span style={{ fg: theme().text.faint }}>  /// _steady_aim;</span>
          </text>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel index="01" title="FINISH PRESETS" note="[1-5] APPLY · [P] PICKER" />
            <For each={PRINTSTREAM_PRESETS}>
              {(candidate, index) => {
                const active = () => props.ps.preset() === candidate
                return (
                  <text wrapMode="none">
                    <span style={{ fg: active() ? presetTone(candidate, theme()) : theme().text.faint }}>
                      {active() ? "▸ " : "  "}
                      {index() + 1}  {candidate.padEnd(16)}
                    </span>
                    <Show when={wide()}>
                      <span style={{ fg: theme().text.faint }}>{PRESET_DETAILS[candidate]}</span>
                    </Show>
                  </text>
                )
              }}
            </For>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel index="02" title="SESSION TELEMETRY" note="context.data.session" />
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>TITLE    </span>
              <span style={{ fg: theme().text.base }}>{sessionTitle()}</span>
            </text>
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>SESSION  </span>
              <span style={{ fg: theme().text.muted }}>
                {clip(props.panel.sessionID, wide() ? 80 : 36)}
              </span>
            </text>
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>STATE    </span>
              <span style={{ fg: sessionStatus() === "running" ? theme().text.feedback.info.base : theme().text.feedback.success.base }}>
                {sessionStatus() === "running" ? "● RUNNING" : "○ IDLE"}
              </span>
              <span style={{ fg: theme().text.faint }}>   COST </span>
              <span style={{ fg: theme().text.base }}>{formatUsd(sessionCost())}</span>
              <span style={{ fg: theme().text.faint }}>   FAMILY </span>
              <span style={{ fg: theme().text.base }}>
                {context.data.session.family(props.panel.sessionID).length}
              </span>
            </text>
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>TOKENS   </span>
              <span style={{ fg: theme().text.muted }}>
                in {formatTokens(session()?.tokens.input ?? 0)} · out{" "}
                {formatTokens(session()?.tokens.output ?? 0)} · reasoning{" "}
                {formatTokens(session()?.tokens.reasoning ?? 0)} · cache read{" "}
                {formatTokens(session()?.tokens.cache.read ?? 0)} / write{" "}
                {formatTokens(session()?.tokens.cache.write ?? 0)}
              </span>
            </text>
            <text fg={theme().text.faint}>
              UPDATED {clockFromMs(session()?.time.updated)} ·{" "}
              {props.panel.presentation === "fullscreen" ? "FULLSCREEN" : "SIDE PANEL"} ·{" "}
              {props.panel.focused ? "FOCUSED" : "UNFOCUSED"} · {props.panel.width}c
            </text>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel
              index="03"
              title="THEME TOKENS"
              note={`context.theme · ${liveTokenCount()} live RGBA tokens`}
            />
            <For each={tokenRows()}>
              {(row) => (
                <box flexDirection="row" columnGap={2} flexShrink={0}>
                  <For each={row}>
                    {(token) => (
                      <text wrapMode="none">
                        <span style={{ fg: token.color }}>███</span>
                        <span style={{ fg: theme().text.faint }}> </span>
                        <span style={{ fg: theme().text.muted }}>{token.label.padEnd(24)}</span>
                        <span style={{ fg: theme().text.base }}>{token.hex}</span>
                      </text>
                    )}
                  </For>
                </box>
              )}
            </For>
            <text fg={theme().text.faint} wrapMode="word">
              Live scan: {liveTokenCount()} RGBA tokens resolved from context.theme (mode:{" "}
              {context.themeMode})
            </text>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel index="04" title="RPC LINK + AUDIT" note="PrintstreamRpc · rpc.printstream" />
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>LINK     </span>
              <span style={{ fg: linkTone(props.ps.link().status, theme()) }}>
                {linkLabel(props.ps.link().status, props.ps.busy())}
              </span>
              <span style={{ fg: theme().text.faint }}>   CLIENTS </span>
              <span style={{ fg: theme().text.base }}>{props.ps.link().activeClients}</span>
              <span style={{ fg: theme().text.faint }}>   SOURCE </span>
              <span style={{ fg: theme().text.muted }}>{props.ps.link().lastSource}</span>
            </text>
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>UPDATED  </span>
              <span style={{ fg: theme().text.muted }}>{clockFromIso(props.ps.link().updatedAt)}</span>
              <span style={{ fg: theme().text.faint }}>   SYSTEM </span>
              <span style={{ fg: theme().text.base }}>{props.ps.systemTag()}</span>
            </text>
            <Show when={props.ps.link().detail}>
              <text fg={theme().text.feedback.warning.base} wrapMode="word">
                ! {props.ps.link().detail}
              </text>
            </Show>
            <Show
              when={props.ps.audit()}
              fallback={
                <text fg={theme().text.faint} wrapMode="word">
                  AUDIT    awaiting first server sync · local fallback active
                </text>
              }
            >
              <text wrapMode="word">
                <span style={{ fg: theme().text.faint }}>AUDIT    </span>
                <span style={{ fg: theme().text.muted }}>SURFACES </span>
                <span style={{ fg: theme().text.base }}>{props.ps.audit()?.surfaces ?? "—"}</span>
                <span style={{ fg: theme().text.faint }}> · GUI SLOTS </span>
                <span style={{ fg: theme().text.base }}>{props.ps.audit()?.guiSlots ?? "—"}</span>
                <span style={{ fg: theme().text.faint }}> · TUI SLOTS </span>
                <span style={{ fg: theme().text.base }}>{props.ps.audit()?.tuiSlots ?? "—"}</span>
              </text>
              <text wrapMode="word">
                <span style={{ fg: theme().text.faint }}>TOKENS   </span>
                <span style={{ fg: theme().text.muted }}>DESKTOP </span>
                <span style={{ fg: theme().text.base }}>{props.ps.audit()?.themeTokensDesktop ?? "—"}</span>
                <span style={{ fg: theme().text.faint }}> · TUI </span>
                <span style={{ fg: theme().text.base }}>{props.ps.audit()?.themeTokensTui ?? "—"}</span>
              </text>
            </Show>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel
              index="05"
              title="EXTENSIBILITY LIMITS"
              note="OpenCode TUI hard boundaries"
            />
            <For each={props.ps.limits()}>
              {(limit, index) => (
                <box flexDirection="row" columnGap={1} flexShrink={0}>
                  <text fg={theme().text.action.primary.base}>
                    {String(index() + 1).padStart(2, "0")}
                  </text>
                  <text fg={theme().text.muted} wrapMode="word" flexGrow={1} flexShrink={1}>
                    {limit}
                  </text>
                </box>
              )}
            </For>
          </box>
        </box>
      </scrollbox>

      <box flexShrink={0} paddingX={1} paddingTop={1}>
        <text fg={theme().text.faint} wrapMode="word">
          [1-5] PRESET  [P] PICKER  [C] CONTROL DECK  [T] POLARITY  [H] CHROME  [M] COMPACT  [F]
          FULLSCREEN  [R] SYNC
        </text>
      </box>
    </box>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Printstream proof-sheet dashboard (router page: "printstream")
// ─────────────────────────────────────────────────────────────────────────────

function SessionTableRow(props: { sessionID: string; rank: number; titleWidth: number }) {
  const context = usePlugin()
  const theme = () => context.theme

  const session = createMemo(() => context.data.session.get(props.sessionID))
  const status = createMemo(() => context.data.session.status(props.sessionID))
  const cost = createMemo(() => context.data.session.cost(props.sessionID))
  const running = () => status() === "running"
  const title = () =>
    clip(session()?.title?.trim() || "(untitled)", props.titleWidth).padEnd(props.titleWidth)

  return (
    <text wrapMode="none">
      <span style={{ fg: theme().text.faint }}>{String(props.rank).padStart(2, "0")}  </span>
      <span style={{ fg: theme().text.muted }}>{sessionIdColumn(props.sessionID)}  </span>
      <span style={{ fg: theme().text.base }}>{title()}  </span>
      <span style={{ fg: running() ? theme().text.feedback.info.base : theme().text.feedback.success.base }}>
        {(running() ? "RUNNING" : "IDLE").padEnd(7)}  </span>
      <span style={{ fg: theme().text.base }}>{formatUsd(cost()).padStart(9)}  </span>
      <span style={{ fg: theme().text.faint }}>{clockFromMs(session()?.time.updated)}</span>
    </text>
  )
}

function PrintstreamDashboard(props: { ps: PrintstreamController }) {
  const context = usePlugin()
  const theme = () => context.theme
  const audit = () => props.ps.audit()

  const sessions = createMemo(() =>
    context.data.session
      .list()
      .slice()
      .sort((left, right) => (right.time.updated ?? 0) - (left.time.updated ?? 0))
      .slice(0, 9),
  )
  const sessionCount = createMemo(() => context.data.session.list().length)
  const totalCost = createMemo(() =>
    context.data.session.list().reduce((sum, item) => sum + context.data.session.cost(item.id), 0),
  )
  const swatches = createMemo(() => readThemeSwatches(context.theme).slice(0, 10))
  const tokenCount = createMemo(() => countThemeTokens(context.theme))
  const titleWidth = () =>
    Math.max(SESSION_TITLE_MIN, Math.min(SESSION_TITLE_MAX, context.renderer.width - 54))

  context.keymap.layer(() => ({
    mode: "global",
    priority: 30,
    commands: [
      {
        bind: "escape",
        run: () => {
          props.ps.goBack()
        },
      },
      ...PRINTSTREAM_PRESETS.map((candidate, index) => ({
        bind: String(index + 1),
        run: () => {
          void props.ps.setPreset(candidate, props.ps.polarity())
        },
      })),
      {
        bind: "t",
        run: () => {
          props.ps.flipPolarity()
        },
      },
      {
        bind: "p",
        run: () => props.ps.openPresetPicker(),
      },
      {
        bind: "d",
        run: () => {
          props.ps.openControlDeck()
        },
      },
      {
        bind: "r",
        run: () => props.ps.refresh(),
      },
    ],
  }))

  return (
    <box
      flexDirection="column"
      flexGrow={1}
      width="100%"
      height="100%"
      paddingX={2}
      paddingY={1}
      backgroundColor={theme().background.base}
    >
      <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
        <text>
          <span style={{ fg: theme().text.action.primary.base }}>▌</span>
          <span style={{ fg: theme().text.base }}>
            {" "}
            <b>PRNTSTRM // PROOF SHEET</b>
          </span>
          <span style={{ fg: theme().text.faint }}>
            {"  "}SUITE v1.0.0 · OPENCODE v{context.app.version}
          </span>
        </text>
        <text selectable={false} onMouseDown={() => props.ps.goBack()}>
          <span style={{ fg: theme().text.action.primary.base }}>← {props.ps.backLabel()}</span>
          <span style={{ fg: theme().text.faint }}>  [ESC]</span>
        </text>
      </box>
      <box height={1} border={["bottom"]} borderColor={theme().border.base} flexShrink={0} />

      <scrollbox flexGrow={1} width="100%" scrollY={true} scrollX={false}>
        <box flexDirection="column" width="100%" paddingTop={1} rowGap={1}>
          <box flexDirection="column" flexShrink={0}>
            <ascii_font
              text="PRNTSTRM"
              font={context.renderer.width >= 88 ? "block" : "slick"}
              color={[...prismInks(context.themeMode)]}
            />
            <text>
              <span style={{ fg: theme().text.base }}>
                <b>WHITE_1;</b>
              </span>
              <span> </span>
              <span style={{ fg: theme().text.muted }}>
                <b>BLACK_1;</b>
              </span>
              <span> </span>
              <span style={{ fg: theme().text.action.primary.base }}>
                <b>PEARLESCENT_1;</b>
              </span>
            </text>
            <text wrapMode="word">
              <span style={{ fg: theme().text.faint }}>FINISH </span>
              <span style={{ fg: presetTone(props.ps.preset(), theme()) }}>
                <b>{props.ps.preset()}</b>
              </span>
              <span style={{ fg: theme().text.faint }}> · </span>
              <span style={{ fg: theme().text.action.primary.base }}>
                {polarityTag(props.ps.polarity())}
              </span>
              <span style={{ fg: theme().text.faint }}> · PEARLESCENT_6 </span>
              <PrismBar mode={context.themeMode} />
              <span style={{ fg: theme().text.faint }}> · </span>
              <span style={{ fg: linkTone(props.ps.link().status, theme()) }}>
                {linkLabel(props.ps.link().status, props.ps.busy())}
              </span>
              <span style={{ fg: theme().text.faint }}> · {props.ps.systemTag()}  /// _steady_aim;</span>
            </text>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel
              index="01"
              title="FINISH PROOF STRIP"
              note="[1-5] APPLY · [T] FLIP POLARITY"
            />
            <box flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={0}>
              <For each={PRINTSTREAM_PRESETS}>
                {(candidate, index) => {
                  const active = () => props.ps.preset() === candidate
                  return (
                    <text
                      fg={
                        active()
                          ? presetTone(candidate, theme())
                          : theme().text.faint
                      }
                    >
                      {active() ? "▸ " : "  "}
                      {index() + 1}:{candidate}
                      {active() ? " ◂" : ""}
                    </text>
                  )
                }}
              </For>
            </box>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel
              index="02"
              title="THEME PROOF"
              note={`context.theme · ${tokenCount()} live RGBA tokens`}
            />
            <box flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={0}>
              <For each={swatches()}>
                {(token) => (
                  <text wrapMode="none">
                    <span style={{ fg: token.color }}>██</span>
                    <span style={{ fg: theme().text.muted }}> {token.label} </span>
                    <span style={{ fg: theme().text.faint }}>{token.hex}</span>
                  </text>
                )}
              </For>
            </box>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel
              index="03"
              title="SESSION TELEMETRY"
              note={`${sessionCount()} indexed · ${formatUsd(totalCost())} total`}
            />
            <text fg={theme().text.faint} wrapMode="none">
              {sessionTableHeader(titleWidth())}
            </text>
            <Show
              when={sessions().length > 0}
              fallback={
                <text fg={theme().text.muted} wrapMode="word">
                  NO SESSIONS INDEXED · START A SESSION TO POPULATE THE PROOF SHEET
                </text>
              }
            >
              <For each={sessions()}>
                {(item, index) => (
                  <SessionTableRow
                    sessionID={item.id}
                    rank={index() + 1}
                    titleWidth={titleWidth()}
                  />
                )}
              </For>
            </Show>
            <Show when={sessionCount() > sessions().length}>
              <text fg={theme().text.faint} wrapMode="word">
                +{sessionCount() - sessions().length} more sessions not shown · top{" "}
                {sessions().length} by recent activity
              </text>
            </Show>
          </box>

          <box flexDirection="column" flexShrink={0}>
            <SectionLabel index="04" title="AUDIT + LIMITS" note="PrintstreamRpc.getAudit" />
            <text wrapMode="word">
              <span style={{ fg: theme().text.muted }}>SURFACES </span>
              <span style={{ fg: theme().text.base }}>{audit()?.surfaces ?? "—"}</span>
              <span style={{ fg: theme().text.faint }}> · GUI SLOTS </span>
              <span style={{ fg: theme().text.base }}>{audit()?.guiSlots ?? "—"}</span>
              <span style={{ fg: theme().text.faint }}> · TUI SLOTS </span>
              <span style={{ fg: theme().text.base }}>{audit()?.tuiSlots ?? "—"}</span>
              <span style={{ fg: theme().text.faint }}> · DESKTOP TOKENS </span>
              <span style={{ fg: theme().text.base }}>{audit()?.themeTokensDesktop ?? "—"}</span>
              <span style={{ fg: theme().text.faint }}> · TUI TOKENS </span>
              <span style={{ fg: theme().text.base }}>{audit()?.themeTokensTui ?? "—"}</span>
            </text>
            <For each={props.ps.limits().slice(0, 3)}>
              {(limit, index) => (
                <box flexDirection="row" columnGap={1} flexShrink={0}>
                  <text fg={theme().text.action.primary.base}>
                    {String(index() + 1).padStart(2, "0")}
                  </text>
                  <text fg={theme().text.muted} wrapMode="word" flexGrow={1} flexShrink={1}>
                    {limit}
                  </text>
                </box>
              )}
            </For>
            <Show when={props.ps.limits().length > 3}>
              <text fg={theme().text.faint} wrapMode="word">
                +{props.ps.limits().length - 3} more limits in printstream.lab // Extensibility
                Limits
              </text>
            </Show>
          </box>
        </box>
      </scrollbox>

      <box flexShrink={0} paddingTop={1}>
        <text fg={theme().text.faint} wrapMode="word">
          [ESC] BACK  [1-5] PRESET  [T] POLARITY  [P] PICKER  [D] CONTROL DECK  [R] REFRESH
        </text>
      </box>
    </box>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// TUI plugin entry
// ─────────────────────────────────────────────────────────────────────────────

export default Plugin.define({
  id: "printstream.tui",
  setup(context) {
    let disposed = false
    let cleaned = false
    let stateEpoch = 0
    let presetRequest = 0
    let syncInFlight = false
    let stopEvents: (() => void) | undefined
    let heartbeat: ReturnType<typeof setInterval> | undefined

    // Durable TUI settings: persisted across restarts and synced across TUI instances.
    const [settings, updateSettings] = context.storage.store("printstream.state", {
      initial: { preset: "PEARL_SUBTLE", chrome: true, compact: false },
    })

    // The RPC client is created defensively so a missing server plugin never
    // prevents the TUI half from loading.
    const rpcClient = (() => {
      try {
        return context.client.rpc(PrintstreamRpc)
      } catch {
        return undefined
      }
    })()

    const initialPreset = isPrintstreamPreset(settings.preset) ? settings.preset : DEFAULT_PRESET
    const initialPolarity: PrintstreamPolarity = context.themeMode === "dark" ? "dark" : "light"
    const [preset, setPresetSignal] = createSignal<PrintstreamPreset>(initialPreset)
    const [polarity, setPolaritySignal] = createSignal<PrintstreamPolarity>(initialPolarity)
    const [link, setLink] = createSignal<LinkState>({
      status: rpcClient ? "connecting" : "offline",
      activeClients: 0,
      updatedAt: "",
      systemTag: DEFAULT_SYSTEM_TAG,
      lastSource: "local",
      detail: rpcClient ? undefined : "Server RPC client unavailable",
    })
    const [audit, setAudit] = createSignal<PrintstreamAudit | undefined>()
    const [busy, setBusy] = createSignal(false)
    const [backTarget, setBackTarget] = createSignal<Destination>({ type: "home" })

    function persistSettings(mutate: (draft: PrintstreamSettings) => void): void {
      const report = () => {
        if (disposed) return
        context.ui.toast.show({
          title: "PRNTSTRM",
          message: "Could not persist Printstream TUI state",
          variant: "warning",
        })
      }
      try {
        void updateSettings(mutate).catch(report)
      } catch {
        report()
      }
    }

    function markOffline(error: unknown): void {
      if (disposed) return
      setLink((previous) => ({
        ...previous,
        status: "offline",
        activeClients: 0,
        detail: errorDetail(error),
      }))
    }

    function applyPresetChanged(payload: unknown): void {
      if (disposed) return
      const data = asRecord(payload)
      if (!data || !isPrintstreamPreset(data.preset)) return
      const nextPreset = data.preset
      const nextPolarity = isPrintstreamPolarity(data.polarity) ? data.polarity : polarity()
      const source =
        typeof data.source === "string" && data.source.length > 0 ? data.source : "rpc"

      stateEpoch += 1
      setPresetSignal(nextPreset)
      setPolaritySignal(nextPolarity)
      if (settings.preset !== nextPreset) {
        persistSettings((draft) => {
          draft.preset = nextPreset
        })
      }
      setLink((previous) => ({
        ...previous,
        status: "synced",
        activeClients: Math.max(1, previous.activeClients),
        updatedAt: new Date().toISOString(),
        lastSource: source,
        detail: undefined,
      }))
    }

    function attachEvents(): void {
      if (!rpcClient || stopEvents || disposed) return
      try {
        stopEvents = rpcClient.events.on("presetChanged", (event) => {
          applyPresetChanged(event.data)
        })
      } catch {
        stopEvents = undefined
      }
    }

    async function syncRemote(): Promise<void> {
      if (!rpcClient || disposed || syncInFlight) return
      syncInFlight = true
      const epoch = stateEpoch
      try {
        const rawState = await rpcClient.getState({})
        if (disposed) return
        const remote = parseRemoteState(rawState, new Date().toISOString())
        if (!remote) {
          markOffline(new Error("Malformed printstream state payload"))
          return
        }
        attachEvents()
        if (epoch !== stateEpoch || busy()) return

        setPresetSignal(remote.preset)
        setPolaritySignal(remote.polarity)
        if (settings.preset !== remote.preset) {
          persistSettings((draft) => {
            draft.preset = remote.preset
          })
        }
        setLink((previous) => ({
          ...previous,
          status: "synced",
          activeClients: remote.activeClients,
          updatedAt: remote.updatedAt,
          systemTag: remote.systemTag,
          lastSource: previous.lastSource === "local" ? "server" : previous.lastSource,
          detail: undefined,
        }))
        if (!audit()) void refreshAudit()
      } catch (error) {
        markOffline(error)
      } finally {
        syncInFlight = false
      }
    }

    async function refreshAudit(): Promise<void> {
      if (!rpcClient || disposed) return
      try {
        const rawAudit = await rpcClient.getAudit({})
        if (disposed) return
        const nextAudit = parseAudit(rawAudit)
        if (nextAudit) setAudit(nextAudit)
      } catch {
        // Keep the last known audit; the link indicator already reflects transport health.
      }
    }

    async function refresh(): Promise<void> {
      if (!rpcClient) {
        markOffline(new Error("Server RPC unavailable"))
        return
      }
      await syncRemote()
      await refreshAudit()
    }

    async function setPreset(
      rawPreset: string,
      requestedPolarity?: PrintstreamPolarity,
    ): Promise<boolean> {
      if (disposed) return false
      if (!isPrintstreamPreset(rawPreset)) {
        context.ui.toast.show({
          title: "PRNTSTRM",
          message: `Unknown preset "${rawPreset}"`,
          variant: "error",
        })
        return false
      }

      const nextPreset = rawPreset
      const nextPolarity =
        requestedPolarity && isPrintstreamPolarity(requestedPolarity)
          ? requestedPolarity
          : polarity()
      const previous = { preset: preset(), polarity: polarity() }
      const requestID = ++presetRequest

      // Optimistic local apply keeps the UI responsive and works offline.
      stateEpoch += 1
      setPresetSignal(nextPreset)
      setPolaritySignal(nextPolarity)
      persistSettings((draft) => {
        draft.preset = nextPreset
      })
      setLink((previousLink) => ({ ...previousLink, lastSource: "tui" }))

      if (!rpcClient) {
        markOffline(new Error("Server RPC unavailable"))
        context.ui.toast.show({
          title: "PRNTSTRM",
          message: `${nextPreset} · ${polarityTag(nextPolarity)} stored locally (server offline)`,
          variant: "info",
        })
        return true
      }

      setBusy(true)
      try {
        const rawResponse = await rpcClient.setPreset({
          preset: nextPreset,
          polarity: nextPolarity,
        })
        if (disposed || requestID !== presetRequest) return true

        const response = asRecord(rawResponse)
        if (!response || response.ok !== true) {
          stateEpoch += 1
          setPresetSignal(previous.preset)
          setPolaritySignal(previous.polarity)
          persistSettings((draft) => {
            draft.preset = previous.preset
          })
          context.ui.toast.show({
            title: "PRNTSTRM",
            message: `Server rejected preset ${nextPreset}`,
            variant: "error",
          })
          return false
        }

        const confirmedPreset = isPrintstreamPreset(response.preset)
          ? response.preset
          : nextPreset
        const confirmedPolarity = isPrintstreamPolarity(response.polarity)
          ? response.polarity
          : nextPolarity

        stateEpoch += 1
        setPresetSignal(confirmedPreset)
        setPolaritySignal(confirmedPolarity)
        persistSettings((draft) => {
          draft.preset = confirmedPreset
        })
        setLink((previousLink) => ({
          ...previousLink,
          status: "synced",
          activeClients: Math.max(1, previousLink.activeClients),
          updatedAt: new Date().toISOString(),
          lastSource: "tui",
          detail: undefined,
        }))
        attachEvents()
        context.ui.toast.show({
          title: "PRNTSTRM",
          message: `${confirmedPreset} · ${polarityTag(confirmedPolarity)}`,
          variant: "success",
          duration: 1800,
        })
        void refreshAudit()
        return true
      } catch (error) {
        if (disposed || requestID !== presetRequest) return false
        const failure = asRpcFailure(error)
        if (failure?.type === "invalid_preset" || failure?.type === "rpc.invalid_input") {
          stateEpoch += 1
          setPresetSignal(previous.preset)
          setPolaritySignal(previous.polarity)
          persistSettings((draft) => {
            draft.preset = previous.preset
          })
          context.ui.toast.show({
            title: "PRNTSTRM",
            message: failure.message || `Preset ${nextPreset} rejected by server`,
            variant: "error",
          })
          return false
        }

        // Transport failure or missing server plugin: keep the local choice.
        markOffline(error)
        context.ui.toast.show({
          title: "PRNTSTRM",
          message: `${nextPreset} stored locally · server RPC offline`,
          variant: "info",
        })
        return true
      } finally {
        if (requestID === presetRequest) setBusy(false)
      }
    }

    function flipPolarity(): void {
      void setPreset(preset(), polarity() === "light" ? "dark" : "light")
    }

    function toggleChrome(): void {
      const next = !settings.chrome
      persistSettings((draft) => {
        draft.chrome = next
      })
      context.ui.toast.show({
        title: "PRNTSTRM",
        message: `Chrome overlays ${next ? "enabled" : "hidden"}`,
        variant: "info",
        duration: 1500,
      })
    }

    function toggleCompact(): void {
      const next = !settings.compact
      persistSettings((draft) => {
        draft.compact = next
      })
      context.ui.toast.show({
        title: "PRNTSTRM",
        message: `Compact telemetry ${next ? "enabled" : "disabled"}`,
        variant: "info",
        duration: 1500,
      })
    }

    function openDashboard(): void {
      const current = context.ui.router.current()
      if (current.type === "session") {
        setBackTarget({ type: "session", sessionID: current.sessionID })
      } else if (current.type === "home") {
        setBackTarget({ type: "home" })
      }
      context.ui.router.navigate({ type: "plugin", name: ROUTE_NAME })
      void syncRemote()
      void refreshAudit()
    }

    function goBack(): void {
      const target = backTarget()
      if (target.type === "plugin") {
        context.ui.router.navigate({ type: "home" })
        return
      }
      context.ui.router.navigate(target)
    }

    function backLabel(): string {
      return backTarget().type === "session" ? "BACK TO SESSION" : "BACK TO HOME"
    }

    function openLab(): void {
      const current = context.ui.router.current()
      if (current.type === "session" && context.ui.panel.open(PANEL_NAME)) {
        void syncRemote()
        void refreshAudit()
        return
      }
      openDashboard()
    }

    const controller: PrintstreamController = {
      settings,
      preset,
      polarity,
      link,
      audit,
      limits: () => {
        const remoteLimits = audit()?.hardLimits ?? []
        return remoteLimits.length > 0 ? remoteLimits : PRINTSTREAM_HARD_LIMITS
      },
      busy,
      systemTag: () => link().systemTag || DEFAULT_SYSTEM_TAG,
      backLabel,
      setPreset,
      flipPolarity,
      toggleChrome,
      toggleCompact,
      refresh,
      openLab,
      openDashboard,
      goBack,
      openPresetPicker,
      openControlDeck,
    }

    async function openPresetPicker(): Promise<void> {
      if (disposed) return
      const activePreset = preset()
      const activePolarity = polarity()
      const options = PRINTSTREAM_PRESETS.flatMap((candidate) =>
        PRINTSTREAM_POLARITIES.map((candidatePolarity) => ({
          title: `${candidate} // ${polarityTag(candidatePolarity)}`,
          value: `${candidate}:${candidatePolarity}`,
          description: PRESET_DETAILS[candidate],
          category:
            candidatePolarity === "light"
              ? "WHITE_1 · LIGHT FINISH"
              : "BLACK_0 · DARK FINISH",
          ...(candidate === activePreset && candidatePolarity === activePolarity
            ? { footer: "ACTIVE" }
            : {}),
        })),
      )

      try {
        const choice = await context.ui.dialog.select<string>({
          title: "PRNTSTRM // CONTROL DECK",
          placeholder: "Filter preset or polarity…",
          current: `${activePreset}:${activePolarity}`,
          options,
          search: (query, visibleOptions) => {
            const needle = query.trim().toLowerCase()
            if (!needle) return visibleOptions
            return visibleOptions.filter((option) =>
              `${option.title} ${option.category ?? ""} ${option.description ?? ""}`
                .toLowerCase()
                .includes(needle),
            )
          },
          actions: [
            {
              bind: "ctrl+o",
              title: "Control Deck",
              side: "right",
              selection: "none",
              onTrigger: () => {
                controller.openControlDeck()
              },
            },
          ],
        })
        if (choice === undefined || disposed) return
        const [chosenPreset, chosenPolarity] = choice.split(":")
        if (!isPrintstreamPreset(chosenPreset)) return
        await setPreset(
          chosenPreset,
          isPrintstreamPolarity(chosenPolarity) ? chosenPolarity : polarity(),
        )
      } catch {
        if (!disposed) {
          context.ui.toast.show({
            title: "PRNTSTRM",
            message: "Preset picker is unavailable in this TUI",
            variant: "warning",
          })
        }
      }
    }

    function openControlDeck(): void {
      if (disposed) return
      context.ui.dialog.show(
        () => <ControlDeck ps={controller} />,
        () => undefined,
      )
      // Showing a dialog resets presentation; size and centering must follow it.
      context.ui.dialog.set({ size: "large", centered: true })
      void syncRemote()
      void refreshAudit()
    }

    // SyntaxStyle and all native renderables are owned by this renderer scene.
    const printstreamSyntax = SyntaxStyle.fromStyles(
      {
        default: { fg: context.theme.text.base, bg: context.theme.background.raised.base },
        keyword: { fg: context.theme.text.action.primary.base, bold: true },
        string: { fg: context.theme.text.feedback.success.base },
        comment: { fg: context.theme.text.faint, italic: true },
        number: { fg: context.theme.text.feedback.warning.base },
        function: { fg: context.theme.text.feedback.info.base },
      },
      context.renderer.nativeScene,
    )

    // ```printstream markdown blocks: native OpenTUI renderable, with a clean
    // fallback to the host's default code block renderer.
    const unregisterMarkdown = context.markdown.registerCodeBlockRenderer(
      "printstream",
      (block, render) => {
        if ((block.lang ?? "").toLowerCase() !== "printstream") return render.defaultRender()
        if (block.text.trim().length === 0) return render.defaultRender()
        try {
          return buildPrintstreamCodeBlock(context, block, printstreamSyntax, context.themeMode)
        } catch {
          return render.defaultRender()
        }
      },
    )

    const unregisterSlots: Array<() => void> = []
    unregisterSlots.push(
      context.ui.slot({
        append: "home.footer.status",
        render: () => <HomeFooterStatus ps={controller} />,
      }),
    )
    unregisterSlots.push(
      context.ui.slot({
        append: "prompt.footer.status",
        render: () => <PromptFooterStatus ps={controller} />,
      }),
    )
    unregisterSlots.push(
      context.ui.slot({
        prepend: "session.composer.top",
        render: () => <ComposerTelemetry ps={controller} />,
      }),
    )
    unregisterSlots.push(
      context.ui.slot({
        append: "sidebar.footer",
        render: () => <SidebarFooterBadge ps={controller} />,
      }),
    )
    unregisterSlots.push(
      context.ui.slot({
        append: "session.panel",
        render: (panel) => (
          <Show when={panel.name === "printstream.lab"}>
            <PrintstreamLabPanel panel={panel} ps={controller} />
          </Show>
        ),
      }),
    )

    const unregisterRoute = context.ui.router.register({
      name: "printstream",
      render: () => <PrintstreamDashboard ps={controller} />,
    })

    // Global keymap layer: palette commands, slash commands, and dispatch IDs.
    context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [
        {
          id: "printstream.lab",
          title: "Printstream: Open Lab panel",
          description:
            "Open the Printstream Lab session panel, or the proof-sheet dashboard outside a session",
          group: "Printstream",
          palette: true,
          slash: { name: "printstream" },
          run: () => {
            controller.openLab()
          },
        },
        {
          id: "printstream.deck",
          title: "Printstream: Open Control Deck",
          description: "Pick a Printstream finish preset and polarity from the interactive deck",
          group: "Printstream",
          palette: true,
          slash: { name: "pearl" },
          run: () => controller.openPresetPicker(),
        },
        {
          id: "printstream.route",
          title: "Printstream: Open proof-sheet dashboard",
          description: "Open the full-screen Printstream proof sheet",
          group: "Printstream",
          palette: true,
          slash: { name: "printstream-dash" },
          run: () => {
            controller.openDashboard()
          },
        },
      ],
      bindings: ["printstream.lab", "printstream.deck", "printstream.route"],
    }))

    // Live RPC sync: subscribe first, hydrate state + audit, then keep a
    // heartbeat so the server can recover after the server plugin loads later.
    attachEvents()
    void syncRemote()
    void refreshAudit()
    heartbeat = setInterval(() => {
      void syncRemote()
    }, HEARTBEAT_MS)

    return () => {
      if (cleaned) return
      cleaned = true
      disposed = true
      stateEpoch += 1

      if (heartbeat !== undefined) {
        clearInterval(heartbeat)
        heartbeat = undefined
      }
      if (stopEvents) {
        try {
          stopEvents()
        } catch {
          // Subscription already closed.
        }
        stopEvents = undefined
      }

      for (const unregister of unregisterSlots.splice(0)) {
        try {
          unregister()
        } catch {
          // The host may have already removed the contribution.
        }
      }
      try {
        unregisterRoute()
      } catch {
        // Route already removed.
      }
      try {
        unregisterMarkdown()
      } catch {
        // Renderer already removed.
      }

      return context.renderer.idle().then(
        () => {
          printstreamSyntax.destroy()
        },
        () => {
          printstreamSyntax.destroy()
        },
      )
    }
  },
})
