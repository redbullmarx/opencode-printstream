#!/usr/bin/env node
// Zero-dependency verification suite for opencode-printstream (Node >= 22.13, or Node >= 20 with Bun).
// Validates themes, WCAG AA contrast, Rune GUI bundle limits, plugin.toml,
// pure TS/JS modules, mock Rune host smoke tests, SVGs, WGSL shaders, locales,
// TypeScript syntax (stripTypeScriptTypes / Bun), cross-surface parity, and hygiene.

import assert from "node:assert/strict";
import fs from "node:fs";
import * as nodeModule from "node:module";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const GUI_DIR = path.join(ROOT, "plugins", "printstream-suite", "gui");

/** @typedef {{ full: string; rel: string; lstat: fs.Stats }} WalkEntry */
/** @typedef {{ name: string; ok: boolean; error?: unknown }} CheckResult */
/** @typedef {{ name: string; scope?: string }} TomlStore */
/** @typedef {{ id: string; page?: string; title?: string; description?: string; keywords?: string }} TomlSettingsSearch */
/**
 * @typedef {{
 *   id: string;
 *   name: string;
 *   version: string;
 *   contract: string;
 *   description?: string;
 *   entry: string;
 *   app: string;
 *   os?: string[];
 *   channels?: string[];
 *   capabilities?: string[];
 *   authors?: string[];
 *   homepage?: string;
 *   license?: string;
 *   stores?: TomlStore[];
 *   settings_search?: TomlSettingsSearch[];
 *   [key: string]: unknown;
 * }} TomlManifest
 */
/** @typedef {{ Connect: (fn: (...args: any[]) => void) => { Disconnect: () => void }; Fire: (...args: any[]) => void; Version: () => number; size: () => number }} MockSignal */
/** @typedef {{ Get: () => any; Set: (next: any) => void; Version: () => number; Changed: MockSignal }} MockStoreCell */
/** @typedef {{ entry: Record<string, unknown>; Withdraw: () => void; withdrawn: boolean }} TrackedHandle */

/** @type {CheckResult[]} */
const checks = [];
let failed = 0;

/** @type {boolean | null} */
let bunAvailableCache = null;

/** @returns {boolean} */
function hasBun() {
  if (bunAvailableCache !== null) return bunAvailableCache;
  try {
    execFileSync("bun", ["--version"], { stdio: "ignore" });
    bunAvailableCache = true;
  } catch {
    bunAvailableCache = false;
  }
  return bunAvailableCache;
}

/**
 * @param {string} name
 * @param {() => void} fn
 */
function check(name, fn) {
  try {
    fn();
    checks.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    checks.push({ name, ok: false, error: err });
    console.error(`FAIL  ${name}`);
    const detail =
      err instanceof Error && err.stack
        ? err.stack.split("\n").slice(0, 4).join("\n      ")
        : String(err);
    console.error(`      ${detail}`);
  }
}

/**
 * @param {string} rel
 * @returns {string}
 */
function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

/**
 * @param {string} rel
 * @returns {any}
 */
function readJson(rel) {
  return JSON.parse(readText(rel));
}

/**
 * @param {unknown} val
 * @returns {val is Record<string, unknown>}
 */
function isRecord(val) {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * @param {string} src
 * @returns {string}
 */
function stripJsoncComments(src) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && next === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i++;
    } else {
      out += ch;
    }
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}

/**
 * Strip TypeScript syntax so CommonJS GUI modules can execute in `node:vm`.
 * Uses Node's built-in `stripTypeScriptTypes` (>= 22.13) and falls back to
 * `Bun.Transpiler` on Node 20..22.12 when `bun` is installed.
 *
 * @param {string} code
 * @param {string} filename
 * @returns {string}
 */
function stripTypeScript(code, filename) {
  if (filename.endsWith(".js")) return code;
  const isTsx = filename.endsWith(".tsx");
  if (!isTsx && !filename.endsWith(".jsx") && typeof nodeModule.stripTypeScriptTypes === "function") {
    return nodeModule.stripTypeScriptTypes(code, { mode: "strip" });
  }
  if (hasBun()) {
    const loader = isTsx ? "tsx" : filename.endsWith(".jsx") ? "jsx" : "ts";
    return execFileSync(
      "bun",
      [
        "-e",
        `const fs=require("fs");const src=fs.readFileSync(0,"utf8");process.stdout.write(new Bun.Transpiler({loader:${JSON.stringify(loader)}}).transformSync(src));`,
      ],
      { input: code, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
    );
  }
  throw new Error(
    `Cannot strip TypeScript types from ${path.relative(ROOT, filename)}: requires Node.js >= 22.13 or Bun on PATH.`
  );
}

/**
 * Lexically strips comments and string/template literals from JS/TS source so
 * static keyword checks do not false-positive on comments or embedded HTML/CSS.
 *
 * @param {string} src
 * @returns {{ codeOnly: string; noCommentsOrTemplates: string }}
 */
function stripCommentsAndStrings(src) {
  let codeOnly = "";
  let noCommentsOrTemplates = "";
  /** @type {number[]} */
  const templateBraceStack = [];
  let inTemplate = false;
  let prevToken = "";

  const REGEX_PRECEDING_WORDS = new Set([
    "return",
    "case",
    "throw",
    "typeof",
    "void",
    "delete",
    "in",
    "instanceof",
    "new",
    "await",
    "yield",
    "else",
    "do",
  ]);
  const REGEX_PRECEDING_CHARS = new Set([
    "",
    "(",
    "[",
    "{",
    ",",
    ";",
    ":",
    "=",
    "?",
    "!",
    "&",
    "|",
    "^",
    "~",
    "+",
    "-",
    "*",
    "%",
    "<",
    ">",
  ]);

  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (inTemplate) {
      if (ch === "\\") {
        const esc = src[i + 1] || "";
        const filler = esc === "\n" ? " \n" : "  ";
        codeOnly += filler;
        noCommentsOrTemplates += filler;
        i += 2;
        continue;
      }
      if (ch === "$" && next === "{") {
        codeOnly += "${";
        noCommentsOrTemplates += "${";
        inTemplate = false;
        prevToken = "{";
        i += 2;
        continue;
      }
      if (ch === "`") {
        templateBraceStack.pop();
        codeOnly += "`";
        noCommentsOrTemplates += "`";
        inTemplate = false;
        prevToken = "`";
        i++;
        continue;
      }
      const out = ch === "\n" ? "\n" : " ";
      codeOnly += out;
      noCommentsOrTemplates += out;
      i++;
      continue;
    }

    if (ch === "/" && next === "/") {
      codeOnly += "  ";
      noCommentsOrTemplates += "  ";
      i += 2;
      while (i < src.length && src[i] !== "\n") {
        codeOnly += " ";
        noCommentsOrTemplates += " ";
        i++;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      codeOnly += "  ";
      noCommentsOrTemplates += "  ";
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        const out = src[i] === "\n" ? "\n" : " ";
        codeOnly += out;
        noCommentsOrTemplates += out;
        i++;
      }
      if (i < src.length) {
        codeOnly += "  ";
        noCommentsOrTemplates += "  ";
        i += 2;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      let raw = quote;
      let blank = quote;
      i++;
      while (i < src.length) {
        const c = src[i];
        raw += c;
        if (c === "\\") {
          const n = src[i + 1] || "";
          raw += n;
          blank += n === "\n" ? " \n" : "  ";
          i += 2;
          continue;
        }
        if (c === quote) {
          blank += quote;
          i++;
          break;
        }
        blank += c === "\n" ? "\n" : " ";
        i++;
      }
      codeOnly += blank;
      noCommentsOrTemplates += raw;
      prevToken = quote;
      continue;
    }

    if (ch === "`") {
      templateBraceStack.push(0);
      inTemplate = true;
      codeOnly += "`";
      noCommentsOrTemplates += "`";
      prevToken = "`";
      i++;
      continue;
    }

    if (
      ch === "/" &&
      (REGEX_PRECEDING_CHARS.has(prevToken) || REGEX_PRECEDING_WORDS.has(prevToken))
    ) {
      let inClass = false;
      let blank = "/";
      i++;
      while (i < src.length) {
        const c = src[i];
        if (c === "\\") {
          blank += "  ";
          i += 2;
          continue;
        }
        if (c === "[") {
          inClass = true;
        } else if (c === "]" && inClass) {
          inClass = false;
        } else if (c === "/" && !inClass) {
          blank += "/";
          i++;
          break;
        } else if (c === "\n") {
          blank += "\n";
          i++;
          break;
        }
        blank += " ";
        i++;
      }
      codeOnly += blank;
      noCommentsOrTemplates += blank;
      prevToken = "/";
      continue;
    }

    if (ch === "{") {
      if (templateBraceStack.length > 0) {
        templateBraceStack[templateBraceStack.length - 1] += 1;
      }
      codeOnly += ch;
      noCommentsOrTemplates += ch;
      prevToken = "{";
      i++;
      continue;
    }

    if (ch === "}") {
      if (templateBraceStack.length > 0) {
        const top = templateBraceStack[templateBraceStack.length - 1];
        if (top === 0) {
          inTemplate = true;
        } else {
          templateBraceStack[templateBraceStack.length - 1] = top - 1;
        }
      }
      codeOnly += ch;
      noCommentsOrTemplates += ch;
      prevToken = "}";
      i++;
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      let word = ch;
      i++;
      while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) {
        word += src[i];
        i++;
      }
      codeOnly += word;
      noCommentsOrTemplates += word;
      prevToken = word;
      continue;
    }

    codeOnly += ch;
    noCommentsOrTemplates += ch;
    if (!/\s/.test(ch)) {
      prevToken = ch;
    }
    i++;
  }

  return { codeOnly, noCommentsOrTemplates };
}

/**
 * @param {string} hex
 * @returns {number}
 */
function luminance(hex) {
  const h = hex.replace("#", "").slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const c = parseInt(h.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * @param {string} label
 * @param {string} fg
 * @param {string} bg
 * @param {number} [min]
 */
function assertContrast(label, fg, bg, min = 4.5) {
  const ratio = contrast(fg, bg);
  assert.ok(
    ratio >= min,
    `${label}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1 (requires >= ${min}:1)`
  );
}

/**
 * @param {Record<string, unknown>} base
 * @param {Record<string, unknown>} [over]
 * @returns {Record<string, unknown>}
 */
function mergeDeep(base, over) {
  const out = /** @type {Record<string, unknown>} */ (structuredClone(base));
  for (const [k, v] of Object.entries(over || {})) {
    const cur = out[k];
    if (isRecord(v) && isRecord(cur)) {
      out[k] = mergeDeep(cur, v);
    } else {
      out[k] = structuredClone(v);
    }
  }
  return out;
}

/**
 * @param {unknown} obj
 * @param {string} dotted
 * @returns {unknown}
 */
function getPath(obj, dotted) {
  return dotted.split(".").reduce(
    /** @param {unknown} acc @param {string} k */
    (acc, k) => (isRecord(acc) ? acc[k] : undefined),
    obj
  );
}

/**
 * @param {string} dir
 * @param {string} [base]
 * @param {WalkEntry[]} [acc]
 * @param {Set<string>} [pruneDirs]
 * @returns {WalkEntry[]}
 */
function walkFiles(dir, base = dir, acc = [], pruneDirs = new Set()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full);
    if (entry.isDirectory()) {
      if (pruneDirs.has(entry.name)) continue;
      walkFiles(full, base, acc, pruneDirs);
    } else {
      acc.push({ full, rel, lstat: fs.lstatSync(full) });
    }
  }
  return acc;
}

/**
 * @param {string} dir
 * @param {string} id
 * @returns {string}
 */
function resolveLocalModule(dir, id) {
  const direct = path.join(dir, id);
  if (/\.(?:ts|tsx|js|jsx)$/.test(id) && fs.existsSync(direct)) {
    return direct;
  }
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return direct;
  }
  for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
    const candidate = `${direct}${ext}`;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return `${direct}.ts`;
}

/**
 * @param {string} absPath
 * @param {Record<string, unknown>} [mocks]
 * @param {Record<string, unknown>} [extraGlobals]
 * @returns {any}
 */
function loadCjsIsolated(absPath, mocks = {}, extraGlobals = {}) {
  /** @type {Map<string, { exports: unknown }>} */
  const cache = new Map();

  /**
   * @param {string} file
   * @returns {any}
   */
  function load(file) {
    const resolved = path.resolve(file);
    const cached = cache.get(resolved);
    if (cached) return cached.exports;
    const dir = path.dirname(resolved);
    const rawCode = fs.readFileSync(resolved, "utf8");
    const code = stripTypeScript(rawCode, resolved);
    /** @type {{ exports: unknown }} */
    const mod = { exports: {} };
    cache.set(resolved, mod);

    /**
     * @param {string} id
     * @returns {unknown}
     */
    const localRequire = (id) => {
      if (Object.prototype.hasOwnProperty.call(mocks, id)) return mocks[id];
      if (id.startsWith(".")) {
        return load(resolveLocalModule(dir, id));
      }
      throw new Error(`Disallowed require("${id}") in ${path.relative(ROOT, resolved)}`);
    };

    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      console: /** @type {Console} */ (extraGlobals.console || console),
      Math,
      Number,
      String,
      Object,
      Array,
      Boolean,
      Date,
      JSON,
      RegExp,
      Error,
      TypeError,
      Promise,
      Uint8Array,
      Float64Array,
      ArrayBuffer,
      DataView,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
      ...extraGlobals,
    };
    const script = new vm.Script(`(function(exports, require, module) {\n${code}\n})`, {
      filename: resolved,
    });
    const fn = script.runInNewContext(sandbox);
    fn(mod.exports, localRequire, mod);
    return mod.exports;
  }

  return load(absPath);
}

/**
 * @param {string} src
 * @returns {TomlManifest}
 */
function parseSimpleToml(src) {
  /** @type {Record<string, any>} */
  const root = {};
  /** @type {Record<string, any>} */
  let section = root;
  for (const rawLine of src.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const arrayHeader = line.match(/^\[\[([a-zA-Z0-9_]+)\]\]$/);
    if (arrayHeader) {
      const key = arrayHeader[1];
      if (!Array.isArray(root[key])) root[key] = [];
      /** @type {Record<string, any>} */
      const item = {};
      root[key].push(item);
      section = item;
      continue;
    }
    const kv = line.match(/^([a-zA-Z0-9_]+)\s*=\s*(.+)$/);
    assert.ok(kv, `Unparseable TOML line: ${line}`);
    const [, key, rawVal] = kv;
    section[key] = JSON.parse(rawVal);
  }
  return /** @type {TomlManifest} */ (root);
}

const HEX_RE = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;

// ── 1. JSON / JSONC manifests ────────────────────────────────────────────────

check("JSON/JSONC manifests parse cleanly", () => {
  JSON.parse(stripJsoncComments(readText("opencode.jsonc")));
  for (const rel of [
    ".opencode/themes/printstream.json",
    ".opencode/themes/printstream-tui.json",
    "configs/cli.printstream.json",
    "package.json",
    "tsconfig.json",
    "plugins/printstream-suite/package.json",
    "plugins/printstream-suite/tsconfig.json",
    "plugins/printstream-suite/gui/tsconfig.json",
    "plugins/printstream-suite/gui/locales/en.json",
  ]) {
    readJson(rel);
  }
});

// ── 2. Desktop theme (.opencode/themes/printstream.json) ─────────────────────

check("Desktop theme schema, parity, and WCAG AA contrast", () => {
  const dt = readJson(".opencode/themes/printstream.json");
  assert.equal(dt.id, "printstream");
  assert.equal(dt.name, "Printstream");
  assert.ok(dt.light && dt.dark, "light and dark variants required");

  const lightOvKeys = Object.keys(dt.light.overrides).sort();
  const darkOvKeys = Object.keys(dt.dark.overrides).sort();
  assert.deepEqual(lightOvKeys, darkOvKeys, "light/dark overrides keys must match");

  const lightV2Keys = Object.keys(dt.light.v2Overrides).sort();
  const darkV2Keys = Object.keys(dt.dark.v2Overrides).sort();
  assert.deepEqual(lightV2Keys, darkV2Keys, "light/dark v2Overrides keys must match");

  for (const mode of ["light", "dark"]) {
    const v = dt[mode];
    assert.ok(v.palette && !v.seeds, `${mode}: must have palette and no seeds`);
    for (const sec of ["palette", "overrides", "v2Overrides"]) {
      for (const [k, val] of Object.entries(v[sec])) {
        assert.match(String(val), HEX_RE, `${mode}.${sec}.${k} invalid hex: ${val}`);
      }
    }
    for (const k of Object.keys(v.overrides)) {
      assert.ok(!k.startsWith("--"), `${mode}.overrides.${k} must not start with --`);
    }
    for (const k of Object.keys(v.v2Overrides)) {
      assert.ok(k.startsWith("v2-"), `${mode}.v2Overrides.${k} must start with v2-`);
    }

    const bg = v.v2Overrides["v2-background-bg-base"];
    const surface = v.v2Overrides["v2-background-bg-layer-01"];
    assertContrast(`${mode} text-base/bg`, v.v2Overrides["v2-text-text-base"], bg);
    assertContrast(`${mode} text-muted/bg`, v.v2Overrides["v2-text-text-muted"], bg);
    assertContrast(`${mode} text-faint/bg`, v.v2Overrides["v2-text-text-faint"], bg);
    assertContrast(`${mode} text-accent/bg`, v.v2Overrides["v2-text-text-accent"], bg);
    assertContrast(`${mode} text-inverse/bg-inverse`, v.v2Overrides["v2-text-text-inverse"], v.v2Overrides["v2-background-bg-inverse"]);
    assertContrast(`${mode} text-on-brand/brand`, v.overrides["text-on-brand-base"], v.overrides["surface-brand-base"]);
    assertContrast(`${mode} state-success`, v.v2Overrides["v2-state-fg-success"], v.v2Overrides["v2-state-bg-success"]);
    assertContrast(`${mode} state-warning`, v.v2Overrides["v2-state-fg-warning"], v.v2Overrides["v2-state-bg-warning"]);
    assertContrast(`${mode} state-danger`, v.v2Overrides["v2-state-fg-danger"], v.v2Overrides["v2-state-bg-danger"]);
    assertContrast(`${mode} state-info`, v.v2Overrides["v2-state-fg-info"], v.v2Overrides["v2-state-bg-info"]);
    assertContrast(`${mode} diff-add`, v.overrides["text-diff-add-base"], v.overrides["surface-diff-add-base"]);
    assertContrast(`${mode} diff-del`, v.overrides["text-diff-delete-base"], v.overrides["surface-diff-delete-base"]);
    for (const synKey of Object.keys(v.overrides).filter((k) => k.startsWith("syntax-"))) {
      assertContrast(`${mode} ${synKey}/surface`, v.overrides[synKey], surface);
    }
  }
});

// ── 3. TUI V2 theme (.opencode/themes/printstream-tui.json) ──────────────────

check("TUI V2 theme schema, monotonicity, refs, and WCAG AA contrast", () => {
  const tui = readJson(".opencode/themes/printstream-tui.json");
  assert.equal(tui.$schema, "https://opencode.ai/theme.json");
  assert.ok(tui.base && tui.light && tui.dark, "base, light, dark required");
  assert.ok(tui.base["@dialog"] && tui.base["@dialog"]["@footer"], "@dialog and @dialog.@footer required");

  const requiredHues = ["gray", "red", "orange", "yellow", "green", "cyan", "blue", "purple"];
  const requiredAliases = ["accent", "interactive", "neutral"];
  const steps = ["100", "200", "300", "400", "500", "600", "700", "800", "900"];

  for (const mode of ["light", "dark"]) {
    const hue = tui[mode].hue;
    assert.ok(hue, `${mode}.hue required`);
    for (const name of requiredHues) {
      assert.ok(hue[name], `${mode}.hue.${name} missing`);
      const lums = steps.map((s) => {
        assert.match(hue[name][s], HEX_RE, `${mode}.hue.${name}.${s} invalid hex`);
        return luminance(hue[name][s]);
      });
      for (let i = 1; i < lums.length; i++) {
        const ok = mode === "light" ? lums[i] >= lums[i - 1] : lums[i] <= lums[i - 1];
        assert.ok(ok, `${mode}.hue.${name} not monotonic between ${steps[i - 1]} and ${steps[i]}`);
      }
    }
    for (const alias of requiredAliases) {
      assert.ok(typeof hue[alias] === "string" && hue[alias].startsWith("$hue."), `${mode}.hue.${alias} must alias $hue.*`);
    }

    const merged = /** @type {Record<string, any>} */ (mergeDeep(tui.base, tui[mode]));

    /**
     * @param {unknown} val
     * @param {Set<string>} [seen]
     * @returns {string}
     */
    function resolveRef(val, seen = new Set()) {
      if (typeof val !== "string" || !val.startsWith("$")) return String(val);
      assert.ok(!seen.has(val), `Cyclic reference in ${mode}: ${val}`);
      seen.add(val);
      const target = getPath(merged, val.slice(1));
      assert.notEqual(target, undefined, `Unresolved reference in ${mode}: ${val}`);
      return resolveRef(target, seen);
    }

    /**
     * @param {Record<string, unknown>} obj
     * @param {string} [prefix]
     */
    function walk(obj, prefix = "") {
      for (const [k, v] of Object.entries(obj)) {
        const p = prefix ? `${prefix}.${k}` : k;
        if (typeof v === "string") {
          if (v.startsWith("$")) {
            resolveRef(v);
          } else if (prefix === "categorical" || k === "$schema") {
            continue;
          } else if (v !== "transparent") {
            assert.match(v, HEX_RE, `${mode}.${p} invalid color: ${v}`);
          }
        } else if (isRecord(v)) {
          walk(v, p);
        }
      }
    }
    walk(merged);

    const bg = resolveRef(merged.background.base);
    const raised = resolveRef(merged.background.raised.base);
    assertContrast(`tui ${mode} text.base/bg`, resolveRef(merged.text.base), bg);
    assertContrast(`tui ${mode} text.muted/bg`, resolveRef(merged.text.muted), bg);
    assertContrast(`tui ${mode} text.faint/bg`, resolveRef(merged.text.faint), bg);
    assertContrast(`tui ${mode} text.action.primary/bg`, resolveRef(merged.text.action.primary.base), bg);
    assertContrast(`tui ${mode} feedback.error`, resolveRef(merged.text.feedback.error.base), resolveRef(merged.background.feedback.error.base));
    assertContrast(`tui ${mode} feedback.warning`, resolveRef(merged.text.feedback.warning.base), resolveRef(merged.background.feedback.warning.base));
    assertContrast(`tui ${mode} feedback.success`, resolveRef(merged.text.feedback.success.base), resolveRef(merged.background.feedback.success.base));
    assertContrast(`tui ${mode} feedback.info`, resolveRef(merged.text.feedback.info.base), resolveRef(merged.background.feedback.info.base));
    assertContrast(`tui ${mode} diff.added`, resolveRef(merged.diff.text.added), resolveRef(merged.diff.background.added));
    assertContrast(`tui ${mode} diff.removed`, resolveRef(merged.diff.text.removed), resolveRef(merged.diff.background.removed));
    for (const [k, val] of Object.entries(merged.syntax)) {
      assertContrast(`tui ${mode} syntax.${k}/raised`, resolveRef(val), raised);
    }
  }
});

// ── 4. Rune GUI bundle allowlist & caps ──────────────────────────────────────

check("Rune GUI kept-file allowlist, sizes, and symlinks", () => {
  const files = walkFiles(GUI_DIR);
  assert.ok(files.length <= 512, `GUI file count ${files.length} exceeds 512`);
  let totalBytes = 0;
  for (const f of files) {
    assert.ok(!f.rel.split(path.sep).some((seg) => seg.startsWith(".")), `Hidden file in gui/: ${f.rel}`);
    assert.ok(!f.lstat.isSymbolicLink(), `Symlink not allowed in gui/: ${f.rel}`);
    const allowed =
      f.rel === "plugin.toml" ||
      /\.(js|jsx|ts|tsx|json|html|css|wgsl)$/.test(f.rel) ||
      (f.rel.startsWith(`icons${path.sep}`) && f.rel.endsWith(".svg"));
    assert.ok(allowed, `Disallowed file in gui/: ${f.rel}`);
    assert.ok(!f.rel.endsWith(".d.ts"), `.d.ts excluded from gui/: ${f.rel}`);
    assert.ok(f.lstat.size <= 2 * 1024 * 1024, `File exceeds 2 MiB: ${f.rel}`);
    totalBytes += f.lstat.size;
  }
  assert.ok(totalBytes <= 16 * 1024 * 1024, `GUI bundle exceeds 16 MiB: ${totalBytes}`);
});

// ── 5. plugin.toml manifest & store/settings sync ────────────────────────────

check("plugin.toml contract 1.23 validation and store/settings sync", () => {
  const toml = parseSimpleToml(readText("plugins/printstream-suite/gui/plugin.toml"));
  const allowedKeys = new Set([
    "id",
    "name",
    "version",
    "contract",
    "description",
    "entry",
    "app",
    "os",
    "channels",
    "capabilities",
    "authors",
    "homepage",
    "license",
    "stores",
    "settings_search",
  ]);
  for (const k of Object.keys(toml)) {
    assert.ok(allowedKeys.has(k), `Disallowed plugin.toml key: ${k}`);
  }
  for (const req of ["id", "name", "version", "contract"]) {
    assert.ok(toml[req], `Missing required plugin.toml key: ${req}`);
  }
  assert.match(toml.id, /^[a-z][a-z0-9-]{0,63}$/);
  assert.match(toml.version, /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/);
  assert.match(toml.contract, /^\d+\.\d+$/);
  assert.match(toml.entry, /^[A-Za-z0-9_./-]+\.(js|jsx|ts|tsx)$/);
  assert.match(toml.app, /^[A-Za-z0-9_./-]+\.(js|jsx|ts|tsx)$/);
  assert.ok(fs.existsSync(path.join(GUI_DIR, toml.entry)), `Missing entry: ${toml.entry}`);
  assert.ok(fs.existsSync(path.join(GUI_DIR, toml.app)), `Missing app: ${toml.app}`);

  const validOs = new Set(["windows", "macos", "linux", "web"]);
  for (const o of toml.os || []) assert.ok(validOs.has(o), `Invalid os: ${o}`);
  const validCaps = new Set([
    "process", "network", "workspace-write", "terminal", "server-write",
    "servers", "secrets", "embeds", "windows", "microphone",
    "clipboard-read", "power", "server-rpc", "shaders",
  ]);
  for (const c of toml.capabilities || []) assert.ok(validCaps.has(c), `Invalid capability: ${c}`);

  const initSrc = readText(path.posix.join("plugins/printstream-suite/gui", toml.entry));
  const appSrc = readText(path.posix.join("plugins/printstream-suite/gui", toml.app));
  const combined = initSrc + "\n" + appSrc;
  const tomlStores = (toml.stores || []).map((s) => s.name);
  const codeStores = new Set(
    [...combined.matchAll(/(?:storeValue|storeMemory|Store\.(?:Value|Memory|SessionValue))(?:<[^>]+>)?\("([a-z][a-z0-9-]*)"/g)].map((m) => m[1])
  );
  assert.deepEqual(
    tomlStores.filter((s) => !codeStores.has(s)),
    [],
    "Unused stores declared in plugin.toml"
  );
  assert.deepEqual(
    [...codeStores].filter((s) => !tomlStores.includes(s)),
    [],
    "Undeclared stores used in code"
  );

  for (const entry of toml.settings_search || []) {
    assert.ok(initSrc.includes(`"${entry.id}"`), `settings_search id not rendered in ${toml.entry}: ${entry.id}`);
  }
});

/**
 * Returns true if `codeOnly` (comments and strings already stripped) contains
 * a TypeScript constructor parameter property (`public`/`private`/`protected`/`readonly`).
 *
 * @param {string} codeOnly
 * @returns {boolean}
 */
function hasConstructorParamProperty(codeOnly) {
  const ctorRe = /(?:^|[^.\w$])constructor\s*\(/g;
  /** @type {RegExpExecArray | null} */
  let match;
  while ((match = ctorRe.exec(codeOnly)) !== null) {
    const openIdx = codeOnly.indexOf("(", match.index);
    if (openIdx === -1) continue;
    let depth = 1;
    let i = openIdx + 1;
    while (i < codeOnly.length && depth > 0) {
      const ch = codeOnly[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      i++;
    }
    if (depth !== 0) continue;
    const paramList = codeOnly.slice(openIdx + 1, i - 1);

    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;
    let angleDepth = 0;
    let start = 0;
    /** @type {string[]} */
    const params = [];
    for (let j = 0; j < paramList.length; j++) {
      const ch = paramList[j];
      const next = paramList[j + 1];
      const prev = paramList[j - 1];
      if (ch === "(") parenDepth++;
      else if (ch === ")" && parenDepth > 0) parenDepth--;
      else if (ch === "[") bracketDepth++;
      else if (ch === "]" && bracketDepth > 0) bracketDepth--;
      else if (ch === "{") braceDepth++;
      else if (ch === "}" && braceDepth > 0) braceDepth--;
      else if (ch === "=" && next === ">") j++;
      else if (ch === "<" && next !== "<" && next !== "=" && prev !== "<") angleDepth++;
      else if (ch === ">" && prev !== "=" && prev !== ">" && next !== ">" && angleDepth > 0) angleDepth--;
      else if (ch === "," && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && angleDepth === 0) {
        params.push(paramList.slice(start, j));
        start = j + 1;
      }
    }
    params.push(paramList.slice(start));

    for (const rawParam of params) {
      const param = rawParam.trim();
      if (/^(?:(?:public|private|protected|override)\s+)*(?:public|private|protected|readonly)\s+[A-Za-z_$]/.test(param)) {
        return true;
      }
    }
  }
  return false;
}

// ── 6. GUI TS/JS CommonJS & erasable TypeScript checks ───────────────────────

check("GUI TS/JS files parse as valid CommonJS and erasable TypeScript", () => {
  /** @type {Array<[string, RegExp]>} */
  const forbiddenCodePatterns = [
    ["Object.hasOwn", /\bObject\.hasOwn\s*\(/],
    [".at()", /\.at\s*\(/],
    ["structuredClone", /\bstructuredClone\s*\(/],
    ["eval()", /\beval\s*\(/],
    ["new Function()", /\bnew\s+Function\s*\(/],
    [
      "ESM import statement",
      /(?:^|[;\n{}])\s*import\s+(?!\s*=)(?:type\s+)?(?:\*|\{|["']|[A-Za-z_$][A-Za-z0-9_$]*(?:\s*,|\s+from\b))/,
    ],
    [
      "dynamic import()",
      /(?:^|[^.\w$])import\s*\(/,
    ],
    [
      "ESM export statement",
      /(?:^|[;\n{}])\s*export\s+(?!\s*=)(?:type\s+)?(?:default\b|declare\b|abstract\b|const\b|let\b|var\b|function\b|class\b|interface\b|type\b|enum\b|namespace\b|async\b|\*|\{)/,
    ],
  ];
  /** @type {Array<[string, RegExp]>} */
  const nonErasableTsPatterns = [
    ["TS enum", /(?:^|[;\n{}])\s*(?:declare\s+)?(?:const\s+)?enum\s+[A-Za-z_$][A-Za-z0-9_$]*\s*\{/],
    ["TS namespace", /(?:^|[;\n{}])\s*(?:declare\s+)?namespace\s+[A-Za-z_$][A-Za-z0-9_$]*/],
    ["TS import =", /(?:^|[;\n{}])\s*import\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=/],
    ["TS export =", /(?:^|[;\n{}])\s*export\s*=/],
  ];
  const nodeBuiltinRequireRe =
    /\brequire\s*\(\s*["'](?:node:|fs|path|os|child_process|crypto|http|https|net|url|vm)["']\s*\)/;

  const guiScripts = walkFiles(GUI_DIR).filter(
    (f) => /\.(?:js|jsx|ts|tsx)$/.test(f.rel) && !f.rel.endsWith(".d.ts")
  );
  assert.ok(guiScripts.length > 0, "No GUI TS/JS files found");

  for (const f of guiScripts) {
    const src = fs.readFileSync(f.full, "utf8");
    const { codeOnly, noCommentsOrTemplates } = stripCommentsAndStrings(src);

    assert.ok(
      !nodeBuiltinRequireRe.test(noCommentsOrTemplates),
      `${f.rel}: disallowed ES2021+/unsafe construct (Node builtin require)`
    );
    for (const [label, re] of forbiddenCodePatterns) {
      assert.ok(!re.test(codeOnly), `${f.rel}: disallowed ES2021+/unsafe construct (${label})`);
    }
    if (f.rel.endsWith(".ts") || f.rel.endsWith(".tsx")) {
      for (const [label, re] of nonErasableTsPatterns) {
        assert.ok(!re.test(codeOnly), `${f.rel}: disallowed non-erasable TypeScript construct (${label})`);
      }
      assert.ok(
        !hasConstructorParamProperty(codeOnly),
        `${f.rel}: disallowed non-erasable TypeScript construct (TS constructor parameter property)`
      );
    }

    const jsSrc = stripTypeScript(src, f.full);
    new vm.Script(`(function(exports, require, module) {\n${jsSrc}\n})`, { filename: f.full });
  }
});

// ── 7. Pure GUI module unit tests ────────────────────────────────────────────

check("theme-data.ts hex validity, parity, and WCAG AA contrast", () => {
  const td = loadCjsIsolated(path.join(GUI_DIR, "theme-data.ts"));
  assert.deepEqual(
    Object.keys(td.PRINTSTREAM_THEME.light.overrides).sort(),
    Object.keys(td.PRINTSTREAM_THEME.dark.overrides).sort()
  );
  assert.deepEqual(
    Object.keys(td.PRINTSTREAM_THEME.light.v2Overrides).sort(),
    Object.keys(td.PRINTSTREAM_THEME.dark.v2Overrides).sort()
  );
  for (const mode of ["light", "dark"]) {
    const v = td.PRINTSTREAM_THEME[mode];
    for (const sec of ["palette", "overrides", "v2Overrides"]) {
      for (const [k, val] of Object.entries(v[sec])) {
        assert.match(String(val), HEX_RE, `theme-data ${mode}.${sec}.${k} invalid hex: ${val}`);
      }
    }
    const bg = v.v2Overrides["background-bg-base"];
    const s1 = v.v2Overrides["background-bg-layer-01"];
    assertContrast(`theme-data ${mode} text-base/bg`, v.v2Overrides["text-text-base"], bg);
    assertContrast(`theme-data ${mode} text-muted/bg`, v.v2Overrides["text-text-muted"], bg);
    assertContrast(`theme-data ${mode} text-faint/bg`, v.v2Overrides["text-text-faint"], bg);
    assertContrast(`theme-data ${mode} text-accent/bg`, v.v2Overrides["text-text-accent"], bg);
    assertContrast(`theme-data ${mode} text-weaker/bg`, v.overrides["text-weaker"], bg);
    assertContrast(`theme-data ${mode} state-success`, v.v2Overrides["state-fg-success"], v.v2Overrides["state-bg-success"]);
    assertContrast(`theme-data ${mode} state-warning`, v.v2Overrides["state-fg-warning"], v.v2Overrides["state-bg-warning"]);
    assertContrast(`theme-data ${mode} state-danger`, v.v2Overrides["state-fg-danger"], v.v2Overrides["state-bg-danger"]);
    assertContrast(`theme-data ${mode} state-info`, v.v2Overrides["state-fg-info"], v.v2Overrides["state-bg-info"]);
    for (const k of ["syntax-comment", "syntax-string", "syntax-keyword", "syntax-property", "syntax-regexp", "syntax-type"]) {
      assertContrast(`theme-data ${mode} ${k}/s1`, v.overrides[k], s1);
    }
  }
});

check("canvas-art.ts caps, edge cases, and RGBA buffer sizing", () => {
  const ca = loadCjsIsolated(path.join(GUI_DIR, "canvas-art.ts"));
  for (const dark of [false, true]) {
    const ops = ca.buildProofPlateShapes(360, 240, dark, -2, 5);
    assert.ok(ops.length > 0 && ops.length <= 2048, `Shape count out of range: ${ops.length}`);
    let complexity = 0;
    for (const op of ops) {
      if (op.kind === "path") {
        assert.ok(op.d.length <= 32768, "Path exceeds 32 KiB");
        complexity += Math.max(8, Math.ceil(op.d.length / 8));
      } else if (op.kind === "arc") {
        complexity += 32;
      } else {
        complexity += 1;
      }
      if (op.gradient && Array.isArray(op.gradient.stops)) {
        assert.ok(op.gradient.stops.length <= 32, "Gradient stops exceed 32");
      }
    }
    assert.ok(complexity <= 16384, `Complexity ${complexity} exceeds 16384`);
  }
  assert.equal(ca.renderInterferenceRgba(0, 0, NaN, false).length, 0);
  assert.equal(ca.renderInterferenceRgba(240, 144, 0.25, true).length, 240 * 144 * 4);
  assert.ok(ca.buildCornerMarkShapes("tl", "#5FE3F0").length > 0);
  assert.ok(ca.buildMiniBarcodeShapes(90, 16, "#0B0B0D").length > 0);
});

check("audio-synth.ts RIFF/WAVE headers, lengths, and peak cap", () => {
  const as = loadCjsIsolated(path.join(GUI_DIR, "audio-synth.ts"));
  assert.equal(as.CUE_NAMES.length, 5);
  for (const cue of as.CUE_NAMES) {
    const bytes = as.synthesizeCue(cue);
    assert.ok(bytes.length > 44, `${cue} too short`);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "RIFF");
    assert.equal(String.fromCharCode(...bytes.slice(8, 12)), "WAVE");
    assert.equal(dv.getUint16(20, true), 1, `${cue} PCM format`);
    assert.equal(dv.getUint16(22, true), 1, `${cue} mono`);
    assert.equal(dv.getUint32(24, true), 22050, `${cue} sample rate`);
    assert.equal(dv.getUint16(34, true), 16, `${cue} 16-bit`);
    assert.equal(dv.getUint32(40, true), bytes.length - 44, `${cue} data chunk size mismatch`);
    let peak = 0;
    for (let i = 44; i < bytes.length; i += 2) {
      peak = Math.max(peak, Math.abs(dv.getInt16(i, true)) / 32767);
    }
    assert.ok(peak <= 0.25 + 1e-4, `${cue} peak ${peak.toFixed(4)} exceeds 0.25`);
  }
  assert.equal(as.synthesizeCue("UNKNOWN_CUE").length, 0);
});

check("embed-lab.ts HTML/CSS/script build and action consistency", () => {
  const el = loadCjsIsolated(path.join(GUI_DIR, "embed-lab.ts"));
  const htmlLight = el.BUILD_EMBED_HTML(false);
  const htmlDark = el.BUILD_EMBED_HTML(true);
  assert.ok(htmlLight.includes('data-theme="light"'));
  assert.ok(htmlDark.includes('data-theme="dark"'));
  const scriptMatch = htmlLight.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Embedded script missing");
  new vm.Script(scriptMatch[1], { filename: "embed-script.js" });
  const allowedActions = new Set(Object.values(el.EMBED_ACTIONS));
  for (const m of htmlLight.matchAll(/data-action="([^"]+)"/g)) {
    assert.ok(allowedActions.has(m[1]), `Unknown data-action in embed HTML: ${m[1]}`);
  }
});

check("limits-data.ts schema, summary counts, and immutable sort", () => {
  const ld = loadCjsIsolated(path.join(GUI_DIR, "limits-data.ts"));
  const colKeys = ld.LIMITS_COLUMNS.map(/** @param {{ key: string }} c */ (c) => c.key);
  for (const row of ld.LIMITS_ROWS) {
    assert.ok(row.id, "row.id missing");
    for (const k of colKeys) assert.ok(k in row, `row ${row.id} missing column ${k}`);
  }
  assert.equal(ld.LIMITS_SUMMARY.total, ld.LIMITS_ROWS.length);
  assert.equal(
    ld.LIMITS_SUMMARY.live + ld.LIMITS_SUMMARY.tui + ld.LIMITS_SUMMARY.wasm32 + ld.LIMITS_SUMMARY.walls,
    ld.LIMITS_ROWS.length
  );
  const origFirst = ld.LIMITS_ROWS[0].id;
  const asc = ld.sortLimitRows(ld.LIMITS_ROWS, "axis", "asc");
  const desc = ld.sortLimitRows(ld.LIMITS_ROWS, "axis", "desc");
  assert.equal(ld.LIMITS_ROWS[0].id, origFirst, "sortLimitRows must not mutate input");
  assert.notEqual(asc[0].id, desc[0].id, "asc and desc should differ");
});

// ── 8. Mock Rune host smoke tests (app.ts + init.ts) ─────────────────────────

/** @returns {MockSignal} */
function createSignal() {
  /** @type {Set<(...args: any[]) => void>} */
  const listeners = new Set();
  let version = 0;
  return {
    Connect(fn) {
      listeners.add(fn);
      let active = true;
      return {
        Disconnect() {
          if (!active) return;
          active = false;
          listeners.delete(fn);
        },
      };
    },
    Fire(...args) {
      version++;
      for (const fn of [...listeners]) fn(...args);
    },
    Version: () => version,
    size: () => listeners.size,
  };
}

/**
 * @param {any} initial
 * @returns {MockStoreCell}
 */
function createStoreCell(initial) {
  let value = initial;
  const changed = createSignal();
  return {
    Get: () => value,
    Set(next) {
      value = next;
      changed.Fire(next);
    },
    Version: () => changed.Version(),
    Changed: changed,
  };
}

/**
 * @param {TrackedHandle[]} list
 * @returns {(entry: Record<string, unknown>) => TrackedHandle}
 */
function createTracker(list) {
  return (entry) => {
    /** @type {TrackedHandle} */
    const handle = {
      entry,
      Withdraw() {
        handle.withdrawn = true;
      },
      withdrawn: false,
    };
    list.push(handle);
    return handle;
  };
}

check("Mock Rune host smoke test: gui/app.ts", () => {
  /** @type {TrackedHandle[]} */
  const handles = [];
  const track = createTracker(handles);
  /** @type {Map<string, MockStoreCell>} */
  const storeMap = new Map();
  const disposing = createSignal();
  /** @type {any[]} */
  const menubar = [];
  /** @type {any[]} */
  const mcpTools = [];
  /** @type {Map<string, unknown>} */
  const contracts = new Map();
  let scheme = "light";

  /** @type {Record<string, unknown>} */
  const services = {
    Theme: {
      IsDark: () => scheme === "dark",
      Scheme: () => scheme,
      /** @param {string} next */
      SetScheme(next) {
        scheme = next;
      },
      Current: () => ({ id: "printstream", name: "Printstream" }),
    },
    Store: {
      /** @param {string} name @param {unknown} fallback */
      Value(name, fallback) {
        if (!storeMap.has(name)) storeMap.set(name, createStoreCell(fallback));
        return storeMap.get(name);
      },
    },
    Contracts: {
      /** @param {string} id @param {unknown} value */
      Provide(id, value) {
        contracts.set(id, value);
        return track({ kind: "contract", id });
      },
    },
    Sessions: { List: () => [{ id: "s1" }] },
    I18n: { Has: () => false, T: (/** @type {string} */ k) => k },
  };

  const ctx = {
    id: "printstream-ui",
    Disposing: disposing,
    /** @param {string} name */
    GetService: (name) => services[name] || null,
    /** @param {any} spec */
    AddMenubarItem(spec) {
      menubar.push(spec);
      return track({ kind: "menubar", id: spec.id });
    },
    /** @param {any} spec */
    AddMcpTool(spec) {
      mcpTools.push(spec);
      return track({ kind: "mcp", name: spec.name });
    },
  };

  const appDef = loadCjsIsolated(
    path.join(GUI_DIR, "app.ts"),
    { "@opencode/plugin": { defineApp: (/** @type {any} */ fn) => fn } },
    { console: { log() {}, info() {}, warn() {}, error() {} } }
  );
  appDef(ctx);

  assert.ok(contracts.has("printstream-ui.meta"));
  assert.equal(menubar.length, 4);
  assert.equal(mcpTools.length, 1);
  assert.equal(mcpTools[0].name, "inspect");

  const snap = mcpTools[0].call();
  assert.equal(snap.plugin, "printstream-ui");
  assert.equal(snap.polarity, "WHITE_1");
  assert.equal(snap.sessionCount, 1);

  menubar.find((m) => m.id === "toggle-polarity").run();
  assert.equal(scheme, "dark");
  assert.equal(mcpTools[0].call().polarity, "BLACK_0");

  disposing.Fire("reload");
  assert.ok(handles.length > 0 && handles.every((h) => h.withdrawn), "All app.ts contributions must withdraw on dispose");
});

check("Mock Rune host smoke test: gui/init.ts", () => {
  /** @type {TrackedHandle[]} */
  const handles = [];
  const track = createTracker(handles);
  /** @type {Map<string, MockStoreCell>} */
  const storeMap = new Map();
  const disposing = createSignal();
  const themeChanged = createSignal();
  const embedMessage = createSignal();
  /** @type {Map<string, any>} */
  const slots = new Map();
  /** @type {Map<string, any>} */
  const panels = new Map();
  /** @type {Map<string, any>} */
  const windows = new Map();
  /** @type {any[]} */
  const codeBlocks = [];
  /** @type {any[]} */
  const mentionProviders = [];
  /** @type {any[]} */
  const dialogs = [];
  /** @type {any[]} */
  const popovers = [];
  /** @type {any[]} */
  const settingsPages = [];
  /** @type {any[]} */
  const menuItems = [];
  /** @type {any[]} */
  const commands = [];
  /** @type {any[]} */
  const mcpTools = [];
  /** @type {{ shaders: string[]; uniforms: string[]; images: string[] }} */
  const released = { shaders: [], uniforms: [], images: [] };
  let scheme = "light";
  let nextId = 1;

  const uiMock = new Proxy(
    {},
    {
      get(_target, prop) {
        return (/** @type {unknown[]} */ ...args) => ({ type: String(prop), args });
      },
    }
  );

  /** @type {Record<string, unknown>} */
  const services = {
    App: {
      ReducedMotion: () => true,
      Route: () => ({ kind: "session", directory: "/workspace" }),
    },
    Store: {
      /** @param {string} name @param {unknown} fallback */
      Value(name, fallback) {
        if (!storeMap.has(name)) storeMap.set(name, createStoreCell(fallback));
        return storeMap.get(name);
      },
      /** @param {string} name @param {unknown} fallback */
      Memory(name, fallback) {
        const key = `mem:${name}`;
        if (!storeMap.has(key)) storeMap.set(key, createStoreCell(fallback));
        return storeMap.get(key);
      },
    },
    Layout: {
      PanelState: () => "visible",
      OpenPanel() {},
      ClosePanel() {},
      TogglePanel() {},
    },
    Theme: {
      IsDark: () => scheme === "dark",
      Scheme: () => scheme,
      /** @param {string} next */
      SetScheme(next) {
        scheme = next;
        themeChanged.Fire();
      },
      Current: () => ({ id: "printstream", scheme }),
      Resolve: () => "#F4F4F1FF",
      Changed: themeChanged,
    },
    Dialog: { Open() {}, Close() {} },
    Popover: { Toggle() {}, Close() {} },
    Toast: { Show() {}, Info() {}, Success() {}, Error() {} },
    Sessions: {
      Routed: () => ({ id: "s1", version: 1, title: "Test", cost: 0.12, busy: false, modelId: "m1", providerId: "p1", directory: "/workspace" }),
      Changed: createSignal(),
      RoutedChanged: createSignal(),
    },
    Server: {
      IsLive: () => false,
      RpcAsync: () => Promise.resolve({ ok: true, status: 200, json: { preset: "PEARL_SUBTLE" } }),
    },
    System: { CopyText() {} },
    Shaders: {
      /** @param {string} rel */
      Load: (rel) => `shader:${rel}`,
      Status: () => "ready",
      Uniforms: () => `u:${nextId++}`,
      SetUniforms: () => true,
      /** @param {string} target */
      SetWindowShader: (target) => track({ kind: "windowShader", target }),
      /** @param {string} target */
      SetWindowFilter: (target) => track({ kind: "windowFilter", target }),
      /** @param {string} id */
      Release: (id) => {
        released.shaders.push(id);
        return true;
      },
      /** @param {string} id */
      ReleaseUniforms: (id) => {
        released.uniforms.push(id);
        return true;
      },
    },
    Images: {
      CreateSurface: () => `img:${nextId++}`,
      UpdateRgba: () => true,
      /** @param {string} id */
      Release: (id) => {
        released.images.push(id);
        return true;
      },
    },
    Audio: { PlayBytesAsync: () => Promise.resolve(true) },
    Embeds: {
      Available: () => false,
      Changed: createSignal(),
      Message: embedMessage,
    },
    Windows: {
      Open() {},
      Close() {},
      IsOpen: () => false,
      Changed: createSignal(),
    },
    Composer: { Directory: () => "/workspace", InsertText() {}, Focus() {} },
    I18n: { Has: () => false, T: (/** @type {string} */ k) => k },
  };

  const ctx = {
    id: "printstream-ui",
    Disposing: disposing,
    CreateSignal: createSignal,
    /** @param {string} name */
    GetService: (name) => services[name] || null,
    /** @param {any} spec */
    AddTheme: (spec) => track({ kind: "theme", id: spec.id }),
    /** @param {any} spec */
    AddSlot: (spec) => {
      slots.set(spec.at, spec);
      return track({ kind: "slot", at: spec.at });
    },
    /** @param {any} spec */
    AddTitlebarItem: (spec) => track({ kind: "titlebar", id: spec.id }),
    /** @param {any} spec */
    AddPanel: (spec) => {
      panels.set(spec.id, spec);
      return track({ kind: "panel", id: spec.id });
    },
    /** @param {any} spec */
    AddWindow: (spec) => {
      windows.set(spec.id, spec);
      return track({ kind: "window", id: spec.id });
    },
    /** @param {any} spec */
    AddCodeBlock: (spec) => {
      codeBlocks.push(spec);
      return track({ kind: "codeBlock", id: spec.id });
    },
    /** @param {any} spec */
    AddCodeBlockAction: (spec) => track({ kind: "codeBlockAction", id: spec.id }),
    /** @param {any} spec */
    AddMentionProvider: (spec) => {
      mentionProviders.push(spec);
      return track({ kind: "mention", id: spec.id });
    },
    /** @param {any} spec */
    AddDialog: (spec) => {
      dialogs.push(spec);
      return track({ kind: "dialog", id: spec.id });
    },
    /** @param {any} spec */
    AddPopover: (spec) => {
      popovers.push(spec);
      return track({ kind: "popover", id: spec.id });
    },
    /** @param {any} spec */
    AddSettingsPage: (spec) => {
      settingsPages.push(spec);
      return track({ kind: "settings", id: spec.id });
    },
    /** @param {any} spec */
    AddMenuItem: (spec) => {
      menuItems.push(spec);
      return track({ kind: "menuItem", id: spec.id });
    },
    /** @param {any} spec */
    AddCommand: (spec) => {
      commands.push(spec);
      return track({ kind: "command", id: spec.id });
    },
    /** @param {any} spec */
    AddMcpTool: (spec) => {
      mcpTools.push(spec);
      return track({ kind: "mcp", name: spec.name });
    },
  };

  const view = {
    get dark() {
      return scheme === "dark";
    },
    /**
     * @param {unknown} _key
     * @param {unknown} _ver
     * @param {() => unknown} fn
     */
    Memo: (_key, _ver, fn) => fn(),
    /** @param {unknown} fn */
    Handler: (fn) => fn,
  };

  const initDef = loadCjsIsolated(
    path.join(GUI_DIR, "init.ts"),
    {
      "@opencode/plugin": { defineWindow: (/** @type {any} */ fn) => fn },
      "@opencode/ui": uiMock,
    },
    {
      console: { log() {}, info() {}, warn() {}, error() {} },
      task: { spawn() {}, wait: () => Promise.resolve(), delay() {} },
    }
  );
  initDef(ctx);

  assert.equal(slots.size, 7);
  assert.equal(panels.size, 1);
  assert.equal(windows.size, 1);
  assert.equal(codeBlocks.length, 1);
  assert.equal(mentionProviders.length, 1);
  assert.equal(dialogs.length, 1);
  assert.equal(popovers.length, 1);
  assert.equal(settingsPages.length, 1);
  assert.equal(menuItems.length, 3);
  assert.equal(commands.length, 6);
  assert.equal(mcpTools.length, 1);

  const control = mcpTools[0].call;
  assert.equal(control({ action: "get-state" }).ok, true);
  assert.equal(control({ action: "set-preset", preset: "PRISM_EDGE" }).preset, "PRISM_EDGE");
  assert.equal(control({ action: "set-polarity", polarity: "dark" }).polarity, "BLACK_0");
  assert.equal(control({ action: "set-target", target: "sidebar" }).target, "sidebar");
  assert.equal(control({ action: "set-filter", filter: "mono-print" }).filter, "mono-print");
  assert.equal(control({ action: "open-lab", tab: "vector" }).labTab, "vector");
  assert.equal(control({ action: "open-lab", tab: "bogus" }).ok, false);
  assert.equal(control({ action: "toggle-overlay", enabled: true }).overlayMarks, true);
  assert.equal(control({ action: "play-cue", cue: "PEARLESCENT_6" }).ok, true);
  assert.equal(control({ action: "not-real" }).ok, false);

  // Exercise slot renders, all 5 Lab tabs, HUD, spec card, dialog, popover, settings, mentions.
  for (const slot of slots.values()) slot.render(view, { width: 1024, height: 768 });
  const labRender = panels.get("lab").render;
  for (const tab of ["gpu", "vector", "tokens", "embed", "limits"]) {
    control({ action: "open-lab", tab });
    assert.ok(labRender(view, { active: true, width: 440 }));
  }
  assert.ok(windows.get("hud").render(view, { width: 340, height: 184 }));
  assert.ok(codeBlocks[0].render(view, { code: "SYSTEM: PRNTSTRM // 01\nFINISH: PEARL_SUBTLE", language: "printstream" }));
  assert.ok(dialogs[0].render(view, {}));
  assert.ok(popovers[0].render(view, {}));
  assert.ok(settingsPages[0].render(view, {}));
  assert.ok(mentionProviders[0].query("pearl").length > 0);

  // Tear down and assert every contribution + GPU/surface handle released.
  disposing.Fire("reload");
  assert.ok(handles.length > 0 && handles.every((h) => h.withdrawn), "All init.ts contributions must withdraw on dispose");
  assert.equal(released.shaders.length, 2, "Both WGSL shaders must be released");
  assert.equal(released.uniforms.length, 2, "Both uniform blocks must be released");
  assert.equal(released.images.length, 1, "RGBA surface must be released");
  assert.equal(disposing.size(), 0, "Disposing signal must disconnect");
});

// ── 9. SVG icon audit ────────────────────────────────────────────────────────

check("SVG icons sanitized, sized, and all code refs resolve", () => {
  const iconDir = path.join(GUI_DIR, "icons");
  const iconFiles = new Set();
  for (const f of fs.readdirSync(iconDir).filter((name) => name.endsWith(".svg"))) {
    const svg = fs.readFileSync(path.join(iconDir, f), "utf8");
    assert.ok(/\bviewBox=/.test(svg), `${f}: missing viewBox`);
    assert.ok(/\bwidth=/.test(svg) && /\bheight=/.test(svg), `${f}: missing width/height`);
    assert.ok(svg.includes("currentColor"), `${f}: must use currentColor`);
    assert.ok(!/<script\b/i.test(svg), `${f}: <script> not allowed`);
    assert.ok(!/javascript:/i.test(svg), `${f}: javascript: URL not allowed`);
    assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(svg), `${f}: external URL not allowed`);
    assert.ok(!/\bon[a-z]+\s*=/i.test(svg), `${f}: inline event handler not allowed`);
    assert.ok(!/<(?:foreignObject|iframe|embed|object|style)\b/i.test(svg), `${f}: disallowed SVG element`);
    assert.ok(!/\bdata:/i.test(svg), `${f}: data: URI not allowed`);
    iconFiles.add(f.replace(/\.svg$/, ""));
  }
  const combined =
    readText("plugins/printstream-suite/gui/init.ts") +
    "\n" +
    readText("plugins/printstream-suite/gui/audio-synth.ts");
  for (const m of combined.matchAll(/printstream-ui:([a-z0-9-]+)/g)) {
    if (m[1] === "printstream-pearl") continue; // theme id, not icon
    assert.ok(iconFiles.has(m[1]), `Missing SVG icon for printstream-ui:${m[1]}`);
  }
});

// ── 10. WGSL shader audit ────────────────────────────────────────────────────

check("WGSL shaders size, entrypoint, prelude safety, and pow guards", () => {
  const shaderDir = path.join(GUI_DIR, "shaders");
  for (const f of fs.readdirSync(shaderDir).filter((name) => name.endsWith(".wgsl"))) {
    const full = path.join(shaderDir, f);
    const stat = fs.statSync(full);
    assert.ok(stat.size <= 64 * 1024, `${f} exceeds 64 KiB`);
    const src = fs.readFileSync(full, "utf8");
    const code = src.replace(/\/\/[^\n]*/g, "");
    assert.ok(/@fragment/.test(code) && /fn\s+fs_main\b/.test(code), `${f}: missing @fragment fn fs_main`);
    assert.ok(!/\bstruct\s+RuneShaderIn\b/.test(code), `${f}: must not redeclare RuneShaderIn`);
    assert.ok(!/\bvar<uniform>\s+u_rune\b/.test(code), `${f}: must not redeclare u_rune`);
    assert.ok(!/pow\(\s*0\.5\s*\+\s*0\.5\s*\*\s*sin\(/.test(code), `${f}: unguarded pow(0.5 + 0.5 * sin(...))`);
  }
});

// ── 11. Locale audit ─────────────────────────────────────────────────────────

check("All tr() / label() keys exist in gui/locales/en.json", () => {
  const en = readJson("plugins/printstream-suite/gui/locales/en.json");
  const initSrc = readText("plugins/printstream-suite/gui/init.ts");
  const appSrc = readText("plugins/printstream-suite/gui/app.ts");
  for (const m of initSrc.matchAll(/\btr\("([^"]+)"/g)) {
    assert.ok(m[1] in en, `Missing locale key in en.json: ${m[1]}`);
  }
  for (const m of appSrc.matchAll(/\blabel\("([^"]+)"/g)) {
    assert.ok(m[1] in en, `Missing locale key in en.json: ${m[1]}`);
  }
});

// ── 12. Server / TUI / GUI TypeScript parse + cross-surface parity ───────────

check("TypeScript/TSX syntax (bun) and cross-surface preset/slot parity", () => {
  const rpcSrc = readText("plugins/printstream-suite/src/rpc.ts");
  const idxSrc = readText("plugins/printstream-suite/src/index.ts");
  const initSrc = readText("plugins/printstream-suite/gui/init.ts");

  const rpcPresetsMatch = rpcSrc.match(/export const PRINTSTREAM_PRESETS = \[([\s\S]*?)\] as const/);
  assert.ok(rpcPresetsMatch, "PRINTSTREAM_PRESETS not found in src/rpc.ts");
  const rpcPresets = [...rpcPresetsMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

  const guiPresetsMatch = initSrc.match(/const PRESET_ORDER(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\](?:\s*as\s+const)?;/);
  assert.ok(guiPresetsMatch, "PRESET_ORDER not found in gui/init.ts");
  const guiPresets = [...guiPresetsMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rpcPresets, guiPresets, "Server PRINTSTREAM_PRESETS and GUI PRESET_ORDER must match");

  const auditGuiSlotsMatch = idxSrc.match(/guiSlots:\s*(\d+)/);
  assert.ok(auditGuiSlotsMatch, "AUDIT.guiSlots not found in src/index.ts");
  const guiSlotCount = [...initSrc.matchAll(/ctx\.AddSlot\(/g)].length;
  assert.equal(Number(auditGuiSlotsMatch[1]), guiSlotCount, "AUDIT.guiSlots must match ctx.AddSlot count");

  if (hasBun()) {
    const guiTsFiles = walkFiles(GUI_DIR)
      .filter((f) => /\.(?:ts|tsx)$/.test(f.rel) && !f.rel.endsWith(".d.ts"))
      .map((f) => `gui/${f.rel.split(path.sep).join("/")}`);
    const targets = ["src/rpc.ts", "src/index.ts", "src/tui.tsx", ...guiTsFiles];
    execFileSync(
      "bun",
      [
        "-e",
        `const fs=require("fs");const files=JSON.parse(process.argv[1]);for(const f of files){const p="plugins/printstream-suite/"+f;new Bun.Transpiler({loader:f.endsWith(".tsx")?"tsx":"ts"}).transformSync(fs.readFileSync(p,"utf8"));}`,
        JSON.stringify(targets),
      ],
      { cwd: ROOT, stdio: "inherit" }
    );
  }
});

// ── 13. Public-repo hygiene, path & secret leak scan ─────────────────────────

check("Public-repo hygiene, path & secret leak scan", () => {
  const forbiddenSegments = new Set([
    ".vscode",
    ".idea",
    ".claude",
    ".gemini",
    ".cursor",
    ".windsurf",
  ]);
  const forbiddenNames = new Set([
    ".DS_Store",
    "Thumbs.db",
    "desktop.ini",
    ".env",
    ".npmrc",
    ".netrc",
    "AGENTS.local.md",
    "CLAUDE.local.md",
  ]);
  const forbiddenExtRe = /\.(?:pem|key|p12|pfx|crt|secret|swp|swo)$/i;
  /** @type {Array<[string, RegExp]>} */
  const leakPatterns = [
    ["Local macOS user path", new RegExp("/" + "Users/", "i")],
    ["Local Linux user path", new RegExp("/" + "home/", "i")],
    ["Local Windows user path", new RegExp("[A-Za-z]:[/\\\\]" + "Users[/\\\\]", "i")],
    ["UNC network share path", new RegExp("\\\\\\\\[A-Za-z0-9._-]+\\\\[A-Za-z0-9._-]+")],
    [
      "Local system/temp/Homebrew path",
      new RegExp(
        "/" +
          "(?:Volumes|private/var|var/folders|opt/homebrew|usr/local/Cellar|Library/Application Support)/"
      ),
    ],
    ["Local macOS Library home path", new RegExp("~/" + "Library/")],
    ["Local file URI", new RegExp("file:" + "//", "i")],
    ["PEM private key header", new RegExp("-----BEGIN [A-Z0-9 ]*PRIVATE " + "KEY-----")],
    [
      "GitHub token",
      new RegExp("\\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_" + "pat_[A-Za-z0-9_]{20,})\\b"),
    ],
    ["AWS access key ID", new RegExp("\\b(?:AK" + "IA|AS" + "IA)[0-9A-Z]{16}\\b")],
    ["Google API key", new RegExp("\\bAI" + "za[0-9A-Za-z_-]{35}\\b")],
    [
      "Secret API key",
      new RegExp(
        "\\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|(?:sk|rk)_" + "live_[A-Za-z0-9]{16,})\\b"
      ),
    ],
    ["Slack token", new RegExp("\\bxox" + "[baprs]-[A-Za-z0-9-]{10,}\\b")],
    [
      "Private/loopback IPv4 literal",
      new RegExp(
        "\\b(?:127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|192\\.168\\.\\d{1,3}\\.\\d{1,3}|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3})\\b"
      ),
    ],
    ["Loopback hostname literal", new RegExp("\\blocal" + "host\\b", "i")],
  ];
  const emailRe = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
  const allowedEmailDomains = new Set([
    "users.noreply.github.com",
    "example.com",
    "example.org",
    "example.net",
  ]);

  const all = walkFiles(ROOT, ROOT, [], new Set([".git", "node_modules"]));
  for (const f of all) {
    assert.ok(!f.lstat.isSymbolicLink(), `Symlink not allowed in repo: ${f.rel}`);
    const parts = f.rel.split(path.sep);
    const base = path.basename(f.rel);
    for (const seg of parts.slice(0, -1)) {
      assert.ok(!forbiddenSegments.has(seg), `Forbidden directory segment (${seg}): ${f.rel}`);
    }
    assert.ok(!forbiddenNames.has(base), `Forbidden filename: ${f.rel}`);
    assert.ok(!base.startsWith("._"), `AppleDouble file not allowed: ${f.rel}`);
    assert.ok(!base.startsWith(".env."), `Env file not allowed: ${f.rel}`);
    assert.ok(!forbiddenExtRe.test(base), `Forbidden file extension: ${f.rel}`);

    const buf = fs.readFileSync(f.full);
    assert.ok(!buf.includes(0), `Unexpected binary/NUL bytes in ${f.rel}`);
    const text = buf.toString("utf8");
    for (const [label, re] of leakPatterns) {
      assert.ok(!re.test(text), `${label} found in ${f.rel}`);
    }
    for (const match of text.matchAll(emailRe)) {
      const domain = match[1].toLowerCase();
      assert.ok(allowedEmailDomains.has(domain), `Personal/non-noreply email domain (${domain}) in ${f.rel}`);
    }
  }
});

// ── 14. Installer script syntax and isolated smoke test ──────────────────────

check("Installer script syntax and isolated smoke test", () => {
  if (process.platform === "win32") return;
  const installerPath = path.join(ROOT, "scripts", "install.sh");
  execFileSync("sh", ["-n", installerPath]);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "printstream-install-"));
  try {
    execFileSync("sh", [installerPath, "--help"], {
      env: { PATH: process.env.PATH || "/usr/bin:/bin" },
      stdio: "pipe",
    });

    execFileSync("sh", [installerPath, "--dry-run", "--config-dir", tmpDir], { stdio: "pipe" });
    assert.deepEqual(fs.readdirSync(tmpDir), [], "--dry-run must not write any files");

    execFileSync("sh", [installerPath, "--config-dir", tmpDir], { stdio: "pipe" });
    assert.deepEqual(
      fs.readFileSync(path.join(tmpDir, "themes", "printstream.json")),
      fs.readFileSync(path.join(ROOT, ".opencode", "themes", "printstream.json")),
      "Installed desktop theme must match source"
    );
    assert.deepEqual(
      fs.readFileSync(path.join(tmpDir, "themes", "printstream-tui.json")),
      fs.readFileSync(path.join(ROOT, ".opencode", "themes", "printstream-tui.json")),
      "Installed TUI theme must match source"
    );
    assert.deepEqual(
      fs.readFileSync(path.join(tmpDir, "plugins", "printstream-ui", "plugin.toml")),
      fs.readFileSync(path.join(GUI_DIR, "plugin.toml")),
      "Installed plugin.toml must match source"
    );

    execFileSync("sh", [installerPath, "--with-cli-config", "--config-dir", tmpDir], {
      stdio: "pipe",
    });
    assert.deepEqual(
      fs.readFileSync(path.join(tmpDir, "cli.json")),
      fs.readFileSync(path.join(ROOT, "configs", "cli.printstream.json")),
      "Installed cli.json must match source"
    );

    assert.throws(() => {
      execFileSync("sh", [installerPath, "--with-cli-config", "--config-dir", tmpDir], {
        stdio: "pipe",
      });
    }, "Re-running --with-cli-config without --force must fail");

    execFileSync("sh", [installerPath, "--with-cli-config", "--force", "--config-dir", tmpDir], {
      stdio: "pipe",
    });

    for (const badDir of ["", "/"]) {
      assert.throws(() => {
        execFileSync("sh", [installerPath, "--config-dir", badDir], { stdio: "pipe" });
      }, `Installer must reject invalid --config-dir "${badDir}"`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

console.log(`\n${checks.length - failed}/${checks.length} checks passed.`);
if (failed > 0) process.exit(1);
