// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Oil painting: a dark painted contour, shadow underpainting and thick strokes
// that follow each form, lit from the upper left, with broken warm and cool
// colour and impasto highlights. Every stroke is placed from its part's own
// shape, so nothing flickers as it moves.

import { GROUND_Y, type Part, type Vertex } from "./companion-species";
import type { DrawOp, Palette } from "./companion-paint";
import {
  bounds,
  eyeMood,
  mix,
  n,
  noise,
  oval,
  polygon,
  roleColor,
  smoothPath,
  type Context,
  type StylePainter,
} from "./paint-common";

const CANVAS_DARK = "#231a2e";
// The light comes from the upper left.
const LIGHT: readonly [number, number] = [-0.55, -0.83];

type Solid = Extract<Part, { kind: "solid" }>;

type Tones = Readonly<{
  light: string;
  mid: string;
  shadow: string;
  deep: string;
  warm: string;
  cool: string;
  glint: string;
}>;

// Pushes a colour away from its own grey, as oil pigments read richer.
function saturate(hex: string, amount: number): string {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const grey = channels.reduce((sum, value) => sum + value, 0) / 3;
  return `#${channels
    .map((value) =>
      Math.round(Math.min(255, Math.max(0, grey + (value - grey) * amount)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function tones(palette: Palette, part: Pick<Solid, "role">): Tones {
  const base = roleColor(palette, part.role);
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(base.slice(at, at + 2), 16));
  const pale = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255 > 0.8;
  if (pale) {
    // White coats are painted with cream lights and violet shadows.
    return {
      light: mix(base, "#fff0cc", 0.55),
      mid: mix(base, "#cfc0e6", 0.55),
      shadow: mix(base, "#6c5fa8", 0.62),
      deep: "#3a2f5e",
      warm: mix(base, "#e79b5e", 0.55),
      cool: mix(base, "#5d86d8", 0.5),
      glint: "#fffdf2",
    };
  }
  const rich = saturate(base, 1.25);
  return {
    light: mix(rich, "#ffe7a6", 0.45),
    mid: rich,
    shadow: mix(rich, "#3b1f66", 0.45),
    deep: mix(rich, "#190f2e", 0.68),
    warm: mix(rich, "#e8502a", 0.4),
    cool: mix(rich, "#2f7fa6", 0.45),
    glint: mix(rich, "#fff7dc", 0.75),
  };
}

// The same part always gets the same strokes, whatever the draw order.
function signature(part: Solid): number {
  const roles = ["main", "far", "belly", "accent", "accentFar", "dark"];
  return (
    roles.indexOf(part.role) * 19 +
    part.points.length * 7 +
    (part.form === "limb" ? 131 : part.form === "blob" ? 67 : 23) +
    (part.tag === "torso" ? 251 : 0)
  );
}

// A dense polygon along the smoothed outline.
function outline(points: readonly Vertex[], steps = 5): Vertex[] {
  const count = points.length;
  const at = (i: number): Vertex => points[((i % count) + count) % count]!;
  const dense: Vertex[] = [];
  for (let i = 0; i < count; i += 1) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const out = p1.sharp ? 0 : 1 / 6;
    const into = p2.sharp ? 0 : 1 / 6;
    const c1 = { x: p1.x + (p2.x - p0.x) * out, y: p1.y + (p2.y - p0.y) * out };
    const c2 = { x: p2.x - (p3.x - p1.x) * into, y: p2.y - (p3.y - p1.y) * into };
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const u = 1 - t;
      dense.push({
        x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
        y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y,
      });
    }
  }
  return dense;
}

function centre(points: readonly Vertex[]): Vertex {
  const box = bounds(points);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function toward(points: readonly Vertex[], c: Vertex, scale: number): Vertex[] {
  return points.map((point) => ({
    x: c.x + (point.x - c.x) * scale,
    y: c.y + (point.y - c.y) * scale,
  }));
}

// How much a spot faces the light, falling off evenly across the form's box.
function lit(point: Vertex, box: ReturnType<typeof bounds>): number {
  const dx = (point.x - box.x - box.width / 2) / Math.max(0.5, box.width / 2);
  const dy = (point.y - box.y - box.height / 2) / Math.max(0.5, box.height / 2);
  return dx * LIGHT[0] + dy * LIGHT[1];
}

// Strokes of one colour and width are painted together.
class StrokeBatch {
  private readonly batches = new Map<string, { color: string; width: number; alpha: number; paths: string[] }>();

  add(path: string, color: string, width: number, alpha = 1): void {
    const key = `${color}|${width.toFixed(2)}|${alpha}`;
    const batch = this.batches.get(key) ?? { color, width, alpha, paths: [] };
    batch.paths.push(path);
    this.batches.set(key, batch);
  }

  flush(ops: DrawOp[], clip?: string): void {
    for (const { color, width, alpha, paths } of this.batches.values()) {
      ops.push({
        kind: "stroke",
        path: paths.join(" "),
        color,
        width,
        alpha,
        ...(clip === undefined ? {} : { clip }),
      });
    }
    this.batches.clear();
  }
}

// One curved brush mark centred on a point, running along `angle` and bowing
// out toward `bow`.
function mark(at: Vertex, angle: number, length: number, bow: Vertex): string {
  const dx = (Math.cos(angle) * length) / 2;
  const dy = (Math.sin(angle) * length) / 2;
  const bx = bow.x * length * 0.16;
  const by = bow.y * length * 0.16;
  return (
    `M ${n(at.x - dx)} ${n(at.y - dy)} C ${n(at.x - dx / 3 + bx)} ${n(at.y - dy / 3 + by)} ` +
    `${n(at.x + dx / 3 + bx)} ${n(at.y + dy / 3 + by)} ${n(at.x + dx)} ${n(at.y + dy)}`
  );
}

// Colour by how much the spot faces the light, shading in small steps so that a
// squashing form never flips a stroke from light to shadow; a few strokes are
// broken colour.
function pick(tone: Tones, light: number, jitter: number): string {
  if (jitter > 0.9) {
    return jitter > 0.95 ? tone.cool : tone.warm;
  }
  const value = Math.max(-1, Math.min(1, (light + (jitter - 0.45) * 0.4) * 1.5 - 0.15));
  const step = Math.round(value * 4) / 4;
  return step >= 0 ? mix(tone.mid, tone.light, step) : mix(tone.mid, tone.shadow, -step);
}

type Mark = Readonly<{ at: Vertex; angle: number; bow: Vertex; light: number; key: number }>;

// Marks laid over a rounded form in rings, each following its contour. Spots are
// held in the form's own polar coordinates, so they travel and deform with it,
// and their number depends only on the form's outline, never on its size.
function formMarks(
  part: Solid,
  seed: number,
  shade: ReturnType<typeof bounds>,
): Readonly<{ inner: Mark[]; rim: Mark[] }> {
  const dense = outline(part.points);
  const c = centre(part.points);
  const count = dense.length;
  const inner: Mark[] = [];
  const rim: Mark[] = [];
  for (const [ring, radius] of [0.18, 0.5, 0.78, 1].entries()) {
    const marks = Math.max(3, Math.round(part.points.length * radius * 1.7));
    for (let j = 0; j < marks; j += 1) {
      const key = seed + ring * 101 + j * 7;
      const u = (j + noise(key) * 0.6) / marks;
      const index = Math.floor(u * count) % count;
      const edge = dense[index]!;
      const ahead = dense[(index + 2) % count]!;
      const behind = dense[(index - 2 + count) % count]!;
      const r = radius === 1 ? 0.96 + noise(key + 1) * 0.08 : radius + (noise(key + 2) - 0.5) * 0.18;
      const at = { x: c.x + (edge.x - c.x) * r, y: c.y + (edge.y - c.y) * r };
      const outward = Math.hypot(at.x - c.x, at.y - c.y) || 1;
      const mark: Mark = {
        at,
        angle: Math.atan2(ahead.y - behind.y, ahead.x - behind.x) + (noise(key + 3) - 0.5) * 0.55,
        bow: { x: (at.x - c.x) / outward, y: (at.y - c.y) / outward },
        light: lit(at, shade),
        key,
      };
      (radius === 1 ? rim : inner).push(mark);
    }
  }
  return { inner, rim };
}

function paintBlob(
  context: Context,
  part: Solid,
  path: string,
  tone: Tones,
  torso: ReturnType<typeof bounds> | null,
): void {
  const { ops, bold } = context;
  const seed = signature(part);
  const c = centre(part.points);
  const box = bounds(part.points);
  const size = Math.min(box.width, box.height);
  const coarse = bold > 0.6;
  const length = Math.max(1.1, Math.min(3, size * (coarse ? 0.45 : 0.3)));
  const width = Math.max(0.55, Math.min(1.5, size * (coarse ? 0.2 : 0.13)));
  // The torso's lumps share one light, so the body shades as a single form.
  const { inner, rim } = formMarks(part, seed, part.tag === "torso" && torso !== null ? torso : box);
  const body = new StrokeBatch();
  const bristles = new StrokeBatch();
  // Shadow first, so the lit strokes sit on top.
  for (const { at, angle, bow, light, key } of [...inner].sort((a, b) => a.light - b.light)) {
    const d = mark(at, angle, length * (0.8 + noise(key + 4) * 0.5), bow);
    body.add(d, pick(tone, light, noise(key + 5)), width);
    if (!coarse && noise(key + 6) > 0.45) {
      const lift = { x: at.x - bow.x * width * 0.22, y: at.y - bow.y * width * 0.22 };
      bristles.add(mark(lift, angle, length * 0.8, bow), light > 0 ? tone.glint : tone.deep, 0.16, 0.55);
    }
  }
  body.flush(ops, path);
  bristles.flush(ops, path);
  // Rim strokes spill over a rounded contour for a painted, ragged silhouette;
  // pointed shapes keep theirs inside, or the points would sprout crosses.
  const edge = new StrokeBatch();
  for (const { at, angle, bow, light, key } of rim) {
    edge.add(mark(at, angle, length * (0.9 + noise(key + 4) * 0.4), bow), pick(tone, light, noise(key + 5)), width * 0.62);
  }
  edge.flush(ops, part.form === "shape" ? path : undefined);
  if (size >= 3 && part.role !== "far" && part.role !== "accentFar") {
    // Thick paint catches the light on top of the form.
    const at = { x: c.x + LIGHT[0] * box.width * 0.25, y: c.y + LIGHT[1] * box.height * 0.25 };
    const dab = mark(at, -0.55, size * 0.28, { x: LIGHT[0], y: LIGHT[1] });
    const shade = mark({ x: at.x + 0.22, y: at.y + 0.3 }, -0.55, size * 0.28, { x: LIGHT[0], y: LIGHT[1] });
    const thickness = Math.max(0.4, size * 0.085);
    ops.push(
      { kind: "stroke", path: shade, color: tone.deep, width: thickness, alpha: 0.4, clip: path },
      { kind: "stroke", path: dab, color: tone.glint, width: thickness, alpha: 0.95, clip: path },
    );
  }
}

// Along a limb the strokes run with the bone, shaded across it.
function paintLimb(context: Context, part: Solid, path: string, tone: Tones): void {
  const { ops, bold } = context;
  const spine = part.joints ?? part.points;
  if (spine.length < 2) {
    return;
  }
  const seed = signature(part);
  const box = bounds(part.points);
  const radius = Math.max(0.55, Math.min(box.width, box.height) * 0.4);
  const strokes = new StrokeBatch();
  for (let i = 0; i + 1 < spine.length; i += 1) {
    const from = spine[i]!;
    const to = spine[i + 1]!;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    let nx = -Math.sin(angle);
    let ny = Math.cos(angle);
    // The normal that faces the light carries the light strokes.
    if (nx * LIGHT[0] + ny * LIGHT[1] < 0) {
      nx = -nx;
      ny = -ny;
    }
    for (const [k, [offset, light]] of ([[-0.6, -0.6], [0, 0.1], [0.6, 0.8]] as const).entries()) {
      for (let s = 0; s < 2; s += 1) {
        const key = seed + i * 31 + k * 7 + s * 3;
        const u = 0.25 + s * 0.5 + (noise(key) - 0.5) * 0.2;
        const at = {
          x: from.x + (to.x - from.x) * u + nx * offset * radius,
          y: from.y + (to.y - from.y) * u + ny * offset * radius,
        };
        strokes.add(
          mark(at, angle + (noise(key + 1) - 0.5) * 0.3, long * 0.62 + 0.5, { x: nx * offset, y: ny * offset }),
          pick(tone, light, noise(key + 2)),
          radius * (0.75 + bold * 0.2),
        );
      }
    }
  }
  strokes.flush(ops, path);
}

function paintSolid(
  context: Context,
  part: Solid,
  torso: ReturnType<typeof bounds> | null,
): void {
  const { ops, palette, flat, bold } = context;
  const path = smoothPath(part.points);
  const tone = tones(palette, part);
  if (flat) {
    ops.push(
      { kind: "stroke", path, color: tone.deep, width: 1.1 },
      { kind: "fill", path, color: tone.mid },
    );
    return;
  }
  const box = bounds(part.points);
  const near = part.role !== "far" && part.role !== "accentFar";
  if (part.tag !== "torso" && near) {
    ops.push({ kind: "stroke", path, color: tone.deep, width: 0.55 + bold * 0.4, alpha: 0.85 });
  }
  ops.push({ kind: "fill", path, color: near ? tone.shadow : mix(tone.shadow, tone.deep, 0.35) });
  if (Math.max(box.width, box.height) < 2.4) {
    ops.push({ kind: "fill", path: smoothPath(toward(part.points, centre(part.points), 0.7)), color: tone.mid });
  } else if (part.form === "limb") {
    paintLimb(context, part, path, tone);
  } else {
    paintBlob(context, part, path, tone, torso);
  }
}

function paintEye(context: Context, x: number, y: number, radius: number): void {
  const { ops, rig, bold, screen, palette } = context;
  const r = radius * 1.2 * (1 + 0.35 * bold);
  const mood = eyeMood(rig);
  if (mood === "sleep" || mood === "happy" || rig.blink > 0.55) {
    const bend = mood === "happy" ? -r * 1.1 : r * 0.8;
    ops.push({
      kind: "stroke",
      path: `M ${n(x - r)} ${n(y)} C ${n(x - r * 0.4)} ${n(y + bend)} ${n(x + r * 0.4)} ${n(y + bend)} ${n(x + r)} ${n(y)}`,
      color: CANVAS_DARK,
      width: 0.8 + 0.4 * bold,
    });
    return;
  }
  const tall = r * (mood === "wide" ? 1.3 : mood === "focused" ? 0.8 : 1.1) * (1 - rig.blink * 0.7);
  ops.push(
    { kind: "fill", path: oval(x, y, r * 1.3, tall * 1.2), color: CANVAS_DARK },
    { kind: "fill", path: oval(x, y, r * 0.95, tall * 0.92), color: saturate(palette.glow, 1.3) },
    { kind: "fill", path: oval(x + screen.direction * r * 0.08, y, r * 0.5, tall * 0.68), color: CANVAS_DARK },
    // A raised dot of white paint.
    { kind: "fill", path: oval(x + screen.direction * r * 0.38, y - tall * 0.4, r * 0.3, tall * 0.26), color: "#fffdf2" },
  );
}

// The weave of the canvas shows faintly through the paint.
function weave(ops: DrawOp[], clip: string): void {
  const threads: string[] = [];
  for (let i = -28; i <= 58; i += 2.2) {
    threads.push(`M ${n(i)} 0 L ${n(i + 28)} 28 M ${n(i)} 0 L ${n(i - 28)} 28`);
  }
  ops.push({ kind: "stroke", path: threads.join(" "), color: "#fff7e6", width: 0.1, alpha: 0.1, clip });
}

// A contour drawn by hand: each point sits a little off, always the same way.
function rough(part: Solid): Vertex[] {
  const seed = signature(part);
  return part.points.map((point, i) => ({
    ...point,
    x: point.x + (noise(seed * 1.7 + i) - 0.5) * 0.55,
    y: point.y + (noise(seed * 2.3 + i) - 0.5) * 0.55,
  }));
}

function parts(context: Context): void {
  const { ops, palette, scene, bold, flat } = context;
  const silhouette = scene.parts
    .flatMap((part) => (part.kind === "solid" ? [smoothPath(part.points)] : []))
    .join(" ");
  if (!flat) {
    // A heavy, uneven contour round the whole figure; the inner half is painted
    // over.
    const main = tones(palette, { role: "main" });
    const contour = scene.parts
      .flatMap((part) => (part.kind === "solid" ? [smoothPath(rough(part))] : []))
      .join(" ");
    ops.push(
      { kind: "stroke", path: contour, color: main.deep, width: 0.8 + bold * 0.8 },
      { kind: "stroke", path: silhouette, color: main.deep, width: 1 + bold * 0.8 },
      { kind: "fill", path: silhouette, color: main.shadow },
    );
  }
  const torsoPoints = scene.parts.flatMap((part) =>
    part.kind === "solid" && part.tag === "torso" ? part.points : [],
  );
  const torso = torsoPoints.length > 0 ? bounds(torsoPoints) : null;
  for (const part of scene.parts) {
    if (part.kind === "eye") {
      paintEye(context, part.x, part.y, part.r);
    } else if (part.kind === "line") {
      const color = part.role === "dark" ? CANVAS_DARK : tones(palette, part).deep;
      ops.push({
        kind: "stroke",
        path: polygon(part.points, false),
        color,
        width: part.width * (1.4 + bold),
      });
    } else {
      paintSolid(context, part, torso);
    }
  }
  if (!flat && bold <= 0.6) {
    weave(ops, silhouette);
  }
}

// Short horizontal strokes of shadow under the paws.
function backdrop(context: Context): void {
  const { ops, screen } = context;
  for (const [x, y, half, width, alpha] of [
    [14.5, 0.8, 9.5, 1.5, 0.3],
    [12, 1.3, 6, 0.9, 0.38],
    [17, 0.3, 4.5, 0.8, 0.3],
  ] as const) {
    ops.push({
      kind: "stroke",
      path: `M ${n(screen.x(x - half))} ${n(GROUND_Y + y)} C ${n(screen.x(x - half / 3))} ${n(GROUND_Y + y - 0.3)} ${n(screen.x(x + half / 3))} ${n(GROUND_Y + y + 0.3)} ${n(screen.x(x + half))} ${n(GROUND_Y + y)}`,
      color: "#4a3a6e",
      width,
      alpha,
    });
  }
}

function dab(x: number, y: number, angle: number, length: number, color: string, width: number, alpha = 1): DrawOp {
  const dx = (Math.cos(angle) * length) / 2;
  const dy = (Math.sin(angle) * length) / 2;
  return {
    kind: "stroke",
    path: `M ${n(x - dx)} ${n(y - dy)} L ${n(x + dx)} ${n(y + dy)}`,
    color,
    width,
    alpha,
  };
}

function effects(context: Context): void {
  const { ops, palette, rig, scene, screen } = context;
  const tone = tones(palette, { role: "main" });
  const since = Math.min(rig.startedAgo, rig.stoppedAgo);
  if (since < 0.5 && scene.feet.length > 0) {
    // Dabs of paint flick up from the paws.
    const u = since / 0.5;
    for (let i = 0; i < 6; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const angle = -Math.PI / 2 + side * (0.5 + noise(i * 3.1));
      ops.push(
        dab(
          screen.x(14.5 + side * (4 + u * 6 + i)),
          GROUND_Y - Math.sin(u * Math.PI) * (2 + noise(i * 5.7) * 3),
          angle,
          1.8,
          i % 3 === 0 ? tone.light : tone.shadow,
          1,
          1 - u,
        ),
      );
    }
  }
  if (rig.startledAgo < 0.7) {
    const u = rig.startledAgo / 0.7;
    const top = screen.point(scene.crown);
    for (let i = 0; i < 7; i += 1) {
      const angle = -Math.PI + 0.25 + (i / 6) * (Math.PI - 0.5);
      const reach = 4.5 + u * 4;
      ops.push(
        dab(
          top.x + Math.cos(angle) * reach,
          Math.max(1.4, top.y + 4 + Math.sin(angle) * reach * 0.8),
          angle,
          2.4 * (1 - u * 0.4),
          i % 2 === 0 ? "#ffc23d" : "#f0643c",
          0.95,
          1 - u,
        ),
      );
    }
  }
  if (rig.runWeight > 0.35) {
    // Dry-brush streaks trail behind a run.
    for (const [y, length, lane] of [
      [12, 5.5, 0],
      [16.5, 7.5, 1],
      [21, 5, 2],
    ] as const) {
      const slide = ((rig.timeSec * 20 + lane * 2) % 3) - 1.5;
      for (const [offset, color, width] of [
        [0, tone.mid, 0.9],
        [0.75, tone.light, 0.3],
        [-0.65, tone.shadow, 0.35],
      ] as const) {
        ops.push({
          kind: "stroke",
          path: `M ${n(screen.x(6.5 + slide))} ${n(y + offset)} L ${n(screen.x(6.5 + slide - length))} ${n(y + offset + 0.5)}`,
          color,
          width,
          alpha: 0.75 * rig.runWeight,
        });
      }
    }
  }
}

export const OIL_PAINTER: StylePainter = Object.freeze({
  backdrop,
  parts,
  effects,
  labelSurface: (palette: Palette) => mix(palette.belly, "#fff1d2", 0.5),
  labelHalo: "rgba(255,244,220,0.95)",
});
