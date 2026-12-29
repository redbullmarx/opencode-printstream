// Printstream // PEARL_6 — GPU vector art + procedural framebuffer art (contract 1.23).
//
// Pure module (no host modules, no Node builtins). Exports:
//   buildProofPlateShapes(width, height, dark, hoverX, hoverY) -> CanvasOp[]
//   renderInterferenceRgba(width, height, phase, dark)         -> Uint8Array (RGBA8)
//   buildCornerMarkShapes(corner, color)                       -> CanvasOp[] (28x28 overlay marks)
//   buildMiniBarcodeShapes(width, height, color)               -> CanvasOp[] (sidebar footer bars)
//
// The proof plate is authored in a 360 x 240 design space and scaled to the requested
// pixel size, so every motif stays razor sharp at any panel width.

"use strict";

const { PRISM_STOPS } = require("./theme-data") as { PRISM_STOPS: HexColor[] };

type Point2D = [number, number];
type RgbTuple = [number, number, number];
type SymbolicColor = "ink" | "muted" | "hair" | "plate";
type DraftColor = SymbolicColor | Color;
type CornerName = "tl" | "tr" | "br" | "bl";

interface DraftPalette {
    plate: HexColor;
    ink: HexColor;
    muted: HexColor;
    hair: HexColor;
}

type DraftCanvasOp = Omit<CanvasOp, "fill" | "stroke" | "color"> & {
    fill?: DraftColor;
    stroke?: DraftColor;
    color?: DraftColor;
};

interface DraftShapeProps {
    fill?: DraftColor;
    fillRule?: CanvasFillRule;
    gradient?: CanvasGradient;
    stroke?: DraftColor;
    strokeWidth?: number;
    cap?: CanvasCap;
    join?: CanvasJoin;
    miterLimit?: number;
    dash?: number[];
    dashOffset?: number;
}

interface CornerMarkSpec {
    main: Point2D[];
    ticks: [Point2D[], Point2D[]];
    dot: Point2D;
}

// ── Small numeric helpers ───────────────────────────────────────────────────────

function n(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, lo: number, hi: number): number {
    return value < lo ? lo : value > hi ? hi : value;
}

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

function fract(value: number): number {
    return value - Math.floor(value);
}

// ── CanvasOp builder helpers (design space) ─────────────────────────────────────

function line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: DraftColor,
    width: number,
    cap?: CanvasCap
): DraftCanvasOp {
    const op: DraftCanvasOp = { kind: "line", from: [x1, y1], to: [x2, y2], color, width };
    if (cap) op.cap = cap;
    return op;
}

function polyline(
    points: Point2D[],
    color: DraftColor,
    width: number,
    join?: CanvasJoin,
    cap?: CanvasCap
): DraftCanvasOp {
    const op: DraftCanvasOp = { kind: "polyline", points, color, width };
    if (join) op.join = join;
    if (cap) op.cap = cap;
    return op;
}

function polygon(points: Point2D[], props?: DraftShapeProps): DraftCanvasOp {
    return Object.assign({ kind: "polygon" as const, points, join: "miter" as const }, props || {});
}

function rect(x: number, y: number, w: number, h: number, props?: DraftShapeProps): DraftCanvasOp {
    return Object.assign({ kind: "rect" as const, rect: [x, y, w, h] }, props || {});
}

function circle(cx: number, cy: number, r: number, props?: DraftShapeProps): DraftCanvasOp {
    return Object.assign({ kind: "circle" as const, center: [cx, cy], radius: r }, props || {});
}

// Bold geometric X as two crisp parallelograms inside the box (x, y, s, s).
function boldX(x: number, y: number, s: number, t: number): DraftCanvasOp[] {
    return [
        polygon(
            [
                [x, y],
                [x + t, y],
                [x + s, y + s - t],
                [x + s, y + s],
            ],
            { fill: "ink" }
        ),
        polygon(
            [
                [x + s - t, y],
                [x + s, y],
                [x, y + s],
                [x, y + s - t],
            ],
            { fill: "ink" }
        ),
    ];
}

// Outlined geometric X: bold X in ink, then a k-inset hollow X carved in the plate colour.
function outlinedX(x: number, y: number, s: number, t: number, outline: DraftColor): DraftCanvasOp[] {
    const k = 2;
    return [
        polygon(
            [
                [x, y],
                [x + t, y],
                [x + s, y + s - t],
                [x + s, y + s],
            ],
            { fill: "ink" }
        ),
        polygon(
            [
                [x + s - t, y],
                [x + s, y],
                [x, y + s],
                [x, y + s - t],
            ],
            { fill: "ink" }
        ),
        // Hollow centre of the TL -> BR bar (thickness t - 2k, inset k on every side).
        polygon(
            [
                [x + 2 * k, y + k],
                [x + t, y + k],
                [x + s - k, y + s - t],
                [x + s - k, y + s - 2 * k],
            ],
            { fill: outline }
        ),
        // Hollow centre of the TR -> BL bar.
        polygon(
            [
                [x + s - t, y + k],
                [x + s - 2 * k, y + k],
                [x + k, y + s - 2 * k],
                [x + k, y + s - t],
            ],
            { fill: outline }
        ),
    ];
}

// Square profile "1/8" registration ticks along the top inside the frame.
function headerTicks(color: DraftColor): DraftCanvasOp[] {
    return [
        rect(24, 19, 16, 2, { fill: color }),
        rect(43, 19, 6, 2, { fill: PRISM_STOPS[0] }),
        rect(52, 19, 3, 2, { fill: color }),
        circle(60, 20, 1.1, { fill: PRISM_STOPS[1] }),
    ];
}

// PEARLESCENT_6 4-bar grip stripe — four right-aligned bars sharing a 6-stop gradient.
function gripStripe(
    xRight: number,
    yTop: number,
    widths: number[],
    barHeight: number,
    gap: number
): DraftCanvasOp[] {
    const ops: DraftCanvasOp[] = [];
    for (let i = 0; i < widths.length; i++) {
        const w = widths[i];
        const x = xRight - w;
        const y = yTop + i * (barHeight + gap);
        ops.push({
            kind: "rect",
            rect: [x, y, w, barHeight],
            gradient: {
                kind: "linear",
                from: [x, 0],
                to: [x + w, 0],
                stops: PRISM_STOPS.map(function (stop: HexColor, index: number): CanvasGradientStop {
                    return { offset: index / (PRISM_STOPS.length - 1), color: stop };
                }),
            },
        });
    }
    return ops;
}

// /// speed slashes: three 45-degree parallelogram bars, bottom aligned at yBase.
function speedSlashes(x0: number, yBase: number, thickness: number, height: number): DraftCanvasOp[] {
    const colors: DraftColor[] = ["ink", "ink", PRISM_STOPS[1]];
    const ops: DraftCanvasOp[] = [];
    for (let i = 0; i < 3; i++) {
        const x = x0 + i * (thickness + 11);
        ops.push(
            polygon(
                [
                    [x, yBase],
                    [x + thickness, yBase],
                    [x + thickness + height, yBase - height],
                    [x + height, yBase - height],
                ],
                { fill: colors[i] }
            )
        );
    }
    return ops;
}

// ::: 2 x 4 dot matrix.
function dotMatrix(x0: number, y0: number, step: number): DraftCanvasOp[] {
    const ops: DraftCanvasOp[] = [];
    for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
            const isAccent = row === 1 && col === 3;
            ops.push(
                circle(x0 + col * step, y0 + row * step, 1.9, {
                    fill: isAccent ? PRISM_STOPS[0] : row === 1 ? "muted" : "ink",
                })
            );
        }
    }
    return ops;
}

// [♥] boxed heart inside four micro-brackets.
function boxedHeart(boxX: number, boxY: number, boxW: number, boxH: number): DraftCanvasOp[] {
    const cx = boxX + boxW / 2;
    const cy = boxY + boxH / 2;
    const ops: DraftCanvasOp[] = [];
    ops.push(rect(boxX, boxY, boxW, boxH, { stroke: "ink", strokeWidth: 1.5, join: "miter" }));
    // Heart drawn in local coordinates around (cx, cy), scaled to the box.
    // Bottom tip (cx, cy + 15s) -> left lobe -> top notch (cx, cy - 8.5s) -> right lobe -> tip.
    const s = boxW / 52;
    const pt = function (dx: number, dy: number): string {
        return round2(cx + dx * s) + " " + round2(cy + dy * s);
    };
    const d =
        "M " +
        pt(0, 15) +
        " C " +
        pt(-6, 9) +
        " " +
        pt(-17, 2) +
        " " +
        pt(-17, -6) +
        " C " +
        pt(-17, -14) +
        " " +
        pt(-9, -18) +
        " " +
        pt(-4, -12.5) +
        " C " +
        pt(-2, -10.2) +
        " " +
        pt(-0.8, -9.2) +
        " " +
        pt(0, -8.5) +
        " C " +
        pt(0.8, -9.2) +
        " " +
        pt(2, -10.2) +
        " " +
        pt(4, -12.5) +
        " C " +
        pt(9, -18) +
        " " +
        pt(17, -14) +
        " " +
        pt(17, -6) +
        " C " +
        pt(17, 2) +
        " " +
        pt(6, 9) +
        " " +
        pt(0, 15) +
        " Z";
    ops.push({ kind: "path", d, fill: PRISM_STOPS[2] });
    // Tiny specular glint on the left lobe.
    ops.push(line(cx - 10.5 * s, cy - 8 * s, cx - 7 * s, cy - 13 * s, "#FFD1F5", 1.6, "round"));
    // Four micro-brackets around the box, one prism colour each.
    const m = 7;
    const arm = 6;
    const x0 = boxX - m;
    const y0 = boxY - m;
    const x1 = boxX + boxW + m;
    const y1 = boxY + boxH + m;
    ops.push(polyline([[x0, y0 + arm], [x0, y0], [x0 + arm, y0]], PRISM_STOPS[0], 1.5, "miter"));
    ops.push(polyline([[x1 - arm, y0], [x1, y0], [x1, y0 + arm]], PRISM_STOPS[1], 1.5, "miter"));
    ops.push(polyline([[x1, y1 - arm], [x1, y1], [x1 - arm, y1]], PRISM_STOPS[2], 1.5, "miter"));
    ops.push(polyline([[x0 + arm, y1], [x0, y1], [x0, y1 - arm]], PRISM_STOPS[5], 1.5, "miter"));
    return ops;
}

// (+) crosshair that tracks (hoverX, hoverY); dashed travel rail stays centred.
function crosshair(
    cx0: number,
    cy0: number,
    hoverX: number,
    hoverY: number,
    ink: DraftColor,
    hair: DraftColor
): DraftCanvasOp[] {
    const ops: DraftCanvasOp[] = [];
    ops.push({ kind: "circle", center: [cx0, cy0], radius: 25, stroke: hair, strokeWidth: 0.75, dash: [2, 4] });
    const cx = cx0 + (clamp(hoverX, 0, 1) - 0.5) * 30;
    const cy = cy0 + (clamp(hoverY, 0, 1) - 0.5) * 20;
    ops.push(circle(cx, cy, 12, { stroke: ink, strokeWidth: 1.25 }));
    ops.push(line(cx - 19, cy, cx - 7, cy, ink, 1.25));
    ops.push(line(cx + 7, cy, cx + 19, cy, ink, 1.25));
    ops.push(line(cx, cy - 19, cx, cy - 7, ink, 1.25));
    ops.push(line(cx, cy + 7, cx, cy + 19, ink, 1.25));
    ops.push(circle(cx, cy, 2.2, { fill: ink }));
    // Four 45-degree registration ticks around the ring.
    const d = 17.6;
    ops.push(line(cx - d, cy - d, cx - d + 3.2, cy - d + 3.2, PRISM_STOPS[0], 1.5, "butt"));
    ops.push(line(cx + d, cy - d, cx + d - 3.2, cy - d + 3.2, PRISM_STOPS[1], 1.5, "butt"));
    ops.push(line(cx + d, cy + d, cx + d - 3.2, cy + d - 3.2, PRISM_STOPS[2], 1.5, "butt"));
    ops.push(line(cx - d, cy + d, cx - d + 3.2, cy + d - 3.2, PRISM_STOPS[5], 1.5, "butt"));
    return ops;
}

// Variable-width telemetry barcode across [x0, x1], bottom-aligned at yBase.
const BARCODE_WIDTHS: number[] = [
    2, 1, 1, 3, 1, 2, 1, 1, 4, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 4, 1, 1, 2, 3, 1, 2, 1, 1, 3, 1, 4, 2, 1, 1, 2, 1, 3, 1, 2,
    2, 1, 1, 4, 1, 2, 3, 1, 1, 2, 1, 3, 2, 1, 4, 1, 2, 1, 1, 3, 1, 2, 1,
];

function telemetryBarcode(
    x0: number,
    x1: number,
    yBase: number,
    maxHeight: number,
    ink: DraftColor,
    muted: DraftColor
): DraftCanvasOp[] {
    const ops: DraftCanvasOp[] = [];
    const totalUnits = BARCODE_WIDTHS.reduce(function (a: number, b: number): number {
        return a + b;
    }, 0);
    const count = BARCODE_WIDTHS.length;
    const maxWidth = x1 - x0 - 8;
    // Fit the bars + gaps to the available width.
    let gap = 1.5;
    let unit = 1;
    const raw = totalUnits * 1.8 + (count - 1) * gap;
    if (raw > maxWidth) {
        const scale = maxWidth / raw;
        unit = 1.8 * scale;
        gap = gap * scale;
    } else {
        unit = (maxWidth - (count - 1) * gap) / totalUnits;
    }
    // Quiet-zone guard marks.
    ops.push(line(x0 - 2, yBase - maxHeight - 2, x0 - 2, yBase + 1.5, muted, 1));
    ops.push(line(x1 + 2, yBase - maxHeight - 2, x1 + 2, yBase + 1.5, muted, 1));
    let x = x0;
    for (let i = 0; i < count; i++) {
        const w = BARCODE_WIDTHS[i] * unit;
        let h = maxHeight * 0.72;
        if (i % 7 === 0) h = maxHeight;
        else if (BARCODE_WIDTHS[i] <= 1) h = maxHeight * 0.52;
        else if (i % 5 === 0) h = maxHeight * 0.84;
        ops.push(rect(x, yBase - h, w, h, { fill: ink }));
        x += w + gap;
    }
    return ops;
}

// Bottom-right 3 x 4 Swiss data block: one prism row over two ink rows.
function dataBlock(
    x0: number,
    y0: number,
    cell: number,
    gap: number,
    ink: DraftColor,
    muted: DraftColor,
    faint: DraftColor
): DraftCanvasOp[] {
    const rows: DraftColor[][] = [
        [PRISM_STOPS[0], PRISM_STOPS[1], PRISM_STOPS[2], PRISM_STOPS[3]],
        [ink, muted, ink, muted],
        [muted, faint, ink, ink],
    ];
    const ops: DraftCanvasOp[] = [];
    for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < rows[r].length; c++) {
            ops.push(rect(x0 + c * (cell + gap), y0 + r * (cell + gap), cell, cell, { fill: rows[r][c] }));
        }
    }
    return ops;
}

// Resolve symbolic colours ("ink", "muted", "hair", "plate") before scaling.
function resolveColor(value: DraftColor, palette: DraftPalette): Color {
    if (value === "ink") return palette.ink;
    if (value === "muted") return palette.muted;
    if (value === "hair") return palette.hair;
    if (value === "plate") return palette.plate;
    return value;
}

function resolveOpColors(ops: DraftCanvasOp[], palette: DraftPalette): CanvasOp[] {
    const out: CanvasOp[] = [];
    for (let i = 0; i < ops.length; i++) {
        const src = ops[i];
        const resolved: { fill?: Color; stroke?: Color; color?: Color } = {};
        if (src.fill) resolved.fill = resolveColor(src.fill, palette);
        if (src.stroke) resolved.stroke = resolveColor(src.stroke, palette);
        if (src.color) resolved.color = resolveColor(src.color, palette);
        const op: CanvasOp = Object.assign({}, src, resolved);
        out.push(op);
    }
    return out;
}

// ── buildProofPlateShapes ───────────────────────────────────────────────────────

/**
 * Build the Printstream proof-sheet plate as CanvasOp[] in the requested pixel size.
 * Design space is 360 x 240; width/height scale all geometry, stroke widths scale by
 * the smaller axis ratio so the plate stays proportionally crisp.
 */
function buildProofPlateShapes(
    width: number,
    height: number,
    dark: boolean,
    hoverX?: number,
    hoverY?: number
): CanvasOp[] {
    const W = Math.max(120, n(width, 360));
    const H = Math.max(80, n(height, 240));
    const sx = W / 360;
    const sy = H / 240;
    const s = Math.min(sx, sy);

    const palette: DraftPalette = dark
        ? { plate: "#111114", ink: "#F4F4F1", muted: "#8A8C97", hair: "#2B2B33" }
        : { plate: "#FAFAF8", ink: "#0B0B0D", muted: "#6E707C", hair: "#D6D6CF" };

    const hx = n(hoverX, 0.5);
    const hy = n(hoverY, 0.5);

    const ops: DraftCanvasOp[] = [];

    // 1. Outer chamfered frame (45-degree top-right notch) + inner hairline.
    ops.push(
        polygon(
            [
                [12, 10],
                [330, 10],
                [348, 28],
                [348, 230],
                [12, 230],
            ],
            { fill: "plate", stroke: "ink", strokeWidth: 1.5, join: "miter" }
        )
    );
    ops.push(
        polygon(
            [
                [17, 15],
                [327.5, 15],
                [343, 30.5],
                [343, 225],
                [17, 225],
            ],
            { stroke: "hair", strokeWidth: 0.75, join: "miter" }
        )
    );
    // Chamfer ruler inside the notch.
    ops.push(line(333, 13.5, 344.5, 25, "muted", 0.75));
    ops.push(circle(336.2, 17.2, 1.1, { fill: PRISM_STOPS[0] }));

    // 2. Four exterior corner registration brackets (prism-coded).
    ops.push(polyline([[3, 11], [3, 3], [11, 3]], PRISM_STOPS[0], 1.6, "miter"));
    ops.push(polyline([[349, 3], [357, 3], [357, 11]], PRISM_STOPS[1], 1.6, "miter"));
    ops.push(polyline([[357, 229], [357, 237], [349, 237]], PRISM_STOPS[2], 1.6, "miter"));
    ops.push(polyline([[11, 237], [3, 237], [3, 229]], PRISM_STOPS[5], 1.6, "miter"));

    // 3. Header proof ticks.
    ops.push.apply(ops, headerTicks("ink"));

    // 4. XXXY monogram: bold XX + outlined X + geometric Y.
    const my = 42;
    const ms = 50;
    const mt = 12;
    ops.push.apply(ops, boldX(34, my, ms, mt));
    ops.push.apply(ops, boldX(88, my, ms, mt));
    ops.push.apply(ops, outlinedX(142, my, ms, mt, "plate"));
    // Y: V arms + stem.
    ops.push(
        polyline(
            [
                [198, my],
                [223, my + 25],
                [248, my],
            ],
            "ink",
            mt,
            "miter"
        )
    );
    ops.push(line(223, my + 21, 223, my + ms, "ink", mt));

    // 5. /// speed slashes + ::: dot matrix under the monogram.
    ops.push.apply(ops, speedSlashes(36, 130, 6.5, 26));
    ops.push.apply(ops, dotMatrix(116, 112, 8));

    // 6. PEARLESCENT_6 4-bar grip stripe (6-stop gradient).
    ops.push.apply(ops, gripStripe(340, 100, [152, 132, 152, 112], 4.2, 3.2));

    // 7. [♥] boxed heart inside four micro-brackets.
    ops.push.apply(ops, boxedHeart(272, 38, 52, 50));

    // 8. Interactive (+) crosshair that subtly tracks (hoverX, hoverY).
    ops.push.apply(ops, crosshair(296, 158, hx, hy, "ink", "hair"));

    // 9. Variable-width telemetry barcode (bottom-left).
    ops.push.apply(ops, telemetryBarcode(34, 252, 214, 34, "ink", "muted"));

    // 10. Bottom-right Swiss data block.
    ops.push.apply(ops, dataBlock(276, 192, 7, 4, "ink", "muted", "hair"));

    return scaleOps(resolveOpColors(ops, palette), sx, sy, s);
}

// ── Scaling ─────────────────────────────────────────────────────────────────────

function scalePoint(point: number[], sx: number, sy: number): Point2D {
    return [point[0] * sx, point[1] * sy];
}

function scaleRadius(value: number | number[], s: number): number | number[] {
    if (typeof value === "number") return value * s;
    if (Array.isArray(value)) {
        return value.map(function (v: number): number {
            return typeof v === "number" ? v * s : v;
        });
    }
    return value;
}

// Scales absolute M/L/C/Q/S/T coordinates in an SVG path string (our plate uses only those).
function scalePathD(d: string, sx: number, sy: number): string {
    let index = 0;
    return String(d).replace(/-?\d+(?:\.\d+)?/g, function (match: string): string {
        const value = parseFloat(match);
        const out = index % 2 === 0 ? value * sx : value * sy;
        index++;
        return String(Math.round(out * 100) / 100);
    });
}

function scaleOps(ops: CanvasOp[], sx: number, sy: number, s: number): CanvasOp[] {
    const out: CanvasOp[] = [];
    for (let i = 0; i < ops.length; i++) {
        const src = ops[i];
        const op: CanvasOp = Object.assign({}, src);
        if (src.from) op.from = scalePoint(src.from, sx, sy);
        if (src.to) op.to = scalePoint(src.to, sx, sy);
        if (src.points) {
            op.points = src.points.map(function (p: number[]): Point2D {
                return scalePoint(p, sx, sy);
            });
        }
        if (src.rect) op.rect = [src.rect[0] * sx, src.rect[1] * sy, src.rect[2] * sx, src.rect[3] * sy];
        if (src.center) op.center = scalePoint(src.center, sx, sy);
        if (src.radius != null) {
            op.radius =
                src.kind === "circle" || src.kind === "arc"
                    ? (src.radius as number) * s
                    : scaleRadius(src.radius, s);
        }
        if (src.width != null) op.width = Math.max(0.5, src.width * s);
        if (src.strokeWidth != null) op.strokeWidth = Math.max(0.5, src.strokeWidth * s);
        if (src.dash) {
            op.dash = src.dash.map(function (v: number): number {
                return v * s;
            });
        }
        if (src.d) op.d = scalePathD(src.d, sx, sy);
        if (src.gradient) {
            const g: CanvasGradient = Object.assign({}, src.gradient);
            if (g.from) g.from = scalePoint(g.from, sx, sy);
            if (g.to) g.to = scalePoint(g.to, sx, sy);
            if (g.center) g.center = scalePoint(g.center, sx, sy);
            if (g.radius != null) g.radius = g.radius * s;
            op.gradient = g;
        }
        out.push(op);
    }
    return out;
}

// ── Overlay corner marks (window.overlay) ──────────────────────────────────────

/**
 * Swiss registration crop mark for one window corner, authored in a 28 x 28 box.
 */
function buildCornerMarkShapes(corner: CornerName, color?: Color): CanvasOp[] {
    const c: Color = color || "#5FE3F0";
    const marks: Record<CornerName, CornerMarkSpec> = {
        tl: {
            main: [[2, 12], [2, 2], [12, 2]],
            ticks: [[[16, 2], [23, 2]], [[2, 16], [2, 23]]],
            dot: [7, 7],
        },
        tr: {
            main: [[26, 12], [26, 2], [16, 2]],
            ticks: [[[12, 2], [5, 2]], [[26, 16], [26, 23]]],
            dot: [21, 7],
        },
        br: {
            main: [[26, 16], [26, 26], [16, 26]],
            ticks: [[[12, 26], [5, 26]], [[26, 12], [26, 5]]],
            dot: [21, 21],
        },
        bl: {
            main: [[2, 16], [2, 26], [12, 26]],
            ticks: [[[16, 26], [23, 26]], [[2, 12], [2, 5]]],
            dot: [7, 21],
        },
    };
    const m = marks[corner] || marks.tl;
    return [
        { kind: "polyline", points: m.main, color: c, width: 1.6, join: "miter", cap: "butt" },
        { kind: "line", from: m.ticks[0][0], to: m.ticks[0][1], color: c, width: 1.6, cap: "butt" },
        { kind: "line", from: m.ticks[1][0], to: m.ticks[1][1], color: c, width: 1.6, cap: "butt" },
        { kind: "circle", center: m.dot, radius: 1.6, fill: c },
    ];
}

// Compact barcode for the sidebar footer: bars fill the (width, height) box.
function buildMiniBarcodeShapes(width: number, height: number, color?: Color): CanvasOp[] {
    const W = Math.max(24, n(width, 90));
    const H = Math.max(8, n(height, 16));
    const c: Color = color || "#0B0B0D";
    const gap = Math.max(1, W / 76);
    const ops: CanvasOp[] = [];
    let x = 1;
    let i = 0;
    while (x < W - 1.5) {
        const w = ((i * 7 + 3) % 4) * 0.5 + 1;
        if (x + w > W - 1) break;
        const tall = i % 5 === 0 || i % 11 === 0;
        const h = tall ? H - 2 : H * 0.66;
        ops.push({ kind: "rect", rect: [x, H - 1 - h, w, h], fill: c });
        x += w + gap;
        i++;
    }
    return ops;
}

// ── Procedural framebuffer: pearlescent interference + dot matrix ───────────────

function hexToRgb(hex: HexColor): RgbTuple {
    const h = String(hex).replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

// 360-entry PEARLESCENT_6 lookup table (wraps stop 5 back to stop 0).
const PRISM_LUT: RgbTuple[] = (function buildPrismLut(): RgbTuple[] {
    const levels = 360;
    const stops = PRISM_STOPS.map(hexToRgb);
    const lut: RgbTuple[] = new Array(levels);
    for (let i = 0; i < levels; i++) {
        const t = (i / levels) * stops.length;
        const a = stops[Math.floor(t) % stops.length];
        const b = stops[(Math.floor(t) + 1) % stops.length];
        const f = t - Math.floor(t);
        lut[i] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
    return lut;
})();

/**
 * Render one frame of the Printstream PEARLESCENT_6 interference + dot-matrix field.
 * Designed for Images.CreateSurface(width, height) + Images.UpdateRgba(...).
 */
function renderInterferenceRgba(width: number, height: number, phase: number, dark: boolean): Uint8Array {
    const w = clamp(Math.floor(n(width, 0)), 0, 2048);
    const h = clamp(Math.floor(n(height, 0)), 0, 2048);
    const bytes = new Uint8Array(w * h * 4);
    if (w === 0 || h === 0) return bytes;

    const ph = n(phase, 0);
    const isDark = !!dark;

    // Base matte colour: void carbon or pearl paper.
    const baseR = isDark ? 11 : 243;
    const baseG = isDark ? 11 : 243;
    const baseB = isDark ? 13 : 239;

    // Dot-matrix grid: about 11 cells across the short axis, alternating rows half a cell.
    const spacing = Math.max(8, Math.round(Math.min(w, h) / 11));
    const halfSp = spacing / 2;
    const dotInkR = isDark ? 244 : 11;
    const dotInkG = isDark ? 244 : 11;
    const dotInkB = isDark ? 241 : 13;
    const dotAlphaBase = isDark ? 0.34 : 0.22;

    const invW = 1 / Math.max(1, w - 1);
    const invH = 1 / Math.max(1, h - 1);
    const sweep = fract(ph * 0.11 + 0.08);
    const sweepB = fract(sweep + 0.42);
    const ringPhase = ph * 1.6;
    let p = 0;

    for (let y = 0; y < h; y++) {
        const fy = y * invH;
        const row = Math.floor(y / spacing);
        const rowShift = row % 2 === 0 ? 0 : halfSp;
        const cellY = (y % spacing) - halfSp;
        const cellY2 = cellY * cellY;

        for (let x = 0; x < w; x++) {
            const fx = x * invW;
            const diag = (fx * 0.92 + fy * 0.58) * 0.6667; // ~0..1 along the sheen direction

            // Thin-film interference: warped prism hue drifting with phase.
            const warp =
                0.085 * Math.sin(fx * 6.4 + fy * 3.1 + ph * 0.9) +
                0.055 * Math.cos(fy * 8.2 - fx * 2.3 - ph * 0.6) +
                0.035 * Math.sin((fx + fy) * 11.0 + ph * 1.3);
            let t = fx * 0.42 + fy * 0.86 + warp * 0.72 + ph * 0.037;
            t -= Math.floor(t);
            const prism = PRISM_LUT[(t * 360) | 0] || PRISM_LUT[0];

            // Sweep band + secondary ridge + circular interference rings.
            const d1 = diag - sweep;
            const band = Math.exp(-(d1 * d1) / 0.0075);
            let d2 = diag - sweepB;
            d2 -= Math.round(d2);
            const ridge = Math.exp(-(d2 * d2) / 0.0016);
            const rings =
                0.5 + 0.5 * Math.sin((fx * fx + fy * fy) * 24.0 - ringPhase + 0.7 * Math.sin(fx * 5.0 + ph * 0.5));
            const sheen = clamp(band * 0.6 + ridge * 0.22 + rings * 0.26, 0, 1);

            // Blend the prism film over the matte base.
            const mix = isDark ? 0.16 + 0.6 * sheen : 0.12 + 0.48 * sheen;
            let r = baseR + (prism[0] - baseR) * mix;
            let g = baseG + (prism[1] - baseG) * mix;
            let b = baseB + (prism[2] - baseB) * mix;

            // Highlight the sweep and modulate gently with the rings.
            const lift = band * (isDark ? 0.2 : 0.09) + ridge * (isDark ? 0.12 : 0.06);
            r += (255 - r) * lift;
            g += (255 - g) * lift;
            b += (255 - b) * lift;
            const shade = 0.9 + 0.1 * rings;
            r *= shade;
            g *= shade;
            b *= shade;

            // Dot matrix. Dot radius pulses slightly with the film so it reads as halftone.
            const cellX = ((x + rowShift) % spacing) - halfSp;
            const dotR = spacing * (0.1 + 0.07 * sheen);
            const dist2 = cellX * cellX + cellY2;
            if (dist2 < dotR * dotR + 1.2) {
                const dist = Math.sqrt(dist2);
                const cov = clamp((dotR - dist) / 0.9 + 0.5, 0, 1);
                if (cov > 0) {
                    const a = dotAlphaBase * cov;
                    r += (dotInkR - r) * a;
                    g += (dotInkG - g) * a;
                    b += (dotInkB - b) * a;
                }
            }

            bytes[p] = r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0;
            bytes[p + 1] = g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0;
            bytes[p + 2] = b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0;
            bytes[p + 3] = 255;
            p += 4;
        }
    }
    return bytes;
}

module.exports = {
    buildProofPlateShapes,
    renderInterferenceRgba,
    buildCornerMarkShapes,
    buildMiniBarcodeShapes,
};
