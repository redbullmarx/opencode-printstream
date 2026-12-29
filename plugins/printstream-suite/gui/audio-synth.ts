// Printstream // PEARL_6 — pure-JS WAV PCM16 cue synthesizer (contract 1.23).
//
// Synthesizes five dry, mechanical interface cues at 22,050 Hz mono PCM16, each wrapped
// in a 44-byte RIFF/WAVE header so Audio.PlayBytesAsync (or any WAV player) can play them
// straight from memory. Every cue is normalized to a hard peak of 0.25 (-12 dBFS): refined,
// papery, never harsh. No asset files, no copyrighted material.
//
// Pure module: no host modules and no Node builtins (safe to require from Node for checks).

"use strict";

type CueName = "KEY_PRINT_01" | "LATCH_OK" | "PEARLESCENT_6" | "CALL_ATTN" | "DROP_ERR";

interface AudioCueMeta {
    name: CueName;
    label: CueName;
    durationMs: number;
    icon: IconName;
    description: string;
}

interface ToneOpts {
    freq: number;
    amp: number;
    decay: number;
    attack?: number;
    freqEnd?: number;
    pitchTau?: number;
    dur?: number;
    phase?: number;
}

interface NoiseOpts {
    amp: number;
    decay: number;
    dur?: number;
    attack?: number;
    mode?: "hp" | "lp";
    seed?: number;
}

const SAMPLE_RATE = 22050;
const WAV_MIME = "audio/wav";
const WAV_HEADER_BYTES = 44;
const MAX_PEAK = 0.25; // -12.04 dBFS

const CUE_NAMES: CueName[] = ["KEY_PRINT_01", "LATCH_OK", "PEARLESCENT_6", "CALL_ATTN", "DROP_ERR"];

const AUDIO_CUES: AudioCueMeta[] = [
    {
        name: "KEY_PRINT_01",
        label: "KEY_PRINT_01",
        durationMs: 65,
        icon: "printstream-ui:xx-scan",
        description: "Dry mechanical key click + paper tick.",
    },
    {
        name: "LATCH_OK",
        label: "LATCH_OK",
        durationMs: 90,
        icon: "printstream-ui:boxed-heart",
        description: "Damped 320 Hz latch with a 1.8 kHz overtone.",
    },
    {
        name: "PEARLESCENT_6",
        label: "PEARLESCENT_6",
        durationMs: 220,
        icon: "printstream-ui:prism",
        description: "Three staggered crystal partials: 1318 / 1976 / 2637 Hz.",
    },
    {
        name: "CALL_ATTN",
        label: "CALL_ATTN",
        durationMs: 140,
        icon: "printstream-ui:crosshair",
        description: "Two crisp 2.2 kHz woodblock ticks over a 220 Hz pulse.",
    },
    {
        name: "DROP_ERR",
        label: "DROP_ERR",
        durationMs: 120,
        icon: "printstream-ui:slashes",
        description: "Damped double thud: 120 Hz then 95 Hz.",
    },
];

// ── Deterministic noise ─────────────────────────────────────────────────────────

function makeNoise(seed: number): () => number {
    let state = (seed * 2654435761 + 1013904223) >>> 0;
    return function next(): number {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2147483648 - 1; // [-1, 1)
    };
}

// ── Voice helpers (write into a Float64Array buffer) ─────────────────────────────

function emptyBuffer(durationMs: number): Float64Array {
    return new Float64Array(Math.max(1, Math.round((durationMs / 1000) * SAMPLE_RATE)));
}

/**
 * Add a damped sine voice. Frequency can glide from `freq` to `freqEnd`.
 */
function addTone(buf: Float64Array, startSec: number, opts: ToneOpts): void {
    const sr = SAMPLE_RATE;
    const decay = Math.max(0.0005, opts.decay);
    const dur = Math.min(opts.dur != null ? opts.dur : decay * 7, buf.length / sr - startSec);
    const i0 = Math.max(0, Math.round(startSec * sr));
    const n = Math.min(buf.length - i0, Math.round(dur * sr));
    if (n <= 0) return;
    const attack = opts.attack != null ? opts.attack : 0.0008;
    const attackN = Math.max(1, Math.round(attack * sr));
    const pitchTau = opts.pitchTau != null ? opts.pitchTau : 0.02;
    const freqEnd = opts.freqEnd;
    const twoPiOverSr = (Math.PI * 2) / sr;
    let phase = opts.phase || 0;
    for (let i = 0; i < n; i++) {
        const tt = i / sr;
        const f = freqEnd != null ? freqEnd + (opts.freq - freqEnd) * Math.exp(-tt / pitchTau) : opts.freq;
        phase += f * twoPiOverSr;
        const env = (i < attackN ? i / attackN : 1) * Math.exp(-tt / decay);
        buf[i0 + i] += Math.sin(phase) * opts.amp * env;
    }
}

/**
 * Add a shaped noise burst. mode: "hp" (papery tick) or "lp" (thump).
 */
function addNoise(buf: Float64Array, startSec: number, opts: NoiseOpts): void {
    const sr = SAMPLE_RATE;
    const decay = Math.max(0.0005, opts.decay);
    const dur = Math.min(opts.dur != null ? opts.dur : decay * 6, buf.length / sr - startSec);
    const i0 = Math.max(0, Math.round(startSec * sr));
    const n = Math.min(buf.length - i0, Math.round(dur * sr));
    if (n <= 0) return;
    const attack = opts.attack != null ? opts.attack : 0.0005;
    const attackN = Math.max(1, Math.round(attack * sr));
    const rnd = makeNoise(opts.seed || 1);
    const isLow = opts.mode === "lp";
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i < n; i++) {
        const tt = i / sr;
        const x = rnd();
        let y: number;
        if (isLow) {
            y = prevY + 0.22 * (x - prevY);
        } else {
            y = 0.86 * (prevY + x - prevX);
        }
        prevX = x;
        prevY = y;
        const env = (i < attackN ? i / attackN : 1) * Math.exp(-tt / decay);
        buf[i0 + i] += y * opts.amp * env;
    }
}

// Fade the tail, normalize to MAX_PEAK, and return the float samples.
function finalize(buf: Float64Array): Float64Array {
    const n = buf.length;
    const sr = SAMPLE_RATE;
    const fadeInN = Math.min(n, Math.max(1, Math.round(0.00025 * sr)));
    const fadeOutN = Math.min(n, Math.max(1, Math.round(0.004 * sr)));
    for (let i = 0; i < fadeInN; i++) buf[i] *= i / fadeInN;
    for (let i = 0; i < fadeOutN; i++) buf[n - 1 - i] *= i / fadeOutN;
    let peak = 0;
    for (let i = 0; i < n; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak) peak = a;
    }
    if (peak > MAX_PEAK) {
        const gain = MAX_PEAK / peak;
        for (let i = 0; i < n; i++) buf[i] *= gain;
    }
    return buf;
}

// ── 44-byte RIFF/WAVE PCM16 encoder ─────────────────────────────────────────────

function writeAscii(view: DataView, offset: number, text: string): void {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i) & 0xff);
}

function encodeWav(samples: Float64Array, sampleRate?: number): Uint8Array {
    const sr = sampleRate || SAMPLE_RATE;
    const dataBytes = samples.length * 2;
    const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
    const view = new DataView(buffer);

    writeAscii(view, 0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeAscii(view, 8, "WAVE");
    writeAscii(view, 12, "fmt ");
    view.setUint32(16, 16, true); // PCM fmt chunk size
    view.setUint16(20, 1, true); // audioFormat = PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sr, true); // sample rate
    view.setUint32(28, sr * 2, true); // byte rate = sr * channels * bytesPerSample
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeAscii(view, 36, "data");
    view.setUint32(40, dataBytes, true);

    for (let i = 0; i < samples.length; i++) {
        let s = samples[i];
        if (s > 1) s = 1;
        else if (s < -1) s = -1;
        view.setInt16(WAV_HEADER_BYTES + i * 2, Math.round(s * 32767), true);
    }
    return new Uint8Array(buffer);
}

// ── Cue recipes ─────────────────────────────────────────────────────────────────

const RECIPES: Record<CueName, () => Float64Array> = {
    // 65 ms — dry mechanical click + paper tick.
    KEY_PRINT_01: function (): Float64Array {
        const buf = emptyBuffer(65);
        // Primary key click.
        addNoise(buf, 0, { amp: 0.06, decay: 0.0042, dur: 0.018, seed: 11, mode: "hp" });
        addTone(buf, 0, { freq: 2200, amp: 0.09, decay: 0.004, attack: 0.0004, dur: 0.03 });
        addTone(buf, 0, { freq: 620, freqEnd: 560, amp: 0.075, decay: 0.01, attack: 0.0006, pitchTau: 0.012, dur: 0.045 });
        // Paper tick as the sheet settles.
        addNoise(buf, 0.018, { amp: 0.045, decay: 0.004, dur: 0.02, seed: 12, mode: "hp" });
        addTone(buf, 0.018, { freq: 1500, amp: 0.05, decay: 0.005, attack: 0.0005, dur: 0.03 });
        return finalize(buf);
    },

    // 90 ms — damped 320 Hz mechanical latch + 1.8 kHz overtone.
    LATCH_OK: function (): Float64Array {
        const buf = emptyBuffer(90);
        addTone(buf, 0, { freq: 320, freqEnd: 296, amp: 0.145, decay: 0.024, attack: 0.0008, pitchTau: 0.03, dur: 0.085 });
        addTone(buf, 0, { freq: 1800, amp: 0.06, decay: 0.009, attack: 0.0005, dur: 0.05 });
        addNoise(buf, 0, { amp: 0.04, decay: 0.003, dur: 0.012, seed: 21, mode: "hp" });
        // Latch pawl seating.
        addTone(buf, 0.028, { freq: 250, amp: 0.055, decay: 0.012, attack: 0.0008, dur: 0.055 });
        addTone(buf, 0.028, { freq: 1400, amp: 0.02, decay: 0.005, attack: 0.0005, dur: 0.022 });
        addNoise(buf, 0.028, { amp: 0.028, decay: 0.0025, dur: 0.01, seed: 22, mode: "hp" });
        return finalize(buf);
    },

    // 220 ms — three staggered crystal partials 1318 Hz / 1976 Hz / 2637 Hz.
    PEARLESCENT_6: function (): Float64Array {
        const buf = emptyBuffer(220);
        // Partial 1: 1318 Hz (with a detuned twin for a slow glass beat).
        addTone(buf, 0, { freq: 1318, amp: 0.085, decay: 0.072, attack: 0.004, dur: 0.21 });
        addTone(buf, 0, { freq: 1320.6, amp: 0.03, decay: 0.062, attack: 0.005, dur: 0.2 });
        // Partial 2: 1976 Hz.
        addTone(buf, 0.028, { freq: 1976, amp: 0.07, decay: 0.062, attack: 0.004, dur: 0.182 });
        addTone(buf, 0.028, { freq: 1979.2, amp: 0.025, decay: 0.052, attack: 0.005, dur: 0.172 });
        // Partial 3: 2637 Hz.
        addTone(buf, 0.056, { freq: 2637, amp: 0.055, decay: 0.052, attack: 0.004, dur: 0.158 });
        addTone(buf, 0.056, { freq: 2634.4, amp: 0.02, decay: 0.044, attack: 0.005, dur: 0.15 });
        // A quiet airy sparkle.
        addNoise(buf, 0, { amp: 0.012, decay: 0.03, dur: 0.12, attack: 0.004, seed: 30, mode: "hp" });
        return finalize(buf);
    },

    // 140 ms — two crisp woodblock ticks (2.2 kHz) + 220 Hz pulse.
    CALL_ATTN: function (): Float64Array {
        const buf = emptyBuffer(140);
        // Tick 1.
        addTone(buf, 0, { freq: 2200, amp: 0.1, decay: 0.0075, attack: 0.0004, dur: 0.05, phase: 0 });
        addTone(buf, 0, { freq: 3300, amp: 0.032, decay: 0.003, attack: 0.0004, dur: 0.02, phase: 0.7 });
        addNoise(buf, 0, { amp: 0.025, decay: 0.0025, dur: 0.01, seed: 31, mode: "hp" });
        addTone(buf, 0, { freq: 220, freqEnd: 205, amp: 0.08, decay: 0.02, attack: 0.0008, pitchTau: 0.02, dur: 0.07 });
        // Tick 2 (52 ms later).
        addTone(buf, 0.052, { freq: 2200, amp: 0.092, decay: 0.007, attack: 0.0004, dur: 0.048, phase: 0.4 });
        addTone(buf, 0.052, { freq: 3300, amp: 0.028, decay: 0.003, attack: 0.0004, dur: 0.02, phase: 1.1 });
        addNoise(buf, 0.052, { amp: 0.022, decay: 0.0023, dur: 0.01, seed: 32, mode: "hp" });
        addTone(buf, 0.052, { freq: 220, freqEnd: 202, amp: 0.07, decay: 0.018, attack: 0.0008, pitchTau: 0.02, dur: 0.06 });
        return finalize(buf);
    },

    // 120 ms — damped double thud, 120 Hz then 95 Hz.
    DROP_ERR: function (): Float64Array {
        const buf = emptyBuffer(120);
        // Thud 1.
        addTone(buf, 0, { freq: 120, freqEnd: 108, amp: 0.175, decay: 0.034, attack: 0.001, pitchTau: 0.03, dur: 0.1 });
        addNoise(buf, 0, { amp: 0.045, decay: 0.008, dur: 0.03, attack: 0.0008, seed: 41, mode: "lp" });
        addTone(buf, 0, { freq: 310, amp: 0.022, decay: 0.005, attack: 0.0005, dur: 0.02 });
        // Thud 2 (46 ms later).
        addTone(buf, 0.046, { freq: 95, freqEnd: 84, amp: 0.16, decay: 0.032, attack: 0.001, pitchTau: 0.03, dur: 0.072 });
        addNoise(buf, 0.046, { amp: 0.038, decay: 0.007, dur: 0.03, attack: 0.0008, seed: 42, mode: "lp" });
        addTone(buf, 0.046, { freq: 280, amp: 0.018, decay: 0.004, attack: 0.0005, dur: 0.018 });
        return finalize(buf);
    },
};

// ── Public API ──────────────────────────────────────────────────────────────────

function isCueName(name: unknown): name is CueName {
    return typeof name === "string" && Object.prototype.hasOwnProperty.call(RECIPES, name);
}

/**
 * Synthesize one Printstream cue as a complete WAV file (RIFF/WAVE, PCM16 mono, 22,050 Hz).
 * Unknown names return an empty Uint8Array.
 */
function synthesizeCue(name: string): Uint8Array {
    if (!isCueName(name)) return new Uint8Array(0);
    return encodeWav(RECIPES[name](), SAMPLE_RATE);
}

module.exports = {
    SAMPLE_RATE,
    WAV_MIME,
    WAV_HEADER_BYTES,
    MAX_PEAK,
    CUE_NAMES,
    AUDIO_CUES,
    isCueName,
    synthesizeCue,
};
