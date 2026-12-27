import { Plugin } from "@opencode/plugin"
import {
  PRINTSTREAM_HARD_LIMITS,
  PRINTSTREAM_PRESETS,
  PRINTSTREAM_TUI_SLOTS,
  PrintstreamRpc,
  isPrintstreamPolarity,
  isPrintstreamPreset,
} from "./rpc.js"
import type { PrintstreamPolarity, PrintstreamPreset } from "./rpc.js"

const DEFAULT_PRESET: PrintstreamPreset = "PEARL_SUBTLE"
const DEFAULT_POLARITY: PrintstreamPolarity = "light"
const SYSTEM_TAG = "XX PRNTSTRM // 01"
const EVENT_SOURCE = "rpc"

/**
 * Capability audit returned by `getAudit`.
 *
 * - `surfaces`: Top-level Printstream surfaces contributed across the suite:
 *   10 in the TUI (5 slot claims, Lab panel, proof-sheet route, markdown proof
 *   block, preset picker, Control Deck) and 17 in Desktop (`ctx.AddSlot` x7,
 *   Lab panel, titlebar item, theme (`ctx.AddTheme`), HUD window, code block,
 *   code-block action, mention provider, dialog, popover, settings page).
 * - `guiSlots` / `tuiSlots`: slot claims registered by the GUI and TUI parts.
 * - `themeTokensDesktop`: `v2Overrides` count in `.opencode/themes/printstream.json`
 *   (matches `gui/theme-data.js`).
 * - `themeTokensTui`: distinct RGBA tokens in the resolved Printstream TUI V2 theme.
 */
const AUDIT = {
  surfaces: 27,
  guiSlots: 7,
  tuiSlots: PRINTSTREAM_TUI_SLOTS.length,
  themeTokensDesktop: 63,
  themeTokensTui: 208,
} as const

/**
 * Printstream suite server part.
 *
 * Owns the authoritative finish state (preset + polarity) and exposes it to
 * TUI, GUI, and external clients through the strict `PrintstreamRpc` contract.
 */
export default Plugin.define({
  id: "printstream-suite",
  async setup(ctx) {
    let preset: PrintstreamPreset = DEFAULT_PRESET
    let polarity: PrintstreamPolarity = DEFAULT_POLARITY
    let updatedAt = new Date().toISOString()
    let disposed = false

    // The server-side control surface counts itself while the registration is
    // live. TUI and GUI clients read the same value through `getState`.
    let activeClients = 1

    let emitPresetChanged:
      | ((nextPreset: PrintstreamPreset, nextPolarity: PrintstreamPolarity) => Promise<void>)
      | undefined

    const registration = await ctx.rpc.register(PrintstreamRpc, {
      getState: async () => ({
        preset,
        polarity,
        activeClients,
        updatedAt,
        systemTag: SYSTEM_TAG,
      }),

      setPreset: async (input, call) => {
        if (disposed) {
          return call.error("invalid_preset", "Printstream suite is shutting down.", {
            preset: typeof (input as { preset?: unknown } | null)?.preset === "string"
              ? (input as { preset: string }).preset
              : "",
          })
        }

        const raw = (input ?? {}) as { preset?: unknown; polarity?: unknown }
        const requestedPreset = typeof raw.preset === "string" ? raw.preset : ""

        if (!isPrintstreamPreset(requestedPreset)) {
          return call.error(
            "invalid_preset",
            `Unknown Printstream preset "${requestedPreset}". Expected one of: ${PRINTSTREAM_PRESETS.join(", ")}.`,
            { preset: requestedPreset },
          )
        }

        preset = requestedPreset
        polarity = isPrintstreamPolarity(raw.polarity) ? raw.polarity : polarity
        updatedAt = new Date().toISOString()
        activeClients = Math.max(1, activeClients)

        if (!disposed && emitPresetChanged) {
          try {
            await emitPresetChanged(preset, polarity)
          } catch {
            // Ignore emit failures during plugin shutdown.
          }
        }

        return {
          ok: true,
          preset,
          polarity,
        }
      },

      getAudit: async () => ({
        surfaces: AUDIT.surfaces,
        guiSlots: AUDIT.guiSlots,
        tuiSlots: AUDIT.tuiSlots,
        themeTokensDesktop: AUDIT.themeTokensDesktop,
        themeTokensTui: AUDIT.themeTokensTui,
        hardLimits: [...PRINTSTREAM_HARD_LIMITS],
      }),
    })

    emitPresetChanged = (nextPreset, nextPolarity) =>
      registration.events.emit("presetChanged", {
        preset: nextPreset,
        polarity: nextPolarity,
        source: EVENT_SOURCE,
      })

    return async () => {
      if (disposed) return
      disposed = true
      activeClients = 0
      emitPresetChanged = undefined
      await registration.dispose()
    }
  },
})
