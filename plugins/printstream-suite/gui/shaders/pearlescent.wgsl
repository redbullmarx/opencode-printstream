// Printstream UI // 01 - PEARLESCENT_6 live surface / window shader.
//
// Rune prepends its own WGSL prelude before this source. The prelude already declares:
//   struct RuneShaderIn { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> }
//   u_rune (size, pixel_size, scale, time, params...), t_src, s_src, t_tex0..3, s_src
//   rune_sample_srgb(uv) -> straight sRGB colour of the rendered UI underneath
//   rune_from_srgb(c)    -> premultiplied output in the render target's colour space
//   rune_param(i)        -> live uniform float i (0..63)
// This file only adds `ps_*` helpers and `fs_main`.
//
// Live parameter layout (packed by init.js):
//   p0  sheen intensity   0.0..1.0   (default 0.18 - subtle physical clearcoat)
//   p1  sweep speed       0.0..3.0   (default 0.45)
//   p2  edge glint        0.0..1.0   (default 0.28 - Sobel luminance edge catch-light)
//   p3  proof dots        0.0..1.0   (default 0.12 - 32px micro-dot grid on flat surfaces)
//   p4  top prism rail    0.0 | 1.0  (2px PEARLESCENT_6 hairline on the top edge)
//   p5  dark mode flag    0.0 = WHITE_1 pearl, 1.0 = BLACK_0 void carbon
//   p6  chromatic shift   0.0..1.0   (rotates the PEARLESCENT_6 palette)
//   p7  scan wave         0.0..1.0   (diagonal scan wave amplitude on film surfaces)
//
// Readability rule: the film only tints pearl surfaces (lum > 0.85 on WHITE_1), void
// surfaces (lum < 0.22 on BLACK_0) and crisp structural edges. Midtones, syntax colours
// and glyph interiors are never washed out.

const PS_TAU: f32 = 6.28318530718;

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

fn ps_luma(c: vec3<f32>) -> f32 {
    return dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
}

fn ps_luma_at(uv: vec2<f32>) -> f32 {
    return ps_luma(rune_sample_srgb(uv).rgb);
}

@fragment
fn fs_main(in: RuneShaderIn) -> @location(0) vec4<f32> {
    let base = rune_sample_srgb(in.uv);
    if (base.a <= 0.004) {
        return rune_from_srgb(base);
    }

    // Live parameters.
    let p0 = clamp(rune_param(0u), 0.0, 1.0);
    let p1 = clamp(rune_param(1u), 0.0, 3.0);
    let p2 = clamp(rune_param(2u), 0.0, 1.0);
    let p3 = clamp(rune_param(3u), 0.0, 1.0);
    let p4 = clamp(rune_param(4u), 0.0, 1.0);
    let p5 = step(0.5, rune_param(5u));
    let p6 = fract(rune_param(6u));
    let p7 = clamp(rune_param(7u), 0.0, 1.0);
    let dark = p5 > 0.5;

    // Geometry: px is in physical pixels, dpr converts logical px to physical px.
    let res = max(u_rune.pixel_size, vec2<f32>(1.0));
    let dpr = clamp(u_rune.scale, 1.0, 4.0);
    let uv = clamp(in.uv, vec2<f32>(0.0), vec2<f32>(1.0));
    let px = uv * res;
    let asp = res.x / res.y;
    let q = vec2<f32>(uv.x * asp, uv.y);
    let s = q.x + q.y;
    let flow = u_rune.time * p1;

    // PEARLESCENT_6 film motion: a broad diagonal sweep, a finer secondary ridge and a
    // slow cross-interference field so the colour drifts like real thin-film clearcoat.
    let band_a = clamp(0.5 + 0.5 * sin(s * 2.4 - flow * 0.9 + 0.7), 0.0, 1.0);
    let band_b = clamp(0.5 + 0.5 * sin(s * 5.3 - flow * 1.45 + 2.1), 0.0, 1.0);
    let band_c = clamp(0.5 + 0.5 * sin(q.x * 1.7 - q.y * 2.3 + flow * 0.35 + 0.4), 0.0, 1.0);
    let sheen_wave = pow(band_a, 2.2) * 0.62 + pow(band_b, 3.2) * 0.26 + pow(band_c, 2.0) * 0.12;
    let hue = s * 0.17 + q.x * 0.06 - uv.y * 0.05 - flow * 0.07 + p6 + band_a * 0.28;
    let prism = ps_pearl(hue);

    let lum = ps_luma(base.rgb);
    var out_rgb = base.rgb;

    // Sobel-style luminance edge detection on a 1 logical px neighbourhood. Sampling is
    // clamped half a pixel inside the layer so window borders never fake an edge.
    let eps = vec2<f32>(0.5) / res;
    let cuv = clamp(uv, eps, vec2<f32>(1.0) - eps);
    let step_uv = vec2<f32>(dpr) / res;
    let l_tl = ps_luma_at(cuv + vec2<f32>(-step_uv.x, -step_uv.y));
    let l_t = ps_luma_at(cuv + vec2<f32>(0.0, -step_uv.y));
    let l_tr = ps_luma_at(cuv + vec2<f32>(step_uv.x, -step_uv.y));
    let l_l = ps_luma_at(cuv + vec2<f32>(-step_uv.x, 0.0));
    let l_r = ps_luma_at(cuv + vec2<f32>(step_uv.x, 0.0));
    let l_bl = ps_luma_at(cuv + vec2<f32>(-step_uv.x, step_uv.y));
    let l_b = ps_luma_at(cuv + vec2<f32>(0.0, step_uv.y));
    let l_br = ps_luma_at(cuv + vec2<f32>(step_uv.x, step_uv.y));
    let gx = (l_tl + 2.0 * l_l + l_bl) - (l_tr + 2.0 * l_r + l_br);
    let gy = (l_tl + 2.0 * l_t + l_tr) - (l_bl + 2.0 * l_b + l_br);
    let edge = clamp(length(vec2<f32>(gx, gy)) * 0.5, 0.0, 1.0);
    let edge_sharp = pow(edge, 1.35);

    let glint_pulse = 0.45 + 0.55 * (0.5 + 0.5 * sin(s * 6.5 - flow * 2.2 + 1.1));
    let glint_col = ps_pearl(hue * 1.13 + 0.19 + edge * 0.22);

    // Film surface masks. WHITE_1 keeps the film on high-luminance pearl surfaces;
    // BLACK_0 keeps it on low-luminance void carbon.
    let pearl = smoothstep(0.85, 0.95, lum);
    let voidm = 1.0 - smoothstep(0.12, 0.24, lum);
    let surf = mix(pearl, voidm, p5);

    // Ink on WHITE_1, chalk on BLACK_0.
    let key = mix(vec3<f32>(0.04314, 0.04314, 0.05098), vec3<f32>(0.95686, 0.95686, 0.94510), p5);

    if (dark) {
        // ---- BLACK_0: void carbon with subtle iridescence -------------------------
        // Midtones (syntax colours, images) keep at most 20% of the glint; bright text
        // receives only a restrained additive catch-light so glyphs stay white-hot.
        let mid = smoothstep(0.14, 0.26, lum) * (1.0 - smoothstep(0.52, 0.78, lum));
        let bright = smoothstep(0.30, 0.72, lum);

        let carbon_amt = p0 * voidm * (0.05 + 0.55 * sheen_wave);
        out_rgb = mix(out_rgb, prism * 0.86, carbon_amt);

        let glint_amt = p2 * edge_sharp * glint_pulse * mix(0.66, 0.18, bright) * (1.0 - 0.80 * mid);
        out_rgb = out_rgb + glint_col * glint_amt;
    } else {
        // ---- WHITE_1: pearl surfaces with a physical clearcoat --------------------
        // Midtones (syntax colours, images) are fully protected from sheen and glint;
        // dark ink keeps crisp glyph interiors and only catches a slim edge fringe.
        let mid = smoothstep(0.30, 0.48, lum) * (1.0 - smoothstep(0.80, 0.93, lum));

        let sheen_amt = p0 * pearl * (0.06 + 0.70 * sheen_wave);
        out_rgb = mix(out_rgb, prism, sheen_amt);
        out_rgb = out_rgb + vec3<f32>(0.03) * (p0 * pearl * pow(band_a, 3.0));

        let glint_amt = p2 * edge_sharp * glint_pulse * mix(0.30, 0.92, pearl) * (1.0 - 0.90 * mid);
        out_rgb = mix(out_rgb, glint_col, clamp(glint_amt, 0.0, 1.0));
    }

    // Diagonal scan wave: a fine 56px ink/chalk ridge travelling across film surfaces.
    let diag_lpx = (px.x + px.y) / dpr;
    let wave = sin(diag_lpx * (PS_TAU / 56.0) - flow * 2.0 + p6 * PS_TAU);
    out_rgb = out_rgb * (1.0 + wave * p7 * 0.06 * surf);
    out_rgb = mix(out_rgb, key, clamp(p7 * 0.045 * surf * (0.5 + 0.5 * wave), 0.0, 1.0));

    // Proof-sheet 32px micro-dot grid: only where the Sobel edge is nearly zero, so text
    // and controls stay 100% razor sharp.
    let cell = 32.0 * dpr;
    let grid_off = abs(fract(px / cell + 0.5) - 0.5) * cell;
    let dot_r = 0.95 * dpr;
    let dot = 1.0 - smoothstep(dot_r - 0.75, dot_r + 0.75, length(grid_off));
    let flat = 1.0 - smoothstep(0.03, 0.10, edge);
    let dot_amt = p3 * 0.85 * dot * flat * surf;
    out_rgb = mix(out_rgb, key, clamp(dot_amt, 0.0, 1.0));

    // Top 2px (logical) PEARLESCENT_6 prism hairline rail + 1px grounding line under it.
    let rail_h = 2.0 * dpr;
    let rail = (1.0 - smoothstep(rail_h - 0.5, rail_h + 0.5, px.y)) * p4;
    let rail_col = ps_pearl(uv.x * 0.85 - flow * 0.045 + p6 + uv.y * 0.35 + 0.08);
    out_rgb = mix(out_rgb, rail_col, rail);

    let under_top = rail_h;
    let under_bot = rail_h + dpr;
    let under = smoothstep(under_top - 0.5, under_top + 0.5, px.y) * (1.0 - smoothstep(under_bot - 0.5, under_bot + 0.5, px.y));
    out_rgb = mix(out_rgb, key, under * p4 * 0.10);

    return rune_from_srgb(vec4<f32>(clamp(out_rgb, vec3<f32>(0.0), vec3<f32>(1.0)), base.a));
}
