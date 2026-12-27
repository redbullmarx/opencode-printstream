import { Rpc } from "@opencode/plugin/rpc"

/**
 * Printstream finish presets, ordered from raw terminal output to the full
 * pearlescent proof treatment. Shared by the server, TUI, and external clients.
 */
export const PRINTSTREAM_PRESETS = [
  "OFF",
  "PEARL_SUBTLE",
  "PEARL_CLEARCOAT",
  "PRISM_EDGE",
  "PROOF_MONO",
] as const

export type PrintstreamPreset = (typeof PRINTSTREAM_PRESETS)[number]

/** Polarity tags: `light` renders WHITE_1, `dark` renders BLACK_0. */
export const PRINTSTREAM_POLARITIES = ["light", "dark"] as const

export type PrintstreamPolarity = (typeof PRINTSTREAM_POLARITIES)[number]

export function isPrintstreamPreset(value: unknown): value is PrintstreamPreset {
  return typeof value === "string" && (PRINTSTREAM_PRESETS as readonly string[]).includes(value)
}

export function isPrintstreamPolarity(value: unknown): value is PrintstreamPolarity {
  return value === "light" || value === "dark"
}

/** Slot claims registered by the OpenTUI plugin part (`./tui`). */
export const PRINTSTREAM_TUI_SLOTS = [
  "home.footer.status",
  "prompt.footer.status",
  "session.composer.top",
  "sidebar.footer",
  "session.panel",
] as const

export type PrintstreamTuiSlot = (typeof PRINTSTREAM_TUI_SLOTS)[number]

/**
 * Hard boundaries of the OpenCode V2 TUI extension surface. The server reports
 * these through `getAudit` and the TUI renders the same list in its Lab panel.
 */
export const PRINTSTREAM_HARD_LIMITS = [
  "TUI slots, routes, and slot inputs are host-owned API and may change between OpenCode releases.",
  "RPC events are live-only: clients disconnected during a presetChanged broadcast miss it.",
  "RPC event data must be an object; the presetChanged payload cannot be a scalar, array, or null.",
  "OpenTUI resources need context.renderer.nativeScene ownership and must be destroyed once the renderer is idle.",
  "Truecolor prism cells fall back to the terminal's nearest palette colors when truecolor is unavailable.",
  "The TUI part runs in the terminal only; Desktop surfaces are delivered by the separate GUI part.",
] as const

/**
 * Printstream RPC contract (`rpc.printstream`).
 *
 * Every object schema is closed (`additionalProperties: false`) and every
 * event payload is an object, so callers can rely on exact shapes.
 */
export const PrintstreamRpc = Rpc.define({
  id: "printstream",
  methods: {
    getState: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          preset: { type: "string" },
          polarity: { type: "string" },
          activeClients: { type: "integer" },
          updatedAt: { type: "string" },
          systemTag: { type: "string" },
        },
        required: ["preset", "polarity", "activeClients", "updatedAt", "systemTag"],
        additionalProperties: false,
      },
    },
    setPreset: {
      input: {
        type: "object",
        properties: {
          preset: { type: "string" },
          polarity: { type: "string", enum: ["light", "dark"] },
        },
        required: ["preset"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          preset: { type: "string" },
          polarity: { type: "string" },
        },
        required: ["ok", "preset", "polarity"],
        additionalProperties: false,
      },
      errors: {
        invalid_preset: {
          type: "object",
          properties: {
            preset: { type: "string" },
          },
          required: ["preset"],
          additionalProperties: false,
        },
      },
    },
    getAudit: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          surfaces: { type: "integer" },
          guiSlots: { type: "integer" },
          tuiSlots: { type: "integer" },
          themeTokensDesktop: { type: "integer" },
          themeTokensTui: { type: "integer" },
          hardLimits: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: [
          "surfaces",
          "guiSlots",
          "tuiSlots",
          "themeTokensDesktop",
          "themeTokensTui",
          "hardLimits",
        ],
        additionalProperties: false,
      },
    },
  },
  events: {
    presetChanged: {
      schema: {
        type: "object",
        properties: {
          preset: { type: "string" },
          polarity: { type: "string" },
          source: { type: "string" },
        },
        required: ["preset", "polarity", "source"],
        additionalProperties: false,
      },
    },
  },
})
