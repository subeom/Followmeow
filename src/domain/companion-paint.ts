// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Turns one rigged scene into draw operations for an art style. Styles differ
// in outline geometry, shading, eyes, effects and pose timing, not only colour.

import { LONG_WHITE, type ArtStyle, type RigSpecies } from "./companion-art";
import {
  buildClipboardPropsModel,
  type CatPropsRenderModel,
} from "./cat-props";
import { isDarkCatCoat } from "./cat-render";
import type { ClipboardComedyFrame } from "./clipboard-comedy";
import type { Rig } from "./companion-motion";
import {
  buildScene,
  GROUND_Y,
  type Part,
  type Scene,
  type Vertex,
} from "./companion-species";
import { buildTurnScene } from "./companion-turn";
import {
  bounds,
  eyeMood,
  FIT,
  justStopped,
  mix,
  n,
  ngon,
  noise,
  oval,
  polygon,
  roleColor,
  shifted,
  smoothPath,
  type Context,
  type Screen,
  type StylePainter,
} from "./paint-common";
import { modelCatAsset } from "./model-cat-asset";
import {
  ANIME_HALO_WIDTH,
  blockLine,
  blockOps,
  blockShape,
  circle,
  CLAY_LIP,
  fillCells,
  fitLabel,
  HALO_WIDTH,
  labelFootprint,
  outline,
  PANEL_PAD,
  type Footprint,
  type LabelPlacement,
  type LabelRegion,
  type LabelStabilizer,
} from "./label-fit";
import { OIL_PAINTER } from "./paint-oil";
import { paintModelCat, type ModelCatJob } from "./paint-model-cat";
import { paintPhoto } from "./paint-photo";
import { WATERCOLOR_PAINTER } from "./paint-watercolor";
import type { PhotoScene } from "./photo-scene";

export type Gradient = Readonly<{
  x0: number;
  y0: number;
  r0: number;
  x1: number;
  y1: number;
  r1: number;
  stops: readonly Readonly<[number, string]>[];
}>;

// Path data uses only absolute M, L, C and Z so every rasterizer can read it.
export type DrawOp = Readonly<{
  kind: "fill" | "stroke";
  path: string;
  color: string;
  width?: number;
  alpha?: number;
  gradient?: Gradient;
  clip?: string;
  blur?: number;
}>;

export type Painting = Readonly<{
  ops: readonly DrawOp[];
  // Leading ops that lie on the ground (shadows, floor rings), which stay level
  // while the body tips toward its travel.
  backdrop?: number;
  // A ray-marched layer over the ops, with more ops drawn on top of it.
  raster?: PhotoScene | ModelCatJob;
  overlay?: readonly DrawOp[];
  // Where the 한/A label would like to sit; placeLabel fits it to the body.
  label: Readonly<{ x: number; y: number }>;
  labelSurface: string;
  // An outline behind the label, for styles without their own lettering.
  labelHalo?: string;
  labelHaloWidth?: number;
  // The 한/A label grows a little at small sizes.
  glyphScale: number;
  // The body the label must stay on, and the label's size at full strength.
  labelRegion: LabelRegion;
  labelFootprint: Footprint;
  // The glow of the hologram's chest display behind the label.
  labelPanel?: string;
  // Below this shrink the label is left out rather than drawn as a speck.
  labelMinScale?: number;
  // Set by placeLabel: the shrink, the clip and the chest display.
  labelScale?: number;
  labelClip?: string;
  labelOps?: readonly DrawOp[];
}>;

export type Palette = Readonly<{
  main: string;
  belly: string;
  accent: string;
  dark: string;
  glow: string;
}>;

export const SPECIES_PALETTES: Readonly<Record<RigSpecies, Palette>> = {
  cat: { main: "#f2f3f5", belly: "#ffffff", accent: "#f39ab3", dark: "#34303c", glow: "#f2b32b" },
  fox: { main: "#f08a3c", belly: "#fff0da", accent: "#f7b08a", dark: "#3a2a2a", glow: "#ffa04d" },
  bunny: { main: "#e9e0ea", belly: "#fffaf6", accent: "#f59bb0", dark: "#4a3a48", glow: "#ff7fc4" },
  penguin: { main: "#41567a", belly: "#f7f9fc", accent: "#ffab2e", dark: "#1c2436", glow: "#4fd8ff" },
  owl: { main: "#a9764c", belly: "#f6e3c2", accent: "#f2a93b", dark: "#3b2b22", glow: "#ffd34d" },
  dragon: { main: "#55b877", belly: "#f6eeb0", accent: "#e8673f", dark: "#1f3a2c", glow: "#59ffa6" },
  robot: { main: "#9db4c8", belly: "#eef4f8", accent: "#ff6b5e", dark: "#2b3848", glow: "#38e8ff" },
  ghost: { main: "#dfe6ff", belly: "#f6f8ff", accent: "#ffb3c6", dark: "#323858", glow: "#a7b4ff" },
  jellyfish: { main: "#b99af0", belly: "#efe6ff", accent: "#f08fd2", dark: "#3d2d63", glow: "#d28cff" },
  axolotl: { main: "#ffb3c1", belly: "#ffe3e8", accent: "#f2648c", dark: "#54303c", glow: "#ff6fa8" },
  hummingbird: { main: "#27b6a4", belly: "#effbf2", accent: "#7b6cf0", dark: "#16343a", glow: "#3dffd8" },
};

// A chosen coat colour replaces the natural body colour but keeps the accents.
// The Cat's coat also carries the 한/A colour, so its hologram glow follows it.
export function companionPalette(
  species: RigSpecies,
  coat: string | null,
  artStyle: ArtStyle,
): Palette {
  const natural = SPECIES_PALETTES[species];
  if (coat === null || !/^#[0-9a-f]{6}$/i.test(coat)) {
    return natural;
  }
  const painted = { ...natural, main: coat, belly: mix(coat, "#ffffff", 0.68) };
  if (species !== "cat") {
    return painted;
  }
  const glow = isDarkCatCoat(coat) ? "#38e8ff" : mix(coat, "#22c8ff", 0.55);
  return {
    ...painted,
    belly: mix(coat, "#ffffff", isDarkCatCoat(coat) ? 0.7 : 0.55),
    ...(artStyle === "scifi" ? { glow } : {}),
  };
}

export { FIT };

function screenFor(rig: Rig): Screen {
  const direction = rig.facing < 0 ? -1 : 1;
  const x = (value: number): number => 15 + (value - 15) * direction * FIT;
  const y = (value: number): number => GROUND_Y + (value - GROUND_Y) * FIT;
  return {
    x,
    y,
    point: (point) => ({ ...point, x: x(point.x), y: y(point.y) }),
    direction,
  };
}

// Turning shows three-quarter and front poses rather than squashing the side:
// stop-motion styles step through them, the hologram rotates smoothly.
export function turnYaw(facing: number, artStyle: ArtStyle): number {
  const toward = Math.abs(facing);
  if (toward >= 0.75) {
    return 0;
  }
  if (artStyle === "scifi") {
    return ((1 - toward) * Math.PI) / 2;
  }
  return toward > 0.25 ? Math.PI / 4 : Math.PI / 2;
}

// 1 at the app's default 50% size, 0 from about 110% up: small renders need
// heavier lines, bigger eyes and fewer fine details.
export function boldness(pixelsPerUnit: number): number {
  return Math.min(1, Math.max(0, (2.4 - pixelsPerUnit) / 1.3));
}

function mirrorParts(parts: readonly Part[], screen: Screen): Part[] {
  return parts.map((part) => {
    if (part.kind === "eye") {
      return { ...part, x: screen.x(part.x), y: screen.y(part.y), r: part.r * FIT };
    }
    if (part.kind === "line") {
      return { ...part, points: part.points.map(screen.point) };
    }
    return {
      ...part,
      points: part.points.map(screen.point),
      ...(part.joints === undefined ? {} : { joints: part.joints.map(screen.point) }),
    };
  });
}

// ---------------------------------------------------------------- clay

function clayOutline(part: Part, index: number, tick: number): Vertex[] {
  const points = part.kind === "eye" ? [] : part.points;
  // Every exposure is re-sculpted by hand, so the surface "boils" a little.
  return points.map((point, i) => ({
    x: point.x + (noise(tick * 1.7 + index * 7.3 + i) - 0.5) * 0.34,
    y: point.y + (noise(tick * 2.3 + index * 3.1 + i * 5) - 0.5) * 0.34,
  }));
}

// At small sizes a dark rim around the whole figure, rather than each lump,
// keeps pale clay visible on a light desktop.
function claySilhouette(context: Context, part: Part, index: number): void {
  if (part.kind !== "solid") {
    return;
  }
  const tick = Math.floor(context.rig.timeSec * 12 + 1e-6);
  context.ops.push({
    kind: "stroke",
    path: smoothPath(clayOutline(part, index, tick)),
    color: mix(roleColor(context.palette, part.role), "#1d1420", 0.68),
    width: 0.9 + 0.9 * context.bold,
  });
}

function paintClayPart(context: Context, part: Part, index: number): void {
  const { ops, palette, rig, flat, bold } = context;
  const tick = Math.floor(rig.timeSec * 12 + 1e-6);
  if (part.kind === "eye") {
    const { x, y } = part;
    const r = part.r * 1.08 * (1 + 0.35 * bold);
    const mood = eyeMood(rig);
    const open = mood === "sleep" ? 0 : 1 - rig.blink;
    if (open < 0.35) {
      ops.push({
        kind: "stroke",
        path: `M ${n(x - r)} ${n(y)} C ${n(x - r * 0.4)} ${n(y + r * 0.8)} ${n(x + r * 0.4)} ${n(y + r * 0.8)} ${n(x + r)} ${n(y)}`,
        color: palette.dark,
        width: 0.7 + 0.4 * bold,
      });
      return;
    }
    const size = mood === "wide" ? 1.25 : 1;
    ops.push(
      { kind: "fill", path: oval(x + 0.15, y + 0.25, r * 1.2 * size), color: palette.dark, alpha: 0.28 + 0.4 * bold },
      {
        kind: "fill",
        path: oval(x, y, r * 1.12 * size, r * 1.12 * size * open),
        color: "#fbf7ef",
      },
      {
        kind: "fill",
        path: oval(x + 0.2 * context.screen.direction, y + 0.05, r * (0.72 + 0.1 * bold), r * (0.72 + 0.1 * bold) * open),
        color: "#221d22",
      },
      { kind: "fill", path: oval(x + 0.05, y - r * 0.28 * open, r * 0.24), color: "#ffffff" },
    );
    return;
  }
  const color = roleColor(palette, part.role);
  if (part.kind === "line") {
    const path = polygon(part.points, false);
    // Whiskers stay hairlines; other lines are rolled threads of clay.
    const thread = part.width < 0.3 ? 1.2 : 1.5;
    ops.push({ kind: "stroke", path, color, width: part.width * (thread + bold) });
    return;
  }
  const points = clayOutline(part, index, tick);
  const path = smoothPath(points);
  const box = bounds(points);
  if (flat) {
    ops.push(
      { kind: "stroke", path, color: mix(color, palette.dark, 0.72), width: 1 },
      { kind: "fill", path, color },
    );
    return;
  }
  const radius = Math.max(box.width, box.height);
  if (bold > 0.3 && bold <= 0.5) {
    // A darker lip keeps the soft forms apart when they are only a few pixels.
    ops.push({
      kind: "stroke",
      path,
      color: mix(color, "#1d1420", 0.6),
      width: 0.4 + 0.6 * bold,
    });
  }
  ops.push(
    {
      kind: "fill",
      path: smoothPath(shifted(points, 0.3, 0.55)),
      color: mix(color, "#1d1420", 0.7),
      alpha: 0.34,
      blur: 0.8,
    },
    {
      kind: "fill",
      path,
      color,
      gradient: {
        x0: box.x + box.width * 0.32,
        y0: box.y + box.height * 0.24,
        r0: 0,
        x1: box.x + box.width * 0.5,
        y1: box.y + box.height * 0.5,
        r1: radius * 0.72,
        stops: [
          [0, mix(color, "#fff6e8", 0.36)],
          [0.55, color],
          [1, mix(color, "#3a1d2e", 0.3)],
        ],
      },
    },
  );
  if (radius < 4 || bold > 0.6) {
    return;
  }
  // Thumbed surface: soft dents travel with the part, not with the screen.
  const speckles: string[] = [];
  const dents: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const x = box.x + noise(index * 31 + i) * box.width;
    const y = box.y + noise(index * 17 + i * 3) * box.height;
    (i % 2 === 0 ? speckles : dents).push(oval(x, y, 0.22 + noise(i + index) * 0.2));
  }
  ops.push(
    { kind: "fill", path: speckles.join(" "), color: "#ffffff", alpha: 0.2, clip: path },
    { kind: "fill", path: dents.join(" "), color: "#2a1420", alpha: 0.1, clip: path },
    {
      kind: "fill",
      path: oval(box.x + box.width * 0.34, box.y + box.height * 0.22, box.width * 0.17, box.height * 0.1),
      color: "#ffffff",
      alpha: 0.42,
      blur: 0.9,
      clip: path,
    },
    {
      kind: "stroke",
      path: smoothPath(shifted(points, -0.35, -0.55)),
      color: "#2a1224",
      width: 1,
      alpha: 0.18,
      blur: 0.6,
      clip: path,
    },
  );
}

function clayEffects(context: Context): void {
  const { ops, rig, scene, screen, palette } = context;
  const lump = (x: number, y: number, r: number, color: string): void => {
    ops.push(
      { kind: "fill", path: oval(x + 0.2, y + 0.25, r), color: "#1d1420", alpha: 0.3 },
      { kind: "fill", path: oval(x, y, r), color },
      { kind: "fill", path: oval(x - r * 0.3, y - r * 0.35, r * 0.3), color: "#ffffff", alpha: 0.5 },
    );
  };
  const since = Math.min(rig.startedAgo, rig.stoppedAgo);
  if (since < 0.42 && scene.feet.length > 0) {
    const u = since / 0.42;
    for (let i = 0; i < 4; i += 1) {
      lump(
        screen.x(8 - i * 1.3 - u * 3),
        25.6 - Math.sin(u * Math.PI) * (1.5 + i),
        0.95 * (1 - u * 0.6),
        "#c9a98c",
      );
    }
  }
  if (rig.startledAgo < 0.7) {
    const top = screen.point(scene.crown);
    for (const [dx, dy] of [
      [-4, -0.2],
      [0, -1.6],
      [4, -0.2],
    ] as const) {
      lump(top.x + dx, Math.max(1.2, top.y + dy), 0.9, palette.accent);
    }
  }
}

// ---------------------------------------------------------------- anime

const INK = "#211a2c";

function contactShadow(context: Context, color: string, alpha: number): void {
  const { rig, ops, screen } = context;
  const height = context.scene.feet.length === 0 || context.scene.airborne ? 0.7 : 1;
  const width = (8.5 - rig.squash * -6) * height;
  for (const [scale, strength] of [
    [1.15, 0.45],
    [0.85, 0.7],
  ] as const) {
    ops.push({
      kind: "fill",
      path: oval(screen.x(14.5), GROUND_Y + 0.6, width * scale, 1.25 * scale * height),
      color,
      alpha: alpha * strength,
    });
  }
}

// Below about full size, inking the whole silhouette first and filling on top
// leaves one bold contour instead of a tangle of inner lines.
function inkSilhouette(context: Context, part: Part): void {
  if (part.kind !== "solid") {
    return;
  }
  context.ops.push({
    kind: "stroke",
    path: smoothPath(part.points),
    color: INK,
    width: 1.1 + 0.9 * context.bold,
  });
}

function isTorso(part: Part): boolean {
  return part.kind === "solid" && part.tag === "torso";
}

function paintAnimePart(context: Context, part: Part): void {
  const { ops, palette, flat, screen, bold } = context;
  if (part.kind === "eye") {
    paintAnimeEye(context, part.x, part.y, part.r * 1.3 * (1 + 0.35 * bold));
    return;
  }
  const color = roleColor(palette, part.role);
  if (part.kind === "line") {
    ops.push({
      kind: "stroke",
      path: polygon(part.points, false),
      color: part.role === "dark" ? INK : color,
      width: part.width * (1.15 + 0.6 * bold),
    });
    return;
  }
  const path = smoothPath(part.points);
  const box = bounds(part.points);
  const big = Math.max(box.width, box.height) >= 4;
  const merged = bold > 0.5 && !flat;
  // The torso's silhouette is inked once underneath, so it reads as one body.
  const joined = part.tag === "torso" && !flat;
  if (!merged && !joined) {
    // Brush weight: the same silhouette twice, offset, gives thick-thin ink.
    ops.push({ kind: "stroke", path, color: INK, width: 1.05 });
    if (big) {
      ops.push({
        kind: "stroke",
        path: smoothPath(shifted(part.points, 0.3, 0.35)),
        color: INK,
        width: 0.85,
      });
    }
  } else if (part.form === "limb" && part.role !== "far" && part.role !== "accentFar") {
    // Near limbs keep a fine line so their steps still read over the body.
    ops.push({ kind: "stroke", path, color: INK, width: 0.55 });
  }
  if (flat || part.role === "dark") {
    ops.push({ kind: "fill", path, color });
    return;
  }
  ops.push(
    { kind: "fill", path, color: mix(color, "#56307a", 0.3) },
    {
      kind: "fill",
      path: smoothPath(
        shifted(part.points, -screen.direction * box.width * 0.1, -box.height * 0.2),
      ),
      color,
      clip: path,
    },
  );
  // One highlight on the big round forms; more reads as stripes.
  if (
    big &&
    part.role === "main" &&
    !merged &&
    part.form !== "limb" &&
    Math.min(box.width, box.height) >= 7
  ) {
    const x = box.x + box.width * (screen.direction > 0 ? 0.24 : 0.76);
    const y = box.y + box.height * 0.3;
    ops.push({
      kind: "stroke",
      path: `M ${n(x - 1)} ${n(y + 0.6)} C ${n(x - 0.6)} ${n(y - 0.6)} ${n(x + 0.4)} ${n(y - 1)} ${n(x + 1.3)} ${n(y - 1)}`,
      color: "#ffffff",
      width: 0.6,
      alpha: 0.9,
      clip: path,
    });
  }
}

function paintAnimeEye(context: Context, x: number, y: number, r: number): void {
  const { ops, rig, screen, palette, bold } = context;
  const mood = eyeMood(rig);
  const d = screen.direction;
  const arc = (bend: number): DrawOp => ({
    kind: "stroke",
    path: `M ${n(x - r)} ${n(y)} C ${n(x - r * 0.45)} ${n(y + bend)} ${n(x + r * 0.45)} ${n(y + bend)} ${n(x + r)} ${n(y)}`,
    color: INK,
    width: 0.75 + 0.4 * bold,
  });
  if (mood === "happy") {
    ops.push(arc(-r * 1.2));
    return;
  }
  if (mood === "sleep" || rig.blink > 0.55) {
    ops.push(arc(r * 0.8));
    return;
  }
  if (mood === "wide") {
    ops.push(
      { kind: "fill", path: oval(x, y, r * 1.15, r * 1.35), color: "#ffffff" },
      { kind: "stroke", path: oval(x, y, r * 1.15, r * 1.35), color: INK, width: 0.55 },
      { kind: "fill", path: oval(x, y, r * 0.32), color: INK },
    );
    return;
  }
  const tall = r * 1.3 * (1 - rig.blink * 0.8);
  ops.push(
    { kind: "fill", path: oval(x, y, r * 0.92, tall), color: INK },
    { kind: "fill", path: oval(x, y + tall * 0.38, r * 0.62, tall * 0.48), color: mix(palette.glow, INK, 0.2) },
    { kind: "fill", path: oval(x + d * r * 0.3, y - tall * 0.42, r * 0.4, tall * 0.32), color: "#ffffff" },
    { kind: "fill", path: oval(x - d * r * 0.35, y + tall * 0.45, r * 0.18), color: "#ffffff" },
  );
  // Upper lid: heavy lash line, slanted into a determined look while running.
  // At small sizes the two lids merge into a frown, so only keep that look.
  const slant = mood === "focused" ? r * 0.75 : 0;
  if (bold > 0.5 && slant === 0) {
    return;
  }
  ops.push({
    kind: "stroke",
    path: `M ${n(x - d * r * 1.05)} ${n(y - tall * 0.95 - slant * 0.2)} L ${n(x + d * r * 1.1)} ${n(y - tall * 0.95 + slant)}`,
    color: INK,
    width: 0.65 - 0.2 * bold,
  });
}

function zed(x: number, y: number, size: number, color: string, alpha: number): DrawOp {
  return {
    kind: "stroke",
    path: `M ${n(x)} ${n(y)} L ${n(x + size)} ${n(y)} L ${n(x)} ${n(y + size)} L ${n(x + size)} ${n(y + size)}`,
    color,
    width: 0.55,
    alpha,
  };
}

function animeEffects(context: Context): void {
  const { ops, rig, scene, screen } = context;
  const d = screen.direction;
  const stroke = (path: string, width = 0.55, color = INK, alpha = 1): void => {
    ops.push({ kind: "stroke", path, color, width, alpha });
  };
  const back = (value: number): number => screen.x(value);
  if (rig.runWeight > 0.35) {
    const slide = (rig.timeSec * 26) % 5;
    for (const [y, length] of [
      [11, 4.5],
      [17, 6.5],
      [22.5, 3.5],
    ] as const) {
      const x = 5 - ((slide + y) % 3);
      stroke(`M ${n(back(x))} ${n(y)} L ${n(back(x - length))} ${n(y)}`, 0.5, INK, rig.runWeight * 0.85);
    }
  }
  const puff = Math.min(rig.startedAgo, rig.stoppedAgo);
  if (puff < 0.34) {
    const u = puff / 0.34;
    for (let i = 0; i < 3; i += 1) {
      const x = back(8 - i * 2.4 - u * 3);
      const y = 25.4 - i * 0.7 - u * (1 + i);
      const r = (1.7 - i * 0.3) * (1 - u * 0.5);
      ops.push({ kind: "fill", path: oval(x, y, r), color: "#ffffff", alpha: 1 - u * 0.5 });
      stroke(oval(x, y, r), 0.45, INK, 1 - u * 0.6);
    }
  }
  const top = screen.point(scene.crown);
  if (rig.startledAgo < 0.75) {
    const x = Math.min(27, Math.max(3, top.x + d * 5.5));
    const y = Math.max(0.6, top.y - 2);
    ops.push({
      kind: "fill",
      path: `M ${n(x - 1)} ${n(y)} L ${n(x + 1.3)} ${n(y)} L ${n(x + 0.4)} ${n(y + 4.6)} L ${n(x - 0.5)} ${n(y + 4.6)} Z ${oval(x, y + 6.2, 0.8)}`,
      color: "#ff3d5a",
    });
  }
  if (rig.stoppedAgo > 0.1 && justStopped(rig)) {
    const x = Math.min(28, Math.max(2, top.x - d * 6));
    const y = top.y + 1 + rig.stoppedAgo * 3;
    const drop = `M ${n(x)} ${n(y)} C ${n(x + 1.6)} ${n(y + 2)} ${n(x + 1.2)} ${n(y + 3.4)} ${n(x)} ${n(y + 3.4)} C ${n(x - 1.2)} ${n(y + 3.4)} ${n(x - 1.6)} ${n(y + 2)} ${n(x)} ${n(y)} Z`;
    ops.push({ kind: "fill", path: drop, color: "#8fd8ff" });
    stroke(drop, 0.4);
  }
  if (rig.idleFor > 14) {
    for (let i = 0; i < 2; i += 1) {
      const u = (rig.timeSec * 0.55 + i * 0.5) % 1;
      ops.push(
        zed(
          Math.min(25, Math.max(2, top.x + d * (3 + u * 3))),
          Math.max(0.6, top.y + 3 - u * 5),
          1.3 + u * 1.3,
          INK,
          1 - u,
        ),
      );
    }
  } else if (rig.look > 0.85) {
    const x = Math.min(27, Math.max(3, top.x + d * 6));
    const y = Math.max(3, top.y + 1);
    ops.push({
      kind: "fill",
      path: `M ${n(x)} ${n(y - 2.6)} L ${n(x + 0.55)} ${n(y - 0.55)} L ${n(x + 2.6)} ${n(y)} L ${n(x + 0.55)} ${n(y + 0.55)} L ${n(x)} ${n(y + 2.6)} L ${n(x - 0.55)} ${n(y + 0.55)} L ${n(x - 2.6)} ${n(y)} L ${n(x - 0.55)} ${n(y - 0.55)} Z`,
      color: "#ffc62e",
    });
  }
}

// ---------------------------------------------------------------- sci-fi

const HULL = "#1c2740";

function facets(part: Extract<Part, { kind: "solid" }>): Vertex[] {
  if (part.form !== "blob") {
    return [...part.points];
  }
  return part.points.filter((point, i) => i % 2 === 0 || point.sharp);
}

function paintScifiDisc(
  context: Context,
  part: Extract<Part, { kind: "solid" }>,
): void {
  const { ops, palette, flat, bold } = context;
  const box = bounds(part.points);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const rx = box.width / 2;
  const ry = box.height / 2;
  const rim = ngon(x, y, rx, ry, 10);
  ops.push(
    { kind: "fill", path: rim, color: mix(HULL, palette.glow, 0.45) },
    {
      kind: "stroke",
      path: rim,
      color: palette.glow,
      width: 0.6 + 0.35 * bold,
      ...(flat ? {} : { blur: 0.8 * (1 - bold * 0.7) }),
    },
  );
  if (!flat) {
    ops.push({
      kind: "stroke",
      path: ngon(x, y, rx * 0.72, ry * 0.72, 10),
      color: "#ffffff",
      width: 0.22,
      alpha: 0.6,
    });
  }
}

function paintScifiPart(context: Context, part: Part): void {
  const { ops, palette, rig, flat, bold } = context;
  const glow = palette.glow;
  if (part.kind === "eye") {
    const { x, y } = part;
    const r = part.r * (1 + 0.35 * bold);
    const mood = eyeMood(rig);
    const open = mood === "sleep" ? 0.12 : Math.max(0.12, 1 - rig.blink);
    const w = r * (mood === "wide" ? 1.5 : 1.25);
    const h = r * (mood === "wide" ? 1.2 : mood === "focused" ? 0.55 : 0.75) * open;
    const lens =
      mood === "happy"
        ? `M ${n(x - w)} ${n(y + h * 0.6)} L ${n(x)} ${n(y - h)} L ${n(x + w)} ${n(y + h * 0.6)} L ${n(x + w * 0.5)} ${n(y + h * 0.6)} L ${n(x)} ${n(y)} L ${n(x - w * 0.5)} ${n(y + h * 0.6)} Z`
        : `M ${n(x - w)} ${n(y)} L ${n(x - w * 0.6)} ${n(y - h)} L ${n(x + w * 0.6)} ${n(y - h)} L ${n(x + w)} ${n(y)} L ${n(x + w * 0.6)} ${n(y + h)} L ${n(x - w * 0.6)} ${n(y + h)} Z`;
    ops.push(
      { kind: "fill", path: ngon(x, y, r * 1.55, r * 1.35, 6), color: "#050a14" },
      { kind: "fill", path: lens, color: glow, blur: 1.6 * (1 - bold * 0.6) },
      { kind: "fill", path: ngon(x, y, w * 0.3, h * 0.45, 4), color: "#ffffff", alpha: 0.9 },
    );
    return;
  }
  const lit = part.role === "accent" || part.role === "accentFar";
  if (part.kind === "line") {
    ops.push({
      kind: "stroke",
      path: polygon(part.points, false),
      color: glow,
      width: part.width * (1.2 + bold),
      blur: 0.8 * (1 - bold),
    });
    return;
  }
  // Sci-fi owls are round-headed with ringed lenses; tufts read as cat ears.
  if (part.tag === "tuft") {
    return;
  }
  if (part.tag === "disc") {
    paintScifiDisc(context, part);
    return;
  }
  const points = facets(part);
  const path = polygon(points);
  const box = bounds(points);
  const tint = roleColor(palette, part.role);
  const far = part.role === "far" || part.role === "accentFar";
  // Small holograms need brighter plates to stay solid on a light desktop.
  const plate = lit
    ? mix(tint, glow, 0.35)
    : part.role === "belly"
      ? "#0b1324"
      : mix(HULL, tint, (far ? 0.1 : part.role === "dark" ? 0.3 : 0.24) + bold * 0.14);
  const edge = far ? mix(glow, HULL, 0.45) : glow;
  if (flat) {
    ops.push(
      { kind: "stroke", path, color: edge, width: 0.75 },
      { kind: "fill", path, color: plate },
    );
    return;
  }
  ops.push(
    {
      kind: "fill",
      path,
      color: plate,
      alpha: lit ? 0.78 + bold * 0.18 : 0.96,
      gradient: {
        x0: box.x + box.width * 0.3,
        y0: box.y,
        r0: 0,
        x1: box.x + box.width * 0.5,
        y1: box.y + box.height * 0.6,
        r1: Math.max(box.width, box.height) * 0.75,
        stops: [
          [0, mix(plate, "#ffffff", 0.34)],
          [0.5, plate],
          [1, mix(plate, "#02050c", 0.4)],
        ],
      },
    },
    {
      kind: "stroke",
      path,
      color: edge,
      // Thin limbs keep a finer rim, or small ones fill in solid with glow.
      width:
        (far ? 0.3 : 0.4) + bold * (part.form === "limb" ? 0.12 : 0.3),
      blur: far ? 0 : 0.8 * (1 - bold * 0.7),
    },
  );
  if (bold > 0.5) {
    return;
  }
  if (part.form !== "limb" && box.width > 5 && box.height > 5) {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    ops.push({
      kind: "stroke",
      path: polygon(
        points.map((point) => ({
          x: cx + (point.x - cx) * 0.74,
          y: cy + (point.y - cy) * 0.74,
        })),
      ),
      color: edge,
      width: 0.22,
      alpha: 0.55,
    });
    // A scanning band sweeps the holographic plating.
    const scan = box.y + ((rig.timeSec * 9) % (box.height + 6)) - 3;
    ops.push({
      kind: "fill",
      path: polygon([
        { x: box.x, y: scan },
        { x: box.x + box.width, y: scan },
        { x: box.x + box.width, y: scan + 1 },
        { x: box.x, y: scan + 1 },
      ]),
      color: glow,
      alpha: 0.28,
      clip: path,
    });
  }
  for (const joint of part.joints?.slice(0, -1) ?? []) {
    if (part.form === "limb" && box.height > 2.4 && !lit) {
      ops.push(
        { kind: "fill", path: ngon(joint.x, joint.y, 0.7, 0.7, 6), color: "#060b16" },
        { kind: "fill", path: ngon(joint.x, joint.y, 0.32, 0.32, 6), color: glow },
      );
    }
  }
}

function scifiBase(context: Context): void {
  const { ops, rig, palette, screen, scene } = context;
  const pulse = (rig.timeSec * 0.8) % 1;
  const y = GROUND_Y + 0.4;
  ops.push(
    { kind: "stroke", path: ngon(screen.x(14.5), y, 10, 1.2, 12), color: palette.glow, width: 0.35, alpha: 0.6 },
    {
      kind: "stroke",
      path: ngon(screen.x(14.5), y, 4 + pulse * 7, 0.45 + pulse * 0.85, 12),
      color: palette.glow,
      width: 0.25,
      alpha: 0.7 * (1 - pulse),
    },
  );
  // Running leaves two hologram after-images.
  if (rig.runWeight > 0.35) {
    for (const part of scene.parts) {
      if (part.kind !== "solid" || part.role !== "main" || part.form === "limb") {
        continue;
      }
      for (const [lag, alpha] of [
        [3, 0.42],
        [6, 0.2],
      ] as const) {
        ops.push({
          kind: "stroke",
          path: polygon(shifted(facets(part), -screen.direction * lag, 0)),
          color: palette.glow,
          width: 0.3,
          alpha: alpha * rig.runWeight,
        });
      }
    }
  }
}

function scifiEffects(context: Context): void {
  const { ops, rig, palette, screen, scene } = context;
  const d = screen.direction;
  // No thrust while turned toward the viewer: the raised tail would put the
  // flare across the face.
  if (
    Math.abs(rig.facing) >= 0.75 &&
    (rig.runWeight > 0.35 || (rig.startedAgo < 0.4 && rig.moveWeight > 0.1))
  ) {
    const tail = screen.point(scene.tail);
    const flicker = 0.75 + noise(Math.floor(rig.timeSec * 30)) * 0.5;
    const length = (3 + rig.runWeight * 3.5) * flicker;
    const x = Math.min(28, Math.max(2, tail.x));
    const flame = (size: number, color: string): void => {
      ops.push({
        kind: "fill",
        path: `M ${n(x)} ${n(tail.y - size)} L ${n(x - d * length * size)} ${n(tail.y + 0.4)} L ${n(x)} ${n(tail.y + size)} Z`,
        color,
        blur: 1.8,
        alpha: 0.9,
      });
    };
    flame(1.4, palette.glow);
    flame(0.6, "#ffffff");
  }
  const top = screen.point(scene.crown);
  if (rig.startledAgo < 0.7) {
    const u = rig.startledAgo / 0.7;
    ops.push(
      { kind: "stroke", path: ngon(top.x, top.y + 6, 4 + u * 9, 4 + u * 9, 6), color: "#ff4d6d", width: 0.6, alpha: 1 - u },
      {
        kind: "fill",
        path: ngon(Math.min(27, Math.max(3, top.x + d * 6)), Math.max(1.6, top.y), 1.3, 1.3, 3),
        color: "#ff4d6d",
        blur: 1.2,
      },
    );
  }
  if (rig.idleFor > 14) {
    const u = (rig.timeSec * 0.5) % 1;
    ops.push(zed(Math.min(25, Math.max(2, top.x + d * 5)), Math.max(0.6, top.y + 2 - u * 3), 1.8, palette.glow, 1 - u));
  }
}

// ---------------------------------------------------------------- entry

export type PaintOptions = Readonly<{
  species: RigSpecies;
  artStyle: ArtStyle;
  rig: Rig;
  coat?: string | null;
  // The long-haired Cat's auto coat: that colour as a solid natural coat, with
  // blue eyes and no markings, so it shows the language.
  solidCoat?: boolean;
  // CSS pixels per view-box unit; small renders are drawn bolder.
  pixelsPerUnit?: number;
  // Clipboard comedy props, carried by the Cat.
  clipboard?: ClipboardComedyFrame;
  // Flat mode drops gradients, texture and effects for icon-sized output.
  flat?: boolean;
}>;

// Styles painted from their own files; the others are drawn below.
const PAINTERS: Readonly<Partial<Record<ArtStyle, StylePainter>>> = {
  watercolor: WATERCOLOR_PAINTER,
  oil: OIL_PAINTER,
};

function warpScene(scene: Scene, warp: (point: Vertex) => Vertex): Scene {
  return {
    ...scene,
    parts: scene.parts.map((part) => {
      if (part.kind === "eye") {
        const moved = warp({ x: part.x, y: part.y });
        return { ...part, x: moved.x, y: moved.y };
      }
      const points = part.points.map(warp);
      return part.kind === "solid" && part.joints !== undefined
        ? { ...part, points, joints: part.joints.map(warp) }
        : { ...part, points };
    }),
    label: warp(scene.label),
    crown: warp(scene.crown),
    tail: warp(scene.tail),
    ...(scene.anchors === undefined
      ? {}
      : {
          anchors: {
            mouth: warp(scene.anchors.mouth),
            face: warp(scene.anchors.face),
            saddle: warp(scene.anchors.saddle),
          },
        }),
  };
}

// The 3D model cat's white coat, for its stand-in while loading and in icons.
export const MODEL_CAT_STAND_IN = LONG_WHITE;

export function paintCompanion(options: PaintOptions): Painting {
  const { species, artStyle, clipboard } = options;
  const flat = options.flat ?? false;
  // An overloaded Cat squishes under its parcel.
  const squish = clipboard?.squish ?? 0;
  const rig =
    squish > 0 || (clipboard?.bounce ?? 0) > 0
      ? {
          ...options.rig,
          squash:
            options.rig.squash + squish * 0.18 - (clipboard?.bounce ?? 0) * 0.05,
        }
      : options.rig;
  const bold = flat ? 1 : boldness(options.pixelsPerUnit ?? 3);
  if (artStyle === "model") {
    // The model cat loads on demand and needs WebGL; icons, and the moment
    // before it is ready, use the Realistic cat. It is white unless its coat
    // shows the language.
    const asset = modelCatAsset();
    const dye = options.solidCoat === true ? (options.coat ?? null) : null;
    return asset === null || flat
      ? paintPhoto(species, rig, dye ?? MODEL_CAT_STAND_IN, clipboard, bold, flat, dye !== null)
      : paintModelCat(asset, rig, clipboard, bold, dye);
  }
  if (artStyle === "photo") {
    return paintPhoto(species, rig, options.coat ?? null, clipboard, bold, flat, options.solidCoat === true);
  }
  const palette = companionPalette(species, options.coat ?? null, artStyle);
  const yaw = turnYaw(rig.facing, artStyle);
  const painter = PAINTERS[artStyle];
  const posed =
    yaw > 0 ? buildTurnScene(species, rig, yaw) : buildScene(species, rig);
  const scene =
    painter?.warp === undefined
      ? posed
      : warpScene(posed, (point) => painter.warp!(point, rig));
  const screen = screenFor(rig);
  const parts = mirrorParts(scene.parts, screen);
  const context: Context = {
    ops: [],
    palette,
    rig,
    scene: { ...scene, parts },
    screen,
    flat,
    bold,
  };

  if (!flat) {
    if (painter !== undefined) {
      painter.backdrop(context);
    } else if (artStyle === "clay") {
      contactShadow(context, "#2a1a24", 0.34);
    } else if (artStyle === "anime") {
      contactShadow(context, INK, 0.22);
    } else {
      scifiBase(context);
    }
  }
  // The hologram's floor rings stay level; its running after-images do not.
  const backdrop = artStyle === "scifi" && !flat ? 2 : context.ops.length;
  // Turned toward the viewer, the back and its parcel are behind the head.
  const props =
    clipboard !== undefined && scene.anchors !== undefined
      ? buildClipboardPropsModel(clipboard, {
          mouth: screen.point(scene.anchors.mouth),
          faceBridge: screen.point(scene.anchors.face),
          saddle: screen.point(scene.anchors.saddle),
          facesRight: screen.direction > 0,
          isIdle: rig.moveWeight < 0.5,
        })
      : null;
  if (props !== null && yaw > 0) {
    paintParcel(context, props);
  }
  if (painter !== undefined) {
    painter.parts(context);
  } else {
    if (artStyle === "anime" && bold > 0.5 && !flat) {
      parts.forEach((part) => inkSilhouette(context, part));
    }
    if (artStyle === "clay" && bold > 0.5 && !flat) {
      parts.forEach((part, index) => claySilhouette(context, part, index));
    }
    let torsoInked = false;
    parts.forEach((part, index) => {
      if (artStyle === "clay") {
        paintClayPart(context, part, index);
      } else if (artStyle === "anime") {
        if (!torsoInked && isTorso(part) && bold <= 0.5 && !flat) {
          torsoInked = true;
          parts.filter(isTorso).forEach((torso) => inkSilhouette(context, torso));
        }
        paintAnimePart(context, part);
      } else {
        paintScifiPart(context, part);
      }
    });
  }
  if (!flat) {
    if (painter !== undefined) {
      painter.effects(context);
    } else if (artStyle === "clay") {
      clayEffects(context);
    } else if (artStyle === "anime") {
      animeEffects(context);
    } else {
      scifiEffects(context);
    }
  }

  const label = screen.point(scene.label);
  // Props drawn over the companion; the label keeps clear of them.
  const carried = context.ops.length;
  if (props !== null) {
    if (yaw === 0) {
      paintParcel(context, props);
    }
    paintHeldProps(context, props);
  }
  const glyphScale = 1 + 0.18 * bold;
  return {
    ops: context.ops,
    backdrop,
    label,
    labelSurface:
      painter?.labelSurface(palette) ??
      (artStyle === "scifi" ? "#0b1324" : palette.belly),
    ...(painter === undefined ? {} : { labelHalo: painter.labelHalo }),
    glyphScale,
    labelRegion: partsRegion(parts, context.ops.slice(carried)),
    labelFootprint:
      painter !== undefined
        ? labelFootprint(glyphScale, HALO_WIDTH / 2)
        : artStyle === "anime"
          ? labelFootprint(glyphScale, ANIME_HALO_WIDTH / 2)
          : artStyle === "clay"
            ? labelFootprint(glyphScale, 0, CLAY_LIP)
            : labelFootprint(glyphScale, PANEL_PAD),
    ...(artStyle === "scifi" ? { labelPanel: palette.glow } : {}),
  };
}

// Outlines drawn around the parts over the body.
const COVER_RIM = 0.4;

// What of a leg reads as leg: a limb from its knee down, a paw or talons whole.
// The haunch and the upper leg run into the trunk.
function legCover(part: Extract<Part, { kind: "solid" }>): readonly Vertex[] | null {
  if (part.form === "blob") return null;
  if (part.form === "limb" && (part.joints?.length ?? 0) > 2) return part.points.slice(2, -1);
  return part.points;
}

// The trunk as drawn, clear of whatever is drawn over it: the head, tail, lower
// legs, arms, face and clipboard props. Folded wings and necks run into the
// trunk, so they neither widen it nor keep the label off it.
function partsRegion(parts: readonly Part[], props: readonly DrawOp[]): LabelRegion {
  return (cells) => {
    for (const part of parts) {
      if (part.kind === "eye") {
        blockShape(cells, circle(part.x, part.y, part.r), COVER_RIM);
      } else if (part.kind === "line") {
        blockLine(cells, part.points, part.width);
      } else if (part.tag === "torso" || part.tag === "core") {
        fillCells(cells, outline(part.points), 0);
      } else if (part.tag !== "joined") {
        const cover = part.tag === "leg" ? legCover(part) : part.points;
        if (cover !== null) blockShape(cells, outline(cover), COVER_RIM);
      }
    }
    blockOps(cells, props);
  };
}

// Fits the label, its chest display included, to the companion's body; a
// stabilizer keeps it steady from the rig's frame to frame.
export function placeLabel(painting: Painting, stabilizer?: LabelStabilizer, rig?: Pick<Rig, "timeSec" | "facing">): Painting {
  const { labelRegion: region, label: anchor, labelFootprint: footprint } = painting;
  const at =
    stabilizer === undefined || rig === undefined
      ? fitLabel(region, anchor, footprint)
      : stabilizer.place(region, anchor, footprint, rig.timeSec, Math.abs(rig.facing) < 0.99);
  const speck = at.scale < (painting.labelMinScale ?? 0);
  return {
    ...painting,
    label: { x: at.x, y: at.y },
    labelScale: speck ? 0 : at.scale,
    labelClip: at.clip,
    ...(painting.labelPanel === undefined
      ? {}
      : { labelOps: chestDisplay(at, footprint, painting.labelPanel) }),
  };
}

// The hologram's chest display around the glyph, its corners cut.
function chestDisplay(at: LabelPlacement, footprint: Footprint, glow: string): DrawOp[] {
  const s = at.scale;
  const x = at.x + footprint.dx * s;
  const y = at.y + footprint.dy * s;
  const w = (footprint.halfW - 0.175) * s;
  const h = (footprint.halfH - 0.175) * s;
  const cut = 0.7 * s;
  const path = polygon([
    { x: x - w + cut, y: y - h },
    { x: x + w - cut, y: y - h },
    { x: x + w, y: y - h + cut },
    { x: x + w, y: y + h - cut },
    { x: x + w - cut, y: y + h },
    { x: x - w + cut, y: y + h },
    { x: x - w, y: y + h - cut },
    { x: x - w, y: y - h + cut },
  ]);
  return [
    { kind: "fill", path, color: "#0b1324" },
    { kind: "stroke", path, color: glow, width: 0.35, alpha: 0.85 },
  ];
}

// The Cat's clipboard comedy props, outlined like the classic ones.
function propLayer(
  context: Context,
  opacity: number,
  path: string,
  color: string,
  outlined: boolean,
): void {
  if (path === "" || opacity <= 0) {
    return;
  }
  context.ops.push({ kind: "fill", path, color, alpha: opacity });
  if (outlined) {
    context.ops.push({
      kind: "stroke",
      path,
      color: "#2b3442",
      width: 0.48 + 0.3 * context.bold,
      alpha: opacity,
    });
  }
}

// The load carried on the back.
function paintParcel(context: Context, props: CatPropsRenderModel): void {
  propLayer(context, props.opacity, props.parcelPath, props.parcelFill, true);
  propLayer(context, props.opacity, props.parcelDetailPath, props.parcelDetailFill, false);
}

// What it holds or wears on its face, plus the sweat drop.
function paintHeldProps(context: Context, props: CatPropsRenderModel): void {
  propLayer(context, props.opacity, props.primaryPath, props.primaryFill, true);
  propLayer(context, props.opacity, props.detailPath, props.detailFill, false);
  propLayer(context, props.opacity, props.sweatPath, "#5bc0eb", true);
}

// Clay and anime are exposed "on twos"; servos move in eased detents. Feet stay
// live so planted feet never skate across the desktop.
export class PoseSampler {
  private held: Rig | null = null;
  private heldTick = -1;

  sample(rig: Rig, artStyle: ArtStyle): Rig {
    // Painted and 3D styles move continuously rather than holding drawings.
    if (PAINTERS[artStyle] !== undefined || artStyle === "photo" || artStyle === "model") {
      return rig;
    }
    if (artStyle === "scifi") {
      const quarter = rig.phase * 4;
      const within = Math.min(1, (quarter % 1) * 1.35);
      return {
        ...rig,
        phase: (Math.floor(quarter) + within * within * (3 - 2 * within)) / 4,
      };
    }
    const tick = Math.floor(rig.timeSec * 12 + 1e-6);
    if (this.held === null || tick !== this.heldTick) {
      this.heldTick = tick;
      this.held =
        artStyle === "anime"
          ? {
              ...rig,
              // Linger on the key poses, snap between them.
              phase: (rig.phase - Math.sin(rig.phase * Math.PI * 8) * 0.028 + 1) % 1,
            }
          : rig;
    }
    return {
      ...this.held,
      duty: rig.duty,
      feet: rig.feet,
    };
  }
}
