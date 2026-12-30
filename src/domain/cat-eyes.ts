// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The white cats' eyes, proportioned from photographs of white long-haired,
// blue-eyed cats: almond openings with the outer corner higher, the upper lid
// over the top of the iris and a tear line toward the nose. The 3D cat's sit in
// sockets the build tool closed, the Realistic cat's are painted on its face;
// both shaders mirror lids().

import type { ModelCatAsset } from "./model-cat-asset";

export type EyeShape = Readonly<{
  // Corner to corner, over the face's width at eye level.
  width: number;
  // Opening height over width.
  ratio: number;
  // Degrees the corner line rises to the outer corner, seen head-on.
  tilt: number;
  // Share of the iris under the upper lid.
  cover: number;
}>;

export const EYE_SHAPE: EyeShape = Object.freeze({ width: 0.189, ratio: 0.58, tilt: 25, cover: 0.22 });

// The iris's radius, in half-widths of the opening.
export const IRIS_RADIUS = 0.8;

// How high the iris's centre sits above the corner line, in half-widths.
export function irisHeight(shape: EyeShape): number {
  return 1.08 * shape.ratio + 2 * IRIS_RADIUS * shape.cover - IRIS_RADIUS;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// The upper and lower lid margins at x (-1 the inner corner, +1 the outer), in
// half-widths above the corner line; open is 1 relaxed, 0 closed, over 1 wide.
export function lids(x: number, shape: EyeShape, open: number): [number, number] {
  const arc = Math.max(0, 1 - x * x);
  const height = 2 * shape.ratio;
  const top = 0.54 * height * arc ** 0.75 * (1 - 0.15 * x);
  const bottom = -0.46 * height * arc ** 0.85 * (1 + 0.15 * x);
  const shut = -0.22 * arc;
  const relaxed = Math.min(1, Math.max(0, open));
  const wide = Math.max(0, open - 1) * arc;
  // Squinting, the opening rides up so the upper lid stays domed: a slanted
  // eye under a straight lid would glare.
  const lift = 0.9 * relaxed * (1 - relaxed) * arc;
  return [mix(shut, top, relaxed) + lift + 0.6 * wide, mix(shut, bottom, Math.min(1, 1.35 * relaxed)) + lift - 0.3 * wide];
}

export type Vec3 = readonly [number, number, number];

export type EyeFrame = Readonly<{
  centre: Vec3; // the middle of the opening
  right: Vec3; // along the corner line, toward the outer corner
  up: Vec3;
  front: Vec3;
  half: number; // half the length of the corner line
}>;

// The 3D cat's face width at eye level, half the distance between its eye
// centres, how far the eyes sit above and forward of the artist's and how far
// each faces outward, in model units and radians; the build tool closes the
// sockets round the same centres.
const FACE_WIDTH = 0.129;
const APART = 0.025;
const RAISE = 0.002;
const FORWARD = 0.002;
const OUTWARD = (20 * Math.PI) / 180;
// The bulging socket shows the eye wider head-on than its corner line, and the
// camera looks down on the curve of the face, which adds to the slant.
const SEEN_WIDER = 1.06;
const SEEN_SLANT = 4;

// The eye frames of the 3D cat in its rest pose, the cat's right (+z) eye first.
export function eyeFrames(eyes: ModelCatAsset["eyes"], shape: EyeShape): [EyeFrame, EyeFrame] {
  const frame = ([x, y, , r]: ModelCatAsset["eyes"][number], side: number): EyeFrame => {
    const front: Vec3 = [Math.cos(OUTWARD), 0, side * Math.sin(OUTWARD)];
    const lateral = [-Math.sin(OUTWARD), 0, side * Math.cos(OUTWARD)];
    const tilt = Math.atan(Math.tan(((shape.tilt - SEEN_SLANT) * Math.PI) / 180) * Math.cos(OUTWARD));
    const along = (turn: number, rise: number): Vec3 =>
      lateral.map((c, k) => c * turn + (k === 1 ? rise : 0)) as unknown as Vec3;
    // Seen head-on the corner line is shortened by the outward turn.
    const half = (shape.width * FACE_WIDTH) / (2 * SEEN_WIDER * Math.hypot(Math.cos(tilt) * Math.cos(OUTWARD), Math.sin(tilt)));
    return {
      centre: [x + r * Math.cos(OUTWARD) - 0.001 + FORWARD, y + RAISE, side * APART],
      right: along(Math.cos(tilt), Math.sin(tilt)),
      up: along(-Math.sin(tilt), Math.cos(tilt)),
      front,
      half,
    };
  };
  return [frame(eyes[0]!, 1), frame(eyes[1]!, -1)];
}

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

// How far a rest-pose point lies outside an eye's opening, in half-widths;
// negative inside it, and endless behind the eye.
export function opening(p: readonly number[], frame: EyeFrame, shape: EyeShape, open = 1): number {
  const d = p.map((c, k) => c - frame.centre[k]!);
  if (dot(d, frame.front) < -0.012) return Infinity;
  const x = dot(d, frame.right) / frame.half;
  const y = dot(d, frame.up) / frame.half;
  const [top, bottom] = lids(Math.min(1, Math.max(-1, x)), shape, open);
  const outside = Math.max(y - top, bottom - y);
  const beyond = Math.abs(x) - 1;
  return beyond > 0 ? Math.max(outside, Math.hypot(beyond, y - (top + bottom) / 2)) : outside;
}
