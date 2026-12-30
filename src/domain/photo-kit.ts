// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Shared vocabulary for the realistic style's 3D models: shapes, surfaces,
// colours and the little geometry the builders need. Units are view-box units,
// x forward, y down and z toward the viewer.

import type { Transform, Vertex } from "./companion-parts";
import { mix } from "./paint-common";

export type Vec3 = readonly [number, number, number];

// The most primitives the ray marcher takes per model.
export const MAX_PRIMS = 64;

// How a surface catches light.
export const SURFACE = {
  fur: 0,
  feather: 1,
  scale: 2,
  skin: 3,
  keratin: 4,
  metal: 5,
  gel: 6,
  glow: 7,
  eye: 8,
  matte: 9,
} as const;

// Index into PhotoColors.
export const SLOT = {
  coat: 0,
  pale: 1,
  stripe: 2,
  accent: 3,
  dark: 4,
  pink: 5,
  iris: 6,
} as const;

export const MARKS = {
  none: 0,
  tabbyTorso: 1,
  tabbyLimb: 2,
  tabbyTail: 3,
  tabbyHead: 4,
  // Pale underneath.
  countershade: 5,
  // Dark stockings down to the paws.
  socks: 6,
  // Pale toward the end of the tail.
  tailTip: 7,
  featherBars: 8,
  // Pale front, as on a penguin.
  paleFront: 9,
  plates: 10,
  seams: 11,
  speckles: 12,
  foxFace: 13,
  owlDisc: 14,
  iridescent: 15,
  // A moon jelly's four-leaf organs, seen through the bell.
  gonads: 16,
} as const;

export const SHAPE = {
  cone: 0,
  // Flattened toward the side axis, the head's forward axis or vertically.
  flatSide: 1,
  flatHead: 2,
  flatUp: 3,
  // a: centre, b: half extents, ra: corner radius, rb: roll in the side view.
  box: 4,
  // a: centre, ra/rb: horizontal and vertical radius, b[1]: the rim's height.
  dome: 5,
  // A thin triangle a, b, c with rounded edges of radius ra, for membranes.
  sheet: 6,
} as const;

export type PhotoPrimitive = Readonly<{
  a: Vec3;
  b: Vec3;
  ra: number;
  rb: number;
  // Smooth-union radius; zero keeps a crisp edge.
  blend: number;
  surface: number;
  slot: number;
  marks: number;
  shape: number;
  // Squash factor of the flattened shapes.
  flat: number;
  // The third corner of a sheet.
  c?: Vec3;
  // Length of long hair growing on the surface, drawn as strands.
  fur?: number;
  // Which way that hair lies (from the nose on the head), else along a to b.
  flow?: Vec3 | "nose";
  // How far the hair's tips lag, in hair lengths.
  sway?: Vec3;
  // Body and leg marks for fitting the 한/A label; the ray marcher ignores them.
  // Joined parts (upper legs, folded wings, necks) run into the trunk.
  core?: boolean;
  leg?: boolean;
  joined?: boolean;
}>;

export type PhotoEye = Readonly<{
  centre: Vec3;
  radius: number;
  forward: Vec3;
  up: Vec3;
  // 1 wide open, 0 shut.
  open: number;
  // Positive: width of a vertical slit. Negative: radius of a round pupil.
  pupil: number;
}>;

// coat, pale, stripe, accent, dark, pink, iris
export type PhotoColors = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export type Shadow = Readonly<{ x: number; width: number }>;

export type PhotoModel = Readonly<{
  prims: readonly PhotoPrimitive[];
  eyes: readonly PhotoEye[];
  whiskers: readonly (readonly Vec3[])[];
  // Lines of the mouth, each a start, control point and end.
  mouth?: readonly (readonly Vec3[])[];
  head: Readonly<{ origin: Vec3; forward: Vec3; up: Vec3 }>;
  hip: Vec3;
  tailBase: Vec3;
  colors: PhotoColors;
  // Length of the hair tips around the outline.
  fuzz: number;
  label: Vec3;
  // The colour under the label, to keep it readable.
  under: string;
  // Opacity of translucent gel surfaces.
  gel: number;
  // A white coat shades its outline softly, so it reads on light backgrounds.
  edge?: number;
  // The long-haired Cat's eyes: blue, soft-lidded, with a rounded pupil.
  softEyes?: boolean;
  // How much more it is shaded when drawn small.
  shade?: number;
  // The nose, where the hair of the head grows away from.
  muzzle?: Vec3;
  anchors?: Readonly<{ mouth: Vec3; face: Vec3; saddle: Vec3 }>;
  shadow: Shadow;
  // Motion-blurred parts, such as beating wings, painted flat and translucent.
  blurs?: readonly PhotoBlur[];
}>;

export type PhotoBlur = Readonly<{
  points: readonly Vec3[];
  color: string;
  alpha: number;
  // A crisp leading edge for the newest pose.
  edge?: string;
}>;

// A natural palette, or a chosen coat muted and given a paler underside.
export function naturalColors(tint: string | null, natural: PhotoColors): PhotoColors {
  if (tint === null) {
    return natural;
  }
  const coat = mix(tint, "#6e675f", 0.22);
  return [coat, mix(tint, "#f7f2ea", 0.7), mix(coat, "#241c18", 0.45), ...(natural.slice(3) as [
    string,
    string,
    string,
    string,
  ])];
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(scale(a, 1 - t), scale(b, t));
export const mixNumber = (a: number, b: number, t: number): number => a + (b - a) * t;
export const unit = (a: Vec3): Vec3 => scale(a, 1 / (Math.hypot(...a) || 1));

// A point moved by a 2D body transform, kept at its own depth.
export function place(t: Transform, x: number, y: number, z = 0): Vec3 {
  const moved: Vertex = t(x, y);
  return [moved.x, moved.y, z];
}

// The knee or elbow of a two-segment leg, bending forward (+1) or back (-1).
export function joint(
  root: Vec3,
  end: Vec3,
  upper: number,
  lower: number,
  bend: 1 | -1,
): Vec3 {
  const dx = end[0] - root[0];
  const dy = end[1] - root[1];
  const distance = Math.hypot(dx, dy) || 0.001;
  const reach = Math.min(distance, upper + lower - 0.001);
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const ux = dx / distance;
  const uy = dy / distance;
  const side = -uy * bend >= 0 ? 1 : -1;
  return [
    root[0] + ux * along - uy * out * side,
    root[1] + uy * along + ux * out * side,
    (root[2] + end[2]) / 2,
  ];
}

export type Frame = Readonly<{ origin: Vec3; forward: Vec3; up: Vec3; right: Vec3 }>;

// A head turned toward the viewer (yaw) and tipped nose-down (pitch).
export function frame(origin: Vec3, yaw: number, pitch: number): Frame {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return {
    origin,
    forward: [cy * cp, sp, sy * cp],
    up: [cy * sp, -cp, sy * sp],
    right: [-sy, 0, cy],
  };
}

export function inFrame(f: Frame, forward: number, up: number, right: number): Vec3 {
  return add(
    f.origin,
    add(scale(f.forward, forward), add(scale(f.up, up), scale(f.right, right))),
  );
}

type Look = Readonly<{
  blend?: number;
  surface?: number;
  slot?: number;
  marks?: number;
  core?: boolean;
  leg?: boolean;
  joined?: boolean;
  fur?: number;
  flow?: Vec3 | "nose";
}>;

export function cone(
  a: Vec3,
  b: Vec3,
  ra: number,
  rb: number,
  look: Look = {},
): PhotoPrimitive {
  return {
    a,
    b,
    ra,
    rb,
    blend: look.blend ?? 0,
    surface: look.surface ?? SURFACE.fur,
    slot: look.slot ?? SLOT.coat,
    marks: look.marks ?? MARKS.none,
    shape: SHAPE.cone,
    flat: 1,
    ...(look.core === true ? { core: true } : {}),
    ...(look.leg === true ? { leg: true } : {}),
    ...(look.joined === true ? { joined: true } : {}),
    ...(look.fur !== undefined && look.fur > 0 ? { fur: look.fur } : {}),
    ...(look.flow !== undefined ? { flow: look.flow } : {}),
  };
}

export const ball = (at: Vec3, r: number, look: Look = {}): PhotoPrimitive =>
  cone(at, at, r, r, look);

export function flattened(
  prim: PhotoPrimitive,
  shape: number,
  flat: number,
): PhotoPrimitive {
  return { ...prim, shape, flat };
}

export function box(
  centre: Vec3,
  half: Vec3,
  corner: number,
  roll: number,
  look: Look = {},
): PhotoPrimitive {
  return { ...cone(centre, half, corner, roll, look), shape: SHAPE.box };
}

export function dome(
  centre: Vec3,
  across: number,
  tall: number,
  rim: number,
  look: Look = {},
): PhotoPrimitive {
  return { ...cone(centre, [0, rim, 0], across, tall, look), shape: SHAPE.dome };
}

// Digitigrade legs: the elbow bends back, the knee forward.
export function foreLeg(
  shoulder: Vec3,
  paw: Vec3,
  lifted: number,
  bulk: number,
  bones: readonly [number, number],
  look: Look,
  pawLook: Look,
): PhotoPrimitive[] {
  // A lifted forepaw curls back under the wrist.
  const wrist = add(paw, [-0.15 - 0.5 * lifted, -1.3 + 0.2 * lifted, 0]);
  const toe = add(paw, [-0.55 * lifted, -0.1 * lifted, 0]);
  const elbow = joint(shoulder, wrist, bones[0], bones[1], -1);
  return asLimb([
    cone(shoulder, elbow, 1.75 * bulk, 1.15 * bulk, { ...look, blend: 1 }),
    cone(elbow, wrist, 1.08 * bulk, 0.76 * bulk, { ...look, blend: 0.45 }),
    cone(wrist, toe, 0.76 * bulk, 0.78 * bulk, { ...look, blend: 0.35 }),
    cone(
      add(toe, [-0.15, 0, 0]),
      add(toe, [0.7, 0.08 + lifted * 0.45, 0]),
      0.84 * bulk,
      0.76 * bulk,
      { ...pawLook, blend: 0.25 },
    ),
  ]);
}

// The first segment runs into the trunk; the rest is leg.
const asLimb = (prims: PhotoPrimitive[]): PhotoPrimitive[] =>
  prims.map((prim, i) => (i === 0 ? { ...prim, joined: true } : { ...prim, leg: true }));

export function hindLeg(
  hip: Vec3,
  paw: Vec3,
  knee: Vec3,
  hock: Vec3,
  lifted: number,
  bulk: number,
  thigh: number,
  look: Look,
  pawLook: Look,
): PhotoPrimitive[] {
  return asLimb([
    cone(hip, knee, thigh, 1.3 * bulk, { ...look, blend: 1.1 }),
    cone(knee, hock, 1.18 * bulk, 0.74 * bulk, { ...look, blend: 0.45 }),
    cone(hock, paw, 0.7 * bulk, 0.72 * bulk, { ...look, blend: 0.35 }),
    cone(
      add(paw, [-0.15, 0.03, 0]),
      add(paw, [0.68, 0.1 + lifted * 0.45, 0]),
      0.82 * bulk,
      0.74 * bulk,
      { ...pawLook, blend: 0.25 },
    ),
  ]);
}

export function sheet(
  a: Vec3,
  b: Vec3,
  c: Vec3,
  thickness: number,
  look: Look = {},
): PhotoPrimitive {
  return { ...cone(a, b, thickness, thickness, look), shape: SHAPE.sheet, c };
}

// Shared head acting: blinks, the pleased squint after arriving, sleep and the
// wide eyes of a fright.
export function eyeOpen(
  blink: number,
  happy: boolean,
  sleeping: boolean,
  wide: boolean,
): number {
  if (wide) return 1.15;
  if (sleeping) return 0;
  return Math.max(0, 1 - blink) * (happy ? 0.45 : 1);
}

export function pair(
  head: Frame,
  forward: number,
  up: number,
  apart: number,
  eye: Readonly<{ radius: number; open: number; pupil: number; outward?: number }>,
): PhotoEye[] {
  return ([-1, 1] as const).map((side) => ({
    centre: inFrame(head, forward, up, side * apart),
    radius: eye.radius,
    forward: unit(add(head.forward, scale(head.right, side * (eye.outward ?? 0.3)))),
    up: head.up,
    open: eye.open,
    pupil: eye.pupil,
  }));
}

export const eyeBalls = (eyes: readonly PhotoEye[]): PhotoPrimitive[] =>
  eyes.map((eye) => ball(eye.centre, eye.radius, { surface: SURFACE.eye }));
