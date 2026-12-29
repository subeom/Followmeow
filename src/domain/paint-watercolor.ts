// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Watercolor: pigment washes on paper with soft, wandering edges. The whole
// figure wobbles like jelly, its upper parts lagging behind the planted paws.

import type { Rig } from "./companion-motion";
import { GROUND_Y, type Part, type Vertex } from "./companion-species";
import type { DrawOp, Gradient, Palette } from "./companion-paint";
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

const PAPER = "#fbf6ea";
const INK = "#2a2b4a";

type Solid = Extract<Part, { kind: "solid" }>;

// A slow clock: resting washes breathe at 10 frames a second to stay cheap.
function washTime(rig: Rig): number {
  return rig.moveWeight < 0.05 ? Math.floor(rig.timeSec * 10) / 10 : rig.timeSec;
}

export function jellyWarp(point: Vertex, rig: Rig): Vertex {
  const t = washTime(rig);
  const h = Math.min(1.2, Math.max(0, (GROUND_Y - point.y) / 18));
  if (h === 0 || t === 0) {
    return point;
  }
  // Harder stops and starts set the jelly quaking more.
  const drive =
    0.35 +
    Math.min(1.4, Math.abs(rig.dragX) * 0.3 + Math.abs(rig.squash) * 6 + rig.moveWeight * 0.3);
  const wave = t * 8 - h * 2.8;
  const x = point.x + Math.sin(wave) * drive * h * 0.6 + rig.dragX * h * h * 0.45;
  const y = point.y + Math.sin(wave + 1.4) * drive * h * 0.35;
  // The quake must not push ears or tails out of the window.
  return {
    ...point,
    x: Math.min(Math.max(point.x, 29.6), Math.max(Math.min(point.x, 0.4), x)),
    y: Math.max(Math.min(point.y, 1.6), y),
  };
}

// White fur is painted the way watercolorists do it: warm paper light and
// blue-violet shadows.
function pigments(palette: Palette, part: Solid): { wash: string; deep: string; light: string } {
  const color = roleColor(palette, part.role);
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
  const pale = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255 > 0.8;
  return pale
    ? {
        wash: mix(color, "#b4b2ee", 0.55),
        deep: mix(color, "#4b4596", 0.75),
        light: mix(color, "#ffe9c6", 0.55),
      }
    : {
        wash: color,
        deep: mix(color, "#3a1f6e", 0.5),
        light: mix(color, "#ffeab8", 0.45),
      };
}

// The same part always gets the same irregularities, whatever the draw order.
function signature(part: Solid): number {
  const roles = ["main", "far", "belly", "accent", "accentFar", "dark"];
  return (
    roles.indexOf(part.role) * 17 +
    part.points.length * 5 +
    (part.form === "limb" ? 101 : part.form === "blob" ? 57 : 13) +
    (part.tag === "torso" ? 211 : 0)
  );
}

// Extra points on the spline give the wandering brush something to roughen.
function refine(points: readonly Vertex[]): Vertex[] {
  const count = points.length;
  const at = (i: number): Vertex => points[((i % count) + count) % count]!;
  return points.flatMap((point, i) => {
    const [p0, p2, p3] = [at(i - 1), at(i + 1), at(i + 2)];
    if (point.sharp || p2.sharp) {
      return [point];
    }
    return [
      point,
      {
        x: (9 * (point.x + p2.x) - p0.x - p3.x) / 16,
        y: (9 * (point.y + p2.y) - p0.y - p3.y) / 16,
      },
    ];
  });
}

// A slow ripple runs round each outline.
function wander(points: readonly Vertex[], seed: number, t: number, amount: number): Vertex[] {
  return refine(points).map((point, i) => {
    const phase = noise(seed + i * 3.17) * 1.6 + i * 1.3;
    return {
      ...point,
      x:
        point.x +
        ((noise(seed * 1.3 + i) - 0.5) * 0.9 + Math.sin(t * 2.6 + phase) * 0.5) * amount,
      y:
        point.y +
        ((noise(seed * 2.9 + i) - 0.5) * 0.9 + Math.cos(t * 2.2 + phase * 1.3) * 0.5) * amount,
    };
  });
}

function fill(path: string, color: string, alpha = 1, extra: Partial<DrawOp> = {}): DrawOp {
  return { kind: "fill", path, color, alpha, ...extra };
}

function stroke(path: string, color: string, width: number, alpha = 1, extra: Partial<DrawOp> = {}): DrawOp {
  return { kind: "stroke", path, color, width, alpha, ...extra };
}

function washGradient(box: ReturnType<typeof bounds>, light: string, wash: string, deep: string): Gradient {
  return {
    x0: box.x + box.width * 0.3,
    y0: box.y + box.height * 0.15,
    r0: 0,
    x1: box.x + box.width * 0.55,
    y1: box.y + box.height * 0.5,
    r1: Math.max(box.width, box.height) * 0.7,
    stops: [
      [0, light],
      [0.55, wash],
      [1, mix(wash, deep, 0.5)],
    ],
  };
}

type Brush = Readonly<{
  part: Solid;
  path: string;
  seed: number;
}>;

// Small features wander less, or cheeks and mouths dissolve into scribbles.
function looseness(points: readonly Vertex[]): number {
  const box = bounds(points);
  return Math.min(0.85, Math.max(0.15, Math.max(box.width, box.height) / 10));
}

function brushFor(part: Solid, t: number): Brush {
  const seed = signature(part);
  return { part, seed, path: smoothPath(wander(part.points, seed, t, looseness(part.points))) };
}

function paintWash(
  context: Context,
  { part, path, seed }: Brush,
  torso: ReturnType<typeof bounds> | null,
): void {
  const { ops, palette, flat, bold } = context;
  const { wash, deep, light } = pigments(palette, part);
  const own = bounds(part.points);
  // The torso's washes share one light, so they run together as one body.
  const box = part.tag === "torso" && torso !== null ? torso : own;
  const small = Math.max(own.width, own.height) < 3.5;
  ops.push(fill(path, PAPER, 0.95));
  if (flat) {
    ops.push(fill(path, wash, 0.9), stroke(path, deep, 0.9, 0.9));
    return;
  }
  ops.push(
    fill(path, wash, 0.7 + bold * 0.22, {
      gradient: washGradient(box, light, wash, deep),
    }),
  );
  if (!small && bold < 0.8) {
    // Water running back into the paint leaves warm blooms and grain.
    const blooms: string[] = [];
    const grain: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      blooms.push(
        oval(
          own.x + own.width * (0.2 + noise(seed + i * 11) * 0.55),
          own.y + own.height * (0.1 + noise(seed + i * 23) * 0.5),
          own.width * (0.1 + noise(seed + i) * 0.14),
          own.height * (0.08 + noise(seed - i) * 0.12),
        ),
      );
    }
    for (let i = 0; i < 16; i += 1) {
      grain.push(
        oval(
          own.x + noise(seed * 3 + i) * own.width,
          own.y + noise(seed * 5 + i * 7) * own.height,
          0.12 + noise(seed + i * 9) * 0.2,
        ),
      );
    }
    ops.push(
      fill(blooms.join(" "), mix(light, "#ffd6a0", 0.35), 0.55, { clip: path }),
      fill(grain.join(" "), deep, 0.25, { clip: path }),
    );
  }
  // Features inside the figure keep a faint drying line.
  if (part.tag !== "torso" && part.role !== "far" && part.role !== "accentFar") {
    ops.push(stroke(path, deep, 0.3 + bold * 0.35, 0.45 + bold * 0.3));
  }
}

function paintEye(context: Context, x: number, y: number, radius: number): void {
  const { ops, rig, bold, screen } = context;
  const r = radius * 1.15 * (1 + 0.35 * bold);
  const mood = eyeMood(rig);
  ops.push(fill(oval(x, y, r * 1.7, r * 1.5), "#8c9ad8", 0.3));
  if (mood === "sleep" || mood === "happy" || rig.blink > 0.55) {
    const bend = mood === "happy" ? -r * 1.1 : r * 0.8;
    ops.push(
      stroke(
        `M ${n(x - r)} ${n(y)} C ${n(x - r * 0.4)} ${n(y + bend)} ${n(x + r * 0.4)} ${n(y + bend)} ${n(x + r)} ${n(y)}`,
        INK,
        0.55 + 0.4 * bold,
        0.9,
      ),
    );
    return;
  }
  const tall = r * (mood === "wide" ? 1.3 : mood === "focused" ? 0.8 : 1.1) * (1 - rig.blink * 0.7);
  ops.push(
    fill(oval(x, y, r * 0.95, tall), INK, 0.95),
    fill(oval(x + screen.direction * r * 0.32, y - tall * 0.38, r * 0.34, tall * 0.28), PAPER),
  );
}

// Pigment pools and runs out from the underside of the body, and a few flecks
// spatter around it.
function bleed(context: Context, torso: ReturnType<typeof bounds>): void {
  const { ops, palette, rig } = context;
  const t = washTime(rig);
  const color = pigments(palette, { kind: "solid", form: "blob", role: "main", points: [] }).wash;
  for (let i = 0; i < 5; i += 1) {
    const u = (i + 0.5) / 5;
    const swell = 1 + Math.sin(t * 1.4 + i * 2.1) * 0.25;
    ops.push(
      fill(
        oval(
          torso.x + torso.width * (u * 1.2 - 0.1 + (noise(i * 5.3) - 0.5) * 0.2),
          torso.y + torso.height * (0.95 + noise(i * 9.1) * 0.3),
          (1.5 + noise(i * 3.7) * 1.6) * swell,
          (0.9 + noise(i * 1.9) * 1.1) * swell,
        ),
        i % 2 === 0 ? mix(color, "#4f7ad6", 0.35) : mix(color, "#e2769f", 0.5),
        0.45,
        { blur: 1.4 },
      ),
    );
  }
  const flecks = Array.from({ length: 8 }, (_unused, i) =>
    oval(
      torso.x - 3 + noise(i * 13.7) * (torso.width + 6),
      torso.y - 6 + noise(i * 7.9) * (torso.height + 9),
      0.3 + noise(i * 4.1) * 0.35,
    ),
  );
  ops.push(fill(flecks.join(" "), mix(color, "#4b4596", 0.5), 0.6));
}

function parts(context: Context): void {
  const { ops, palette, scene, rig, bold, flat } = context;
  const t = washTime(rig);
  const brushes = scene.parts.map((part) => (part.kind === "solid" ? brushFor(part, t) : null));
  const torsoPoints = scene.parts.flatMap((part) =>
    part.kind === "solid" && part.tag === "torso" ? part.points : [],
  );
  const torso = torsoPoints.length > 0 ? bounds(torsoPoints) : null;
  if (!flat) {
    if (torso !== null) {
      bleed(context, torso);
    }
    // A drying edge around the whole figure, and a second pass laid slightly
    // off-register; the inner halves are painted over.
    const silhouette = brushes.flatMap((brush) => (brush === null ? [] : [brush.path])).join(" ");
    const second = scene.parts
      .flatMap((part) =>
        part.kind === "solid"
          ? [smoothPath(wander(part.points, signature(part) + 7, t, looseness(part.points) * 1.6))]
          : [],
      )
      .join(" ");
    const edge = pigments(palette, { kind: "solid", form: "blob", role: "main", points: [] }).deep;
    ops.push(
      stroke(second, mix(edge, "#5d8ae0", 0.4), 0.55 + bold * 0.3, 0.5),
      stroke(silhouette, edge, 2.2 + bold, 0.22, { blur: 1.4 }),
      stroke(silhouette, edge, 0.75 + bold * 0.8, 0.62 + bold * 0.3),
      fill(silhouette, PAPER, 1),
    );
  }
  scene.parts.forEach((part, index) => {
    if (part.kind === "eye") {
      paintEye(context, part.x, part.y, part.r);
    } else if (part.kind === "line") {
      const color = part.role === "dark" ? INK : mix(roleColor(palette, part.role), INK, 0.35);
      ops.push(stroke(polygon(part.points, false), color, part.width * (1.1 + bold), 0.8));
    } else {
      paintWash(context, brushes[index]!, torso);
    }
  });
}

function backdrop(context: Context): void {
  const { ops, screen } = context;
  ops.push(
    fill(oval(screen.x(14.5), GROUND_Y + 0.7, 9.5, 1.5), "#5f6fa8", 0.22, { blur: 2.2 }),
    fill(oval(screen.x(12.5), GROUND_Y + 1, 5, 0.9), "#6a5a9a", 0.2, { blur: 1.4 }),
  );
}

function droplet(x: number, y: number, r: number, color: string, alpha: number): DrawOp[] {
  const tail = `M ${n(x)} ${n(y - r * 2.2)} C ${n(x + r * 0.5)} ${n(y - r)} ${n(x + r)} ${n(y - r * 0.5)} ${n(x + r)} ${n(y)} C ${n(x + r)} ${n(y + r * 1.3)} ${n(x - r)} ${n(y + r * 1.3)} ${n(x - r)} ${n(y)} C ${n(x - r)} ${n(y - r * 0.5)} ${n(x - r * 0.5)} ${n(y - r)} ${n(x)} ${n(y - r * 2.2)} Z`;
  return [
    fill(tail, color, alpha * 0.85),
    fill(oval(x - r * 0.3, y - r * 0.1, r * 0.25), PAPER, alpha),
  ];
}

function effects(context: Context): void {
  const { ops, palette, rig, scene, screen } = context;
  const color = mix(palette.accent, palette.main, 0.25);
  const since = Math.min(rig.startedAgo, rig.stoppedAgo);
  if (since < 0.6 && scene.feet.length > 0) {
    // Wet paint kicks up from the paws.
    const u = since / 0.6;
    for (let i = 0; i < 7; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const reach = 2 + noise(i * 7.1) * 6;
      ops.push(
        ...droplet(
          screen.x(14.5 + side * (3 + reach * u)),
          GROUND_Y - Math.sin(u * Math.PI) * (2 + noise(i * 3.3) * 4),
          0.55 + noise(i) * 0.55,
          i % 3 === 0 ? mix(color, "#4f7bd8", 0.6) : color,
          1 - u,
        ),
      );
    }
  }
  if (rig.startledAgo < 0.75) {
    const u = rig.startledAgo / 0.75;
    const top = screen.point(scene.crown);
    for (let i = 0; i < 8; i += 1) {
      const angle = -Math.PI + (i / 7) * Math.PI;
      ops.push(
        ...droplet(
          top.x + Math.cos(angle) * (3 + u * 7),
          Math.max(1.5, top.y + 4 + Math.sin(angle) * (3 + u * 5)),
          0.9 * (1 - u * 0.5),
          i % 2 === 0 ? palette.accent : "#5a8ce0",
          1 - u,
        ),
      );
    }
  }
  if (rig.runWeight > 0.35) {
    // Running smears the paint out behind.
    for (const [y, length, offset] of [
      [12, 6, 0],
      [17, 8, 1.3],
      [21.5, 5, 2.6],
    ] as const) {
      const slide = ((rig.timeSec * 22 + offset * 3) % 4) - 2;
      const x = 6 + slide;
      ops.push(
        stroke(
          `M ${n(screen.x(x))} ${n(y)} C ${n(screen.x(x - length * 0.4))} ${n(y - 0.8)} ${n(screen.x(x - length * 0.7))} ${n(y + 0.8)} ${n(screen.x(x - length))} ${n(y)}`,
          mix(palette.main, "#5a62b0", 0.4),
          1.6,
          0.32 * rig.runWeight,
          { blur: 0.8 },
        ),
      );
    }
  }
  // Now and then a resting painting drips from its tail.
  const drip = (rig.timeSec % 6.5) - 5.2;
  if (rig.moveWeight < 0.05 && drip > 0 && drip < 1.3) {
    const tail = screen.point(scene.tail);
    const fall = drip < 0.7 ? 0 : (drip - 0.7) / 0.6;
    const y = tail.y + 1 + (GROUND_Y - tail.y - 1) * fall * fall;
    ops.push(...droplet(tail.x, y, 0.35 + Math.min(0.5, drip) * 0.9, color, 1 - fall * 0.5));
  }
}

export const WATERCOLOR_PAINTER: StylePainter = Object.freeze({
  warp: jellyWarp,
  backdrop,
  parts,
  effects,
  labelSurface: (palette: Palette) => mix(palette.belly, PAPER, 0.6),
  labelHalo: "rgba(251,246,234,0.92)",
});
