// Printstream // PEARL_6 — isolated web embed proof sheet (contract 1.23).
//
// The CSS escape hatch: an isolated webview created with Embeds.CreateAsync({ html, css })
// and styled live with Embeds.InsertCss. It is the one place real CSS runs — @keyframes
// pearlescent sheen sweep, 45-degree clip-path chamfers and a Swiss proof-sheet grid.
//
// Bidirectional bridge:
//   page -> host   window.opencode.postMessage({ action, value })  -> Embeds.Message signal
//   host -> page   Embeds.PostMessage(id, payload)                  -> "opencode:message" event
//
// Pure module: no host modules and no Node builtins (safe to require from Node for checks).

"use strict";

const EMBED_DEFAULT_WIDTH = 400;
const EMBED_DEFAULT_HEIGHT = 320;

// Actions the page's buttons post. Keep in sync with init.js handleEmbedPayload().
const EMBED_ACTIONS = {
    polarity: "polarity.flip",
    cycleShader: "shader.cycle",
    playChime: "audio.cue",
    openLab: "lab.open",
};

const EMBED_CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; background: #F4F4F1; }
body {
  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}

/* ── Token sheet: WHITE_1 pearl (default) / BLACK_0 void ───────────────────── */
.ps-root {
  --paper: #F4F4F1;
  --plate: #FAFAF8;
  --ink: #0B0B0D;
  --ink-2: #2E2F36;
  --muted: #5B5D68;
  --faint: #858794;
  --line: rgba(11, 11, 13, 0.14);
  --line-strong: rgba(11, 11, 13, 0.30);
  --grid: rgba(11, 11, 13, 0.055);
  --grid-major: rgba(11, 11, 13, 0.085);
  --chip: rgba(11, 11, 13, 0.06);
  --chip-strong: rgba(11, 11, 13, 0.12);
  --film-opacity: 0.42;
  --film-mix: 0.55;
  --sheen-opacity: 0.55;
  --p1: #5FE3F0;
  --p2: #B39CFF;
  --p3: #EE82E6;
  --p4: #FF8FCB;
  --p5: #FFD98A;
  --p6: #7DF0C8;
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-height: 100vh;
  padding: 13px 13px 10px;
  overflow: hidden;
  color: var(--ink);
  background: var(--paper);
  transition: background-color 0.25s ease, color 0.25s ease;
}
.ps-root[data-theme="dark"] {
  --paper: #0B0B0D;
  --plate: #111114;
  --ink: #F4F4F1;
  --ink-2: #C9CAD1;
  --muted: #A2A4AE;
  --faint: #6F727D;
  --line: rgba(244, 244, 241, 0.14);
  --line-strong: rgba(244, 244, 241, 0.30);
  --grid: rgba(244, 244, 241, 0.06);
  --grid-major: rgba(244, 244, 241, 0.095);
  --chip: rgba(244, 244, 241, 0.08);
  --chip-strong: rgba(244, 244, 241, 0.16);
  --film-opacity: 0.6;
  --film-mix: 0.72;
  --sheen-opacity: 0.72;
}
html[data-theme="dark"], html[data-theme="dark"] body { background: #0B0B0D; }

/* ── Swiss proof-sheet grid: 16px minors + 64px majors ─────────────────────── */
.ps-grid {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-image:
    linear-gradient(to right, var(--grid-major) 1px, transparent 1px),
    linear-gradient(to bottom, var(--grid-major) 1px, transparent 1px),
    linear-gradient(to right, var(--grid) 1px, transparent 1px),
    linear-gradient(to bottom, var(--grid) 1px, transparent 1px);
  background-size: 64px 64px, 64px 64px, 16px 16px, 16px 16px;
  -webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.4) 100%);
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.4) 100%);
}
.ps-root > *:not(.ps-grid) { position: relative; z-index: 1; }

.ps-mono {
  font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}
.ps-dim { color: var(--muted); }

/* ── Header ────────────────────────────────────────────────────────────────── */
.ps-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-strong);
}
.ps-brand { display: flex; align-items: center; gap: 9px; min-width: 0; }
.ps-xx {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 8px 4px 7px;
  background: var(--ink);
  color: var(--paper);
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.06em;
  line-height: 1;
  clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%);
}
.ps-kicker {
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 8px;
  font-weight: 600;
  letter-spacing: 0.18em;
  color: var(--muted);
  white-space: nowrap;
}
.ps-title {
  margin: 1px 0 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0.07em;
  line-height: 1;
  color: var(--ink);
}
.ps-tag {
  flex: none;
  padding: 3px 8px;
  border: 1px solid var(--line-strong);
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--ink);
  white-space: nowrap;
  clip-path: polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px);
}

/* ── Hero plate: 45-degree clip-path chamfers + animated PEARLESCENT_6 film ── */
.ps-hero {
  position: relative;
  overflow: hidden;
  padding: 10px 11px 10px;
  background: var(--plate);
  border: 1px solid var(--line-strong);
  clip-path: polygon(
    0 0,
    calc(100% - 18px) 0,
    100% 18px,
    100% 100%,
    18px 100%,
    0 calc(100% - 18px)
  );
}
.ps-hero::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  background: repeating-linear-gradient(
    0deg,
    rgba(11, 11, 13, 0.045) 0,
    rgba(11, 11, 13, 0.045) 1px,
    transparent 1px,
    transparent 16px
  );
  mix-blend-mode: soft-light;
  opacity: 0.55;
}
.ps-root[data-theme="dark"] .ps-hero::after {
  background: repeating-linear-gradient(
    0deg,
    rgba(244, 244, 241, 0.055) 0,
    rgba(244, 244, 241, 0.055) 1px,
    transparent 1px,
    transparent 16px
  );
}
.ps-hero-film {
  position: absolute;
  inset: -2px;
  z-index: 0;
  background: linear-gradient(
    112deg,
    var(--p1) 0%,
    var(--p2) 18%,
    var(--p3) 37%,
    var(--p4) 55%,
    var(--p5) 73%,
    var(--p6) 89%,
    var(--p1) 100%
  );
  background-size: 320% 320%;
  opacity: var(--film-opacity);
  filter: saturate(1.08);
  animation: ps-film 11s linear infinite;
  pointer-events: none;
}
.ps-hero-sheen {
  position: absolute;
  top: -25%;
  bottom: -25%;
  left: 0;
  width: 42%;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    100deg,
    rgba(255, 255, 255, 0) 0%,
    rgba(255, 255, 255, 0.08) 24%,
    rgba(255, 255, 255, 0.86) 50%,
    rgba(255, 255, 255, 0.08) 76%,
    rgba(255, 255, 255, 0) 100%
  );
  transform: translateX(-140%) skewX(-18deg);
  mix-blend-mode: soft-light;
  filter: blur(0.4px);
  animation: ps-sheen 4.6s cubic-bezier(0.45, 0.05, 0.3, 1) infinite;
}
.ps-hero-meta {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 24px;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--ink);
}
.ps-hero-meta .ps-dim {
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ps-grip {
  position: relative;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 64%;
  margin: 0 0 11px auto;
}
.ps-grip i {
  display: block;
  height: 4px;
  background: linear-gradient(90deg, var(--p1), var(--p2), var(--p3), var(--p4), var(--p5), var(--p6), var(--p1));
  background-size: 200% 100%;
  animation: ps-grip 6s linear infinite;
}
.ps-grip i:nth-child(1) { width: 100%; }
.ps-grip i:nth-child(2) { width: 82%; animation-delay: -1.4s; }
.ps-grip i:nth-child(3) { width: 100%; animation-delay: -2.8s; }
.ps-grip i:nth-child(4) { width: 64%; animation-delay: -4.2s; }

.ps-rows {
  position: relative;
  z-index: 3;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}
.ps-rows > div {
  padding-top: 5px;
  border-top: 1px solid var(--line-strong);
  min-width: 0;
}
.ps-rows span {
  display: block;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 7.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: var(--muted);
}
.ps-rows b {
  display: block;
  margin-top: 2px;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── Chamfered action buttons ──────────────────────────────────────────────── */
.ps-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.ps-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 8px 6px;
  border: 0;
  margin: 0;
  cursor: pointer;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.09em;
  line-height: 1.2;
  text-transform: uppercase;
  color: var(--ink);
  background: var(--chip);
  background-size: 220% 100%;
  box-shadow: inset 0 0 0 1px var(--line-strong);
  clip-path: polygon(9px 0, 100% 0, 100% calc(100% - 9px), calc(100% - 9px) 100%, 0 100%, 0 9px);
  transition: transform 0.12s ease, color 0.15s ease, background-color 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}
.ps-btn-ico { font-size: 11px; line-height: 1; }
.ps-btn:hover, .ps-btn:focus-visible {
  color: #0B0B0D;
  background: linear-gradient(105deg, var(--p1), var(--p2), var(--p3), var(--p4), var(--p5), var(--p6), var(--p1));
  background-size: 220% 100%;
  box-shadow: none;
  animation: ps-grip 2.8s linear infinite;
  outline: none;
}
.ps-btn:focus-visible { box-shadow: inset 0 0 0 2px #0B0B0D; }
.ps-btn:active, .ps-btn.is-pressed { transform: translateY(1px) scale(0.985); }
.ps-btn.ps-primary { color: var(--paper); background: var(--ink); box-shadow: none; }
.ps-btn.ps-primary:hover, .ps-btn.ps-primary:focus-visible {
  color: #0B0B0D;
  background: linear-gradient(105deg, var(--p1), var(--p2), var(--p3), var(--p4), var(--p5), var(--p6), var(--p1));
  background-size: 220% 100%;
}

/* ── Footer status ─────────────────────────────────────────────────────────── */
.ps-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding-top: 7px;
  border-top: 1px solid var(--line);
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-size: 8px;
  font-weight: 600;
  letter-spacing: 0.11em;
  color: var(--muted);
  white-space: nowrap;
}
.ps-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #12A574;
  box-shadow: 0 0 0 2px rgba(18, 165, 116, 0.24);
  animation: ps-pulse 2.2s ease-in-out infinite;
}
#ps-status {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-2);
}
.ps-foot .ps-dim { flex: none; }

/* ── Keyframes ─────────────────────────────────────────────────────────────── */
@keyframes ps-film {
  0% { background-position: 0% 50%; filter: hue-rotate(0deg) saturate(1.08); }
  50% { background-position: 100% 50%; filter: hue-rotate(26deg) saturate(1.24); }
  100% { background-position: 0% 50%; filter: hue-rotate(0deg) saturate(1.08); }
}
@keyframes ps-sheen {
  0% { transform: translateX(-140%) skewX(-18deg); opacity: 0; }
  10% { opacity: var(--sheen-opacity); }
  46% { transform: translateX(340%) skewX(-18deg); opacity: var(--sheen-opacity); }
  58%, 100% { transform: translateX(340%) skewX(-18deg); opacity: 0; }
}
@keyframes ps-grip {
  0% { background-position: 0% 50%; }
  100% { background-position: 200% 50%; }
}
@keyframes ps-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(0.82); }
}

@media (prefers-reduced-motion: reduce) {
  .ps-hero-film, .ps-hero-sheen, .ps-grip i, .ps-dot, .ps-btn:hover, .ps-btn:focus-visible {
    animation: none !important;
  }
  .ps-hero-sheen { opacity: 0; }
  .ps-btn { transition: none; }
}
@media (max-width: 300px) {
  .ps-actions { grid-template-columns: 1fr; }
  .ps-kicker { display: none; }
}
`.trim();

// Page script (classic ES5-flavoured JS so it runs in any webview).
const EMBED_SCRIPT = `
(function () {
  var root = document.querySelector(".ps-root");
  var statusEl = document.getElementById("ps-status");
  var presetEl = document.getElementById("ps-preset");
  var polarityEl = document.getElementById("ps-polarity");

  function stamp() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function setStatus(text) {
    if (statusEl) statusEl.textContent = String(text).toUpperCase();
  }
  function setTheme(dark) {
    var name = dark ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", name);
    if (root) root.setAttribute("data-theme", name);
    if (polarityEl) polarityEl.textContent = dark ? "BLACK_0" : "WHITE_1";
  }
  function setPreset(preset) {
    if (presetEl && preset) presetEl.textContent = "SHADER // " + String(preset).toUpperCase();
  }
  function send(action, value) {
    var payload = { source: "printstream-embed", action: action, value: value || "", at: Date.now() };
    try {
      if (window.opencode && typeof window.opencode.postMessage === "function") {
        window.opencode.postMessage(payload);
        setStatus("SENT " + action + " // " + stamp());
      } else {
        setStatus("NO BRIDGE // window.opencode unavailable");
      }
    } catch (err) {
      setStatus("POST FAILED // " + (err && err.message ? err.message : "error"));
    }
  }

  document.addEventListener("click", function (ev) {
    var target = ev.target;
    var btn = target && target.closest ? target.closest("[data-action]") : null;
    if (!btn) return;
    ev.preventDefault();
    btn.classList.add("is-pressed");
    setTimeout(function () { btn.classList.remove("is-pressed"); }, 150);
    send(btn.getAttribute("data-action"), btn.getAttribute("data-value") || "");
  });

  window.addEventListener("opencode:message", function (ev) {
    var msg = ev && ev.detail !== undefined ? ev.detail : null;
    if (typeof msg === "string") {
      try { msg = JSON.parse(msg); } catch (err) { msg = null; }
    }
    if (!msg || typeof msg !== "object") return;
    if (typeof msg.dark === "boolean") setTheme(msg.dark);
    if (typeof msg.preset === "string" && msg.preset) setPreset(msg.preset);
    if (msg.type === "ack" || msg.type === "state" || msg.type === "theme") {
      setStatus((msg.type === "ack" ? "ACK " : "SYNC ") + (msg.action || msg.type) + " // " + stamp());
    }
    if (typeof msg.message === "string" && msg.message) setStatus(msg.message);
  });

  setTheme(!!(root && root.getAttribute("data-theme") === "dark"));
  setStatus("EMBED READY // postMessage ARMED");
})();
`.trim();

/**
 * Build the self-contained proof-sheet HTML document for Embeds.CreateAsync({ html }).
 * All styling lives in EMBED_CSS (passed as `css` and injected again via InsertCss).
 *
 * @param {boolean} dark initial polarity (true = BLACK_0, false = WHITE_1)
 * @returns {string} complete HTML document
 */
function BUILD_EMBED_HTML(dark) {
    const theme = dark ? "dark" : "light";
    const lines = [
        "<!doctype html>",
        '<html lang="en" data-theme="' + theme + '">',
        "<head>",
        '<meta charset="utf-8" />',
        '<meta name="viewport" content="width=device-width, initial-scale=1" />',
        "<title>PRNTSTRM // PROOF SHEET</title>",
        "</head>",
        "<body>",
        '<div class="ps-root" data-theme="' + theme + '" id="ps-root">',
        '  <div class="ps-grid" aria-hidden="true"></div>',
        "",
        '  <header class="ps-head">',
        '    <div class="ps-brand">',
        '      <span class="ps-xx" aria-hidden="true">XX</span>',
        "      <div>",
        '        <div class="ps-kicker">PRNTSTRM // 01 // EMBED_06</div>',
        '        <h1 class="ps-title">PROOF SHEET</h1>',
        "      </div>",
        "    </div>",
        '    <span class="ps-tag" id="ps-polarity" title="Active theme polarity">' +
            (dark ? "BLACK_0" : "WHITE_1") +
            "</span>",
        "  </header>",
        "",
        '  <section class="ps-hero" aria-label="PEARLESCENT_6 film plate">',
        '    <div class="ps-hero-film" aria-hidden="true"></div>',
        '    <div class="ps-hero-sheen" aria-hidden="true"></div>',
        '    <div class="ps-hero-meta">',
        "      <span>PEARLESCENT_6</span>",
        '      <span class="ps-dim" id="ps-preset">SHADER // PEARL_SUBTLE</span>',
        "    </div>",
        '    <div class="ps-grip" aria-hidden="true"><i></i><i></i><i></i><i></i></div>',
        '    <div class="ps-rows">',
        "      <div><span>ENGINE</span><b>RUNE / WGPU</b></div>",
        "      <div><span>FILM</span><b>6 STOPS</b></div>",
        "      <div><span>PARTIALS</span><b>1318/1976/2637 HZ</b></div>",
        "    </div>",
        "  </section>",
        "",
        '  <section class="ps-actions" aria-label="Native Rune actions">',
        '    <button type="button" class="ps-btn ps-chamfer-btn ps-primary" data-action="' +
            EMBED_ACTIONS.polarity +
            '" title="Flip WHITE_1 / BLACK_0 in the native theme">',
        '      <span class="ps-btn-ico" aria-hidden="true">&#9680;</span><span>FLIP WHITE_1 / BLACK_0</span>',
        "    </button>",
        '    <button type="button" class="ps-btn ps-chamfer-btn" data-action="' +
            EMBED_ACTIONS.cycleShader +
            '" title="Cycle the PEARLESCENT_6 WGSL shader preset">',
        '      <span class="ps-btn-ico" aria-hidden="true">&#9670;</span><span>CYCLE WGSL SHADER</span>',
        "    </button>",
        '    <button type="button" class="ps-btn ps-chamfer-btn" data-action="' +
            EMBED_ACTIONS.playChime +
            '" data-value="PEARLESCENT_6" title="Play the native PEARLESCENT_6 WAV cue">',
        '      <span class="ps-btn-ico" aria-hidden="true">&#9834;</span><span>PLAY PEARLESCENT_6</span>',
        "    </button>",
        '    <button type="button" class="ps-btn ps-chamfer-btn" data-action="' +
            EMBED_ACTIONS.openLab +
            '" title="Open the native Printstream UI Lab panel">',
        '      <span class="ps-btn-ico" aria-hidden="true">&#9635;</span><span>OPEN NATIVE LAB</span>',
        "    </button>",
        "  </section>",
        "",
        '  <footer class="ps-foot">',
        '    <span class="ps-dot" aria-hidden="true"></span>',
        '    <span id="ps-status" role="status" aria-live="polite">EMBED READY // postMessage ARMED</span>',
        '    <span class="ps-dim">ISOLATED // CSS</span>',
        "  </footer>",
        "</div>",
        "<script>",
        EMBED_SCRIPT,
        "<" + "/script>",
        "</body>",
        "</html>",
    ];
    return lines.join("\n");
}

module.exports = {
    BUILD_EMBED_HTML,
    EMBED_CSS,
    EMBED_ACTIONS,
    EMBED_DEFAULT_WIDTH,
    EMBED_DEFAULT_HEIGHT,
};
