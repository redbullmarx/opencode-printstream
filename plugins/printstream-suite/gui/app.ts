// Printstream UI // 01 - app half (contract 1.23).
//
// Runs once per process, before any window half. It:
//   - registers four native View-menu items: open-lab, toggle-hud, toggle-polarity, cycle-shader;
//   - publishes the shared `printstream-ui.meta` contract;
//   - exposes the `printstream-ui_inspect` MCP tool.
//
// Window-half actions are requested by bumping the `app-action` store
// (Store.Value("app-action", ...)); init.ts listens through its `.Changed` signal. Every
// bump is a fresh plain object so repeated clicks of the same menu item always fire:
//
//   { seq: 1, action: "open-lab", id: "open-lab", type: "open-lab", detail: "", at: 1766... }
//
// `action` (also mirrored as `id` and `type`) is one of "open-lab", "toggle-hud",
// "toggle-polarity", "cycle-shader". `detail` carries the new scheme ("light" | "dark")
// for toggle-polarity and "" otherwise.
//
// toggle-polarity flips Theme.SetScheme(...) right here in the app half, so it works even
// when no window half is listening; the bump afterwards lets init.ts refresh HUD chrome
// and play its audio cue. The other three items leave all state changes to init.ts.

"use strict";

const plugin = require("@opencode/plugin");

interface PrintstreamMeta {
    version: string;
    system: string;
    palette: string;
}

type AppActionName = "open-lab" | "toggle-hud" | "toggle-polarity" | "cycle-shader";

interface AppActionPayload {
    seq: number;
    action: string;
    id: string;
    type: string;
    detail: string;
    at: number;
}

interface InspectResult {
    plugin: string;
    version: string;
    system: string;
    palette: string;
    theme: string;
    themeName: string;
    scheme: ThemeScheme;
    polarity: "BLACK_0" | "WHITE_1";
    isDark: boolean;
    shaderPreset: string;
    shaderTarget: string;
    sessionCount: number;
}

const META: PrintstreamMeta = {
    version: "1.0.0",
    system: "PRNTSTRM // 01",
    palette: "PEARLESCENT_6",
};

// Defaults shared with init.ts. The app half runs first, so its defaults are the ones
// every window sees until a store is written.
const DEFAULT_PRESET = "PEARL_SUBTLE";
const DEFAULT_TARGET = "timeline";
const DEFAULT_ACTION: AppActionPayload = { seq: 0, action: "", id: "", type: "", detail: "", at: 0 };

function errMsg(err: unknown): string {
    if (err && typeof err === "object" && "message" in err && (err as { message?: unknown }).message) {
        return String((err as { message: unknown }).message);
    }
    return String(err);
}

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

function withdrawHandle(handle: Contribution | null | undefined): void {
    if (handle && typeof handle.Withdraw === "function") {
        try {
            handle.Withdraw();
        } catch (_err) {
            // already withdrawn
        }
    }
}

module.exports = plugin.defineApp((ctx: AppContext): void => {
    const contributions: Contribution[] = [];
    let disposingConnection: Connection | null = null;
    let disposed = false;

    function svc(name: "Theme"): ThemeService | null;
    function svc(name: "Store"): StoreService | null;
    function svc(name: "Contracts"): ContractsService | null;
    function svc(name: "Sessions"): SessionsService | null;
    function svc(name: "I18n"): I18nService | null;
    function svc(name: string): unknown {
        try {
            return (ctx as unknown as { GetService(serviceName: string): unknown }).GetService(name) || null;
        } catch (err) {
            console.warn("[printstream-ui] app service " + name + " unavailable: " + errMsg(err));
            return null;
        }
    }

    function track<T extends Contribution | null | undefined>(handle: T): T {
        if (handle) contributions.push(handle);
        return handle;
    }

    function storeValue<T>(name: string, fallback: T): StoreValue<T> {
        try {
            if (Store && typeof Store.Value === "function") return Store.Value<T>(name, fallback);
        } catch (err) {
            console.warn("[printstream-ui] Store.Value(" + name + ") failed: " + errMsg(err));
        }
        return memoryCell(fallback);
    }

    const Theme = svc("Theme");
    const Store = svc("Store");
    const Contracts = svc("Contracts");
    const Sessions = svc("Sessions");
    const I18n = svc("I18n");

    // Shared metadata for other plugins and every window half.
    if (Contracts && typeof Contracts.Provide === "function") {
        try {
            track(Contracts.Provide("printstream-ui.meta", META));
        } catch (err) {
            console.warn("[printstream-ui] Contracts.Provide failed: " + errMsg(err));
        }
    }

    // `app-action` is the app -> window signal. `shader-preset` and `shader-target` are
    // declared in plugin.toml and owned by init.ts; the app half only reads them for inspect.
    const appAction = storeValue<AppActionPayload>("app-action", DEFAULT_ACTION);
    const shaderPreset = storeValue<string>("shader-preset", DEFAULT_PRESET);
    const shaderTarget = storeValue<string>("shader-target", DEFAULT_TARGET);

    function label(key: string, fallback: string): string {
        try {
            if (I18n && typeof I18n.Has === "function" && typeof I18n.T === "function" && I18n.Has(key)) {
                const text = I18n.T(key);
                if (typeof text === "string" && text.length > 0 && text !== key) return text;
            } else if (I18n && typeof I18n.T === "function") {
                const text = I18n.T(key);
                if (typeof text === "string" && text.length > 0 && text !== key) return text;
            }
        } catch (_err) {
            // fall through to fallback label
        }
        return fallback;
    }

    function isDark(): boolean {
        try {
            return !!(Theme && typeof Theme.IsDark === "function" && Theme.IsDark());
        } catch (_err) {
            return false;
        }
    }

    function schemeName(): ThemeScheme {
        try {
            if (Theme && typeof Theme.Scheme === "function") {
                const scheme = Theme.Scheme();
                if (scheme === "light" || scheme === "dark" || scheme === "system") return scheme;
            }
        } catch (_err) {
            // fall through
        }
        return "system";
    }

    function currentTheme(): ThemeInfo | null {
        try {
            if (Theme && typeof Theme.Current === "function") return Theme.Current() || null;
        } catch (_err) {
            // fall through
        }
        return null;
    }

    function bump(action: AppActionName, detail?: string): void {
        const prev = appAction.Get();
        const seq = prev && typeof prev === "object" && typeof prev.seq === "number" ? prev.seq + 1 : 1;
        appAction.Set({
            seq,
            action,
            id: action,
            type: action,
            detail: detail || "",
            at: Date.now(),
        });
    }

    track(
        ctx.AddMenubarItem({
            menu: "view",
            id: "open-lab",
            label: label("menu.openLab", "Printstream // Open Lab"),
            order: 60,
            run(): void {
                bump("open-lab");
            },
        })
    );

    track(
        ctx.AddMenubarItem({
            menu: "view",
            id: "toggle-hud",
            label: label("menu.toggleHud", "Printstream // Toggle Tactical HUD"),
            order: 61,
            run(): void {
                bump("toggle-hud");
            },
        })
    );

    track(
        ctx.AddMenubarItem({
            menu: "view",
            id: "toggle-polarity",
            label: label("menu.togglePolarity", "Printstream // Toggle WHITE_1 / BLACK_0"),
            order: 62,
            run(): void {
                const next: ColorScheme = isDark() ? "light" : "dark";
                try {
                    if (Theme && typeof Theme.SetScheme === "function") {
                        Theme.SetScheme(next);
                    }
                } catch (err) {
                    console.warn("[printstream-ui] Theme.SetScheme failed: " + errMsg(err));
                }
                bump("toggle-polarity", next);
            },
        })
    );

    track(
        ctx.AddMenubarItem({
            menu: "view",
            id: "cycle-shader",
            label: label("menu.cycleShader", "Printstream // Cycle PEARLESCENT_6 Shader"),
            order: 63,
            run(): void {
                bump("cycle-shader");
            },
        })
    );

    function sessionCount(): number {
        if (!Sessions || typeof Sessions.List !== "function") return 0;
        try {
            const all = Sessions.List({ server: "*" });
            if (Array.isArray(all)) {
                return all.length;
            }
        } catch (_err) {
            // fall through to the app's own server
        }
        try {
            const local = Sessions.List();
            return Array.isArray(local) ? local.length : 0;
        } catch (_err) {
            return 0;
        }
    }

    track(
        ctx.AddMcpTool<Record<string, never>, InspectResult>({
            name: "inspect",
            description: "Inspect Printstream UI plugin state, active theme polarity, and shader preset.",
            inputSchema: {
                type: "object",
                properties: {},
                additionalProperties: false,
            },
            call(): InspectResult {
                const theme = currentTheme();
                const scheme = schemeName();
                const dark = isDark();
                return {
                    plugin: ctx.id,
                    version: META.version,
                    system: META.system,
                    palette: META.palette,
                    theme: theme && theme.id ? theme.id : "",
                    themeName: theme && theme.name ? theme.name : "",
                    scheme,
                    polarity: dark ? "BLACK_0" : "WHITE_1",
                    isDark: dark,
                    shaderPreset: shaderPreset.Get(),
                    shaderTarget: shaderTarget.Get(),
                    sessionCount: sessionCount(),
                };
            },
        })
    );

    function dispose(): void {
        if (disposed) return;
        disposed = true;
        for (let i = contributions.length - 1; i >= 0; i--) {
            withdrawHandle(contributions[i]);
        }
        contributions.length = 0;
        if (disposingConnection && typeof disposingConnection.Disconnect === "function") {
            try {
                disposingConnection.Disconnect();
            } catch (_err) {
                // already disconnected
            }
        }
        disposingConnection = null;
    }

    if (ctx.Disposing && typeof ctx.Disposing.Connect === "function") {
        try {
            disposingConnection = ctx.Disposing.Connect(dispose) || null;
        } catch (err) {
            console.warn("[printstream-ui] ctx.Disposing.Connect failed: " + errMsg(err));
        }
    }
});
