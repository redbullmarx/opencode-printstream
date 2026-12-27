// Printstream UI // 01 - HOLO PLATE, the procedural weapon-plate for `ui.shader` cards.
//
// Rune prepends its WGSL prelude (RuneShaderIn, u_rune, rune_sample_srgb, rune_from_srgb,
// rune_param). This file only adds `ps_*` helpers and `fs_main`.
//
// Live parameter layout (set by init.js):
//   p0  pointer X    0.0..1.0  (normalised inside the element, default 0.5)
//   p1  pointer Y    0.0..1.0  (normalised inside the element, default 0.5)
//   p2  darkMode     0.0 | 1.0 (0 = matte pearl #F4F4F1, 1 = void carbon #0B0B0D)
//   p3  intensity    0.0..1.0  (holographic clearcoat strength)
//   p4  speed        0.0..3.0  (sweep speed, default 0.55)
//
// The plate is drawn procedurally and whatever the host rendered into `t_src` (text labels,
// icons, child nodes of `ui.shader`) is composited OVER it in straight sRGB. Give the
// `ui.shader` element itself no background fill so only its real children carry alpha.

const PS_TAU: f32 = 6.28318530718;
const PS_INK: vec3<f32> = vec3<f32>(0.04314, 0.04314, 0.05098);   // #0B0B0D
const PS_CHALK: vec3<f32> = vec3<f32>(0.95686, 0.95686, 0.94510); // #F4F4F1

// PEARLESCENT_6: #5FE3F0 -> #B39CFF -> #EE82E6 -> #FF8FCB -> #FFD98A -> #7DF0C8 (cyclic, smooth).
fn ps_pearl(t: f32) -> vec3<f32> {
    let c0 = vec3<f32>(0.37255, 0.89020, 0.94118);
    let c1 = vec3<f32>(0.70196, 0.61176, 1.00000);
    let c2 = vec3<f32>(0.93333, 0.50980, 0.90196);
    let c3 = vec3<f32>(1.00000, 0.56078, 0.79608);
    let c4 = vec3<f32>(1.00000, 0.85098, 0.54118);
    let c5 = vec3<f32>(0.49020, 0.94118, 0.78431);

    let x = fract(t) * 6.0;
    let i = floor(x);
    let f = smoothstep(0.0, 1.0, x - i);

    var a = c0;
    var b = c1;
    if (i >= 1.0) { a = c1; b = c2; }
    if (i >= 2.0) { a = c2; b = c3; }
    if (i >= 3.0) { a = c3; b = c4; }
    if (i >= 4.0) { a = c4; b = c5; }
    if (i >= 5.0) { a = c5; b = c0; }
    return mix(a, b, f);
}

// Coverage of the 1D span [lo, hi] at coordinate v, with an anti-alias ramp one physical
// pixel wide (`aa` is one physical pixel expressed in the coordinate's units).
fn ps_span(v: f32, lo: f32, hi: f32, aa: f32) -> f32 {
    return clamp((v - lo) / aa + 0.5, 0.0, 1.0) * clamp((hi - v) / aa + 0.5, 0.0, 1.0);
}

// Coverage of the axis-aligned box [lo, hi] at point p.
fn ps_box(p: vec2<f32>, lo: vec2<f32>, hi: vec2<f32>, aa: f32) -> f32 {
    return ps_span(p.x, lo.x, hi.x, aa) * ps_span(p.y, lo.y, hi.y, aa);
}

@fragment
fn fs_main(in: RuneShaderIn) -> @location(0) vec4<f32> {
    // Logical-point geometry (u_rune.size is in logical points, u_rune.scale is the DPR).
    let size = max(u_rune.size, vec2<f32>(1.0));
    let dpr = clamp(u_rune.scale, 1.0, 4.0);
    let aa = 1.0 / dpr;
    let uv = clamp(in.uv, vec2<f32>(0.0), vec2<f32>(1.0));
    let p = uv * size;
    let w = size.x;
    let h = size.y;

    // Live parameters.
    let ptr = clamp(vec2<f32>(rune_param(0u), rune_param(1u)), vec2<f32>(0.0), vec2<f32>(1.0));
    let darkf = step(0.5, rune_param(2u));
    let intensity = clamp(rune_param(3u), 0.0, 1.0);
    let speed = clamp(rune_param(4u), 0.0, 3.0);
    let flow = u_rune.time * speed;

    // ---- Plate geometry: 45 degree top-right chamfer cutout ----------------------
    let cut = min(15.0, min(w, h) * 0.26);
    let d_left = p.x;
    let d_top = p.y;
    let d_right = w - p.x;
    let d_bottom = h - p.y;
    let d_cut = (w - cut - p.x + p.y) * 0.70710678;
    let d_in = min(min(d_left, d_top), min(d_right, min(d_bottom, d_cut)));
    let plate_a = clamp(d_in / aa + 0.5, 0.0, 1.0);

    // Ink on WHITE_1, chalk on BLACK_0; matte pearl #F4F4F1 or void carbon #0B0B0D plate.
    let key = mix(PS_INK, PS_CHALK, darkf);
    var plate = mix(PS_CHALK, PS_INK, darkf);

    // Matte studio falloff: pearl deepens toward the lower right, carbon lifts from the
    // upper left.
    let fall = clamp(uv.x * 0.35 + uv.y * 0.65, 0.0, 1.0);
    plate = plate * (1.0 - 0.045 * fall * (1.0 - darkf)) + vec3<f32>(0.014) * (1.0 - fall) * darkf;

    // ---- PEARLESCENT_6 holographic clearcoat ------------------------------------
    let asp = w / h;
    let q = vec2<f32>(uv.x * asp, uv.y);
    let s = q.x + q.y;

    // Pointer direction from the plate centre steers the film: position shifts the phase,
    // angle bends the interference pattern.
    let pc = ptr * 2.0 - 1.0;
    let pd = length(pc);
    let pa = select(0.0, atan2(pc.y, pc.x), pd > 0.0001);
    let phase = s * 2.4 - flow * 0.85 + pc.x * 0.85 + pc.y * 0.55 + 0.20 * cos(pa);

    let band_a = pow(clamp(0.5 + 0.5 * sin(phase * 2.0 + 0.5), 0.0, 1.0), 2.0);
    let band_b = pow(clamp(0.5 + 0.5 * sin(phase * 4.6 - 1.3 + pa * 0.6), 0.0, 1.0), 3.0);
    let band_c = 0.5 + 0.5 * sin(s * 1.2 - flow * 0.4 + pc.x * 1.1 + pa);
    let hol = clamp(band_a * 0.58 + band_b * 0.26 + band_c * 0.16, 0.0, 1.0);

    let hue = phase * 0.26 + pd * 0.42 + uv.y * 0.20 + 0.16 * sin(pa + flow * 0.22) + flow * 0.035 + 0.10;
    let prism = ps_pearl(hue);
    let coat = prism * mix(1.0, 0.84, darkf);

    let sheen = intensity * mix(0.055 + 0.52 * hol, 0.05 + 0.50 * hol, darkf);
    plate = mix(plate, coat, sheen);

    // Pointer heat: a soft clearcoat bloom gathered around the pointer.
    let pq = vec2<f32>(ptr.x * asp, ptr.y);
    let pdv = q - pq;
    let spot = exp(-5.0 * dot(pdv, pdv));
    plate = mix(plate, coat, intensity * spot * (0.08 + 0.20 * hol));

    // Narrow diagonal glint sweeping top-left -> bottom-right over time and pointer X.
    let diag_t = s / (asp + 1.0);
    let sweep_pos = fract(flow * 0.085 + (ptr.x - 0.5) * 0.30 + (ptr.y - 0.5) * 0.12 + 0.15);
    let dgl = fract(diag_t - sweep_pos + 0.5) - 0.5;
    let glint = exp(-dgl * dgl * 240.0);
    let glint_col = ps_pearl(diag_t * 0.8 + sweep_pos * 0.6 + flow * 0.05 + 0.2);
    plate = mix(plate, glint_col, intensity * glint * 0.30);

    // ---- 16px proof-sheet dot matrix --------------------------------------------
    let cell = 16.0;
    let goff = abs(fract(p / cell + 0.5) - 0.5) * cell;
    let dot_r = 0.8;
    let dot = 1.0 - clamp((length(goff) - dot_r) / aa + 0.5, 0.0, 1.0);
    plate = mix(plate, key, mix(0.085, 0.12, darkf) * dot);

    // ---- 4-bar horizontal Printstream grip stripe (bottom-right) ----------------
    let margin = 12.0;
    let bar_w = 16.0;
    let bar_h = 2.0;
    let bar_gap = 3.0;
    let pitch = bar_h + bar_gap;
    let block_h = 4.0 * bar_h + 3.0 * bar_gap;
    let gx1 = w - margin;
    let gx0 = gx1 - bar_w;
    let gy0 = h - margin - block_h;
    let gy = p.y - gy0;
    let row = clamp(floor(gy / pitch), 0.0, 3.0);
    let within = gy - row * pitch;
    let grip = ps_span(p.x, gx0, gx1, aa) * ps_span(within, 0.0, bar_h, aa);
    plate = mix(plate, key, grip * 0.92);

    // ---- 4 corner registration brackets -----------------------------------------
    let inset = 6.0;
    let arm = 8.0;
    let lw = 1.0;
    var reg = 0.0;
    // top-left
    reg = max(reg, ps_box(p, vec2<f32>(inset, inset), vec2<f32>(inset + arm, inset + lw), aa));
    reg = max(reg, ps_box(p, vec2<f32>(inset, inset), vec2<f32>(inset + lw, inset + arm), aa));
    // bottom-left
    reg = max(reg, ps_box(p, vec2<f32>(inset, h - inset - lw), vec2<f32>(inset + arm, h - inset), aa));
    reg = max(reg, ps_box(p, vec2<f32>(inset, h - inset - arm), vec2<f32>(inset + lw, h - inset), aa));
    // bottom-right
    reg = max(reg, ps_box(p, vec2<f32>(w - inset - arm, h - inset - lw), vec2<f32>(w - inset, h - inset), aa));
    reg = max(reg, ps_box(p, vec2<f32>(w - inset - lw, h - inset - arm), vec2<f32>(w - inset, h - inset), aa));
    // top-right: rotated 45 degrees to follow the chamfer, expressed in (t, v) coordinates
    // where t runs along the chamfer and v is the inward distance from the chamfer line.
    let th = min(6.0, cut * 0.6);
    let tv = min(4.0, cut * 0.45);
    let tq = vec2<f32>((p.x + p.y - w) * 0.70710678, d_cut);
    reg = max(reg, ps_box(tq, vec2<f32>(-th, inset), vec2<f32>(th, inset + lw), aa));
    reg = max(reg, ps_box(tq, vec2<f32>(-th, inset), vec2<f32>(-th + lw, inset + tv), aa));
    reg = max(reg, ps_box(tq, vec2<f32>(th - lw, inset), vec2<f32>(th, inset + tv), aa));
    plate = mix(plate, key, reg * 0.62);

    // ---- 1px crisp ink/chalk border (follows the chamfer) ------------------------
    let border = 1.0 - clamp((d_in - lw) / aa + 0.5, 0.0, 1.0);
    plate = mix(plate, key, border * 0.94);

    // ---- Composite child content (text, icons) over the plate --------------------
    let child = rune_sample_srgb(in.uv);
    let out_a = clamp(child.a + plate_a * (1.0 - child.a), 0.0, 1.0);
    let prem = child.rgb * child.a + plate * plate_a * (1.0 - child.a);
    let out_rgb = select(vec3<f32>(0.0), prem / max(out_a, 0.00001), out_a > 0.00001);
    return rune_from_srgb(vec4<f32>(clamp(out_rgb, vec3<f32>(0.0), vec3<f32>(1.0)), out_a));
}
