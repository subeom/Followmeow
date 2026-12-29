// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Geometry, colour and acting helpers shared by the art style painters.

import type { Rig } from "./companion-motion";
import type { Role, Scene, Vertex } from "./companion-species";
import type { DrawOp, Palette } from "./companion-paint";

// An art style painted from its own file, in screen space.
export type StylePainter = Readonly<{
  // Deforms rig-space points before painting, e.g. jelly follow-through.
  warp?: (point: Vertex, rig: Rig) => Vertex;
  // Contact shadow and anything else behind the companion.
  backdrop: (context: Context) => void;
  parts: (context: Context) => void;
  effects: (context: Context) => void;
  // The surface under the 한/A label, and an outline colour that lifts it.
  labelSurface: (palette: Palette) => string;
  labelHalo: string;
}>;

export type Screen = Readonly<{
  x: (value: number) => number;
  y: (value: number) => number;
  point: (point: Vertex) => Vertex;
  direction: 1 | -1;
}>;

export type Context = Readonly<{
  ops: DrawOp[];
  palette: Palette;
  rig: Rig;
  // Parts are already mirrored into screen space.
  scene: Scene;
  screen: Screen;
  flat: boolean;
  bold: number;
}>;

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
}

export function mix(from: string, to: string, amount: number): string {
  const a = rgb(from);
  const b = rgb(to);
  return `#${a
    .map((channel, i) =>
      Math.round(channel + (b[i]! - channel) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// Leaves headroom for stretch and follow-through, anchored on the ground.
export const FIT = 0.92;

export function n(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

export function smoothPath(points: readonly Vertex[]): string {
  const count = points.length;
  const at = (i: number): Vertex => points[((i % count) + count) % count]!;
  let path = `M ${n(at(0).x)} ${n(at(0).y)}`;
  for (let i = 0; i < count; i += 1) {
    const [before, from, to, after] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const out = from.sharp ? 0 : 1 / 6;
    const into = to.sharp ? 0 : 1 / 6;
    path +=
      ` C ${n(from.x + (to.x - before.x) * out)} ${n(from.y + (to.y - before.y) * out)}` +
      ` ${n(to.x - (after.x - from.x) * into)} ${n(to.y - (after.y - from.y) * into)}` +
      ` ${n(to.x)} ${n(to.y)}`;
  }
  return `${path} Z`;
}

export function polygon(points: readonly Vertex[], closed = true): string {
  return `${points
    .map((point, i) => `${i === 0 ? "M" : "L"} ${n(point.x)} ${n(point.y)}`)
    .join(" ")}${closed ? " Z" : ""}`;
}

export function oval(cx: number, cy: number, rx: number, ry = rx): string {
  const k = 0.5523;
  const p = (x: number, y: number): string => `${n(cx + x * rx)} ${n(cy + y * ry)}`;
  return (
    `M ${p(1, 0)} C ${p(1, k)} ${p(k, 1)} ${p(0, 1)}` +
    ` C ${p(-k, 1)} ${p(-1, k)} ${p(-1, 0)}` +
    ` C ${p(-1, -k)} ${p(-k, -1)} ${p(0, -1)}` +
    ` C ${p(k, -1)} ${p(1, -k)} ${p(1, 0)} Z`
  );
}

export function ngon(cx: number, cy: number, rx: number, ry: number, sides: number): string {
  return polygon(
    Array.from({ length: sides }, (_unused, i) => ({
      x: cx + Math.cos(((i + 0.5) / sides) * Math.PI * 2) * rx,
      y: cy + Math.sin(((i + 0.5) / sides) * Math.PI * 2) * ry,
    })),
  );
}

export function noise(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

export function bounds(points: readonly Vertex[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function shifted(points: readonly Vertex[], dx: number, dy: number): Vertex[] {
  return points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy }));
}

export function roleColor(palette: Palette, role: Role): string {
  switch (role) {
    case "main":
      return palette.main;
    case "far":
      return mix(palette.main, palette.dark, 0.3);
    case "belly":
      return palette.belly;
    case "accent":
      return palette.accent;
    case "accentFar":
      return mix(palette.accent, palette.dark, 0.3);
    case "dark":
      return palette.dark;
  }
}

export type EyeMood = "open" | "wide" | "happy" | "focused" | "sleep";

// The relieved "just arrived" beat ends as soon as the companion moves again.
export function justStopped(rig: Rig): boolean {
  return rig.stoppedAgo < 0.9 && rig.moveWeight < 0.5;
}

export function eyeMood(rig: Rig): EyeMood {
  if (rig.startledAgo < 0.6) {
    return "wide";
  }
  if (rig.idleFor > 14) {
    return "sleep";
  }
  if (justStopped(rig)) {
    return "happy";
  }
  return rig.runWeight > 0.6 ? "focused" : "open";
}
