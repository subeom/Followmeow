// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The Realistic cat's long hair: strands rooted on its furred shapes, which the
// renderer draws as ribbons over the ray-marched body. Neighbouring strands lean
// together into locks. A root is bound to its shape (side or end cap, along and
// around it), so it moves with it; the seed is fixed, so the coat is always the
// same.

import { MARKS, SHAPE, SLOT, SURFACE, type PhotoPrimitive } from "./photo-kit";
import { seeded, shuffleRecords } from "./strands";

export const PHOTO_STRAND_COUNT = 30000;
// The head's shapes, combed out from the nose, grow their short hair denser.
const HEAD_DENSITY = 3;
// Hairs inside each ear, rooted on its pink skin; their records carry their
// length, negated, in the reach.
const EAR_HAIRS = 150;
// Per strand: shape index, side (0) or end cap (1, 2), along, around, lean
// toward its lock (along, across, across), shade and reach.
export const PHOTO_STRAND_FLOATS = 9;
const STRANDS_PER_LOCK = 90;
// Locks run this many times longer along the hair than across it.
const LOCK_STRETCH = 2.4;
// Half a lock's width, in view units.
const LOCK_HALF = 0.55;

// Shapes that grow hair: round, with a fur length.
export function furred(prim: PhotoPrimitive): boolean {
  return (prim.fur ?? 0) > 0 && prim.shape !== SHAPE.sheet && prim.shape !== SHAPE.box && prim.shape !== SHAPE.dome;
}

type Spot = readonly [region: number, along: number, around: number];

// How many strands a render of this many pixels needs.
export function photoStrandsFor(pixels: number): number {
  return Math.min(PHOTO_STRAND_COUNT, Math.max(10500, Math.round(pixels * 0.52)));
}

// Which way the hair on a shape lies, in its own axes (along, across, across),
// as the renderer combs it; near enough for grouping locks.
function combOf(prim: PhotoPrimitive): number[] {
  if (prim.flow === undefined) return [1, 0, 0];
  if (prim.flow === "nose") return [-1, 0, 0];
  const flow = prim.flow;
  const d = [prim.b[0] - prim.a[0], prim.b[1] - prim.a[1], prim.b[2] - prim.a[2]];
  const span = Math.hypot(...d);
  const axis = span > 1e-3 ? d.map((v) => v / span) : [1, 0, 0];
  const up = Math.abs(axis[2]!) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const e1 = unit(cross(up, axis));
  const e2 = cross(axis, e1);
  return unit([axis, e1, e2].map((e) => dot(flow, e)));
}

export function growPhotoStrands(prims: readonly PhotoPrimitive[], count = PHOTO_STRAND_COUNT): Float32Array {
  const random = seeded(0xfa7);
  const tail = (prim: PhotoPrimitive | undefined) => prim?.marks === MARKS.tabbyTail;
  const shapes = prims.map((prim, index) => {
    const length = Math.hypot(prim.b[0] - prim.a[0], prim.b[1] - prim.a[1], prim.b[2] - prim.a[2]);
    // The tail's joints grow none, or their hair would show as rings; only its
    // end gets a short rounded cap.
    const inner = tail(prim);
    const areas = [
      Math.PI * (prim.ra + prim.rb) * length,
      inner ? 0 : 2 * Math.PI * prim.ra * prim.ra,
      inner && tail(prims[index + 1]) ? 0 : 2 * Math.PI * prim.rb * prim.rb,
    ];
    const total = areas[0]! + areas[1]! + areas[2]!;
    const dense = prim.flow === "nose" ? HEAD_DENSITY : 1;
    return { prim, index, length, areas, total, weight: furred(prim) ? total * (0.35 + Math.min(1, prim.fur!)) * dense : 0 };
  });
  const whole = shapes.reduce((sum, shape) => sum + shape.weight, 0);
  const data: number[] = [];
  for (const { prim, index, length, areas, total, weight } of shapes) {
    const share = Math.round((weight / whole) * count);
    if (share === 0) continue;
    const spot = (): Spot => {
      let pick = random() * total;
      let region = 0;
      while (region < 2 && pick > areas[region]!) pick -= areas[region++]!;
      // Along the side, or the height above an end cap's rim.
      return [region, random(), random() * 2 * Math.PI];
    };
    // Where a spot sits, in the shape's own axes.
    const local = ([region, along, around]: Spot): number[] => {
      const radius = region === 0 ? prim.ra + (prim.rb - prim.ra) * along : region === 1 ? prim.ra : prim.rb;
      const out = region === 0 ? 1 : Math.sqrt(1 - along * along);
      const x = region === 0 ? along * length : region === 1 ? -along * radius : length + along * radius;
      return [x, Math.cos(around) * radius * out, Math.sin(around) * radius * out];
    };
    const locks = Array.from({ length: Math.max(1, Math.round(share / STRANDS_PER_LOCK)) }, () => ({
      p: local(spot()),
      tone: random(),
      length: 0.9 + 0.2 * random(),
    }));
    const comb = combOf(prim);
    const long = smooth(0.35, 0.8, prim.fur!);
    for (let s = 0; s < share; s += 1) {
      const root = spot();
      const p = local(root);
      const normal = unit([0, Math.cos(root[2]), Math.sin(root[2])]);
      let lock = locks[0]!;
      let best = Infinity;
      for (const candidate of locks) {
        const d = [candidate.p[0]! - p[0]!, candidate.p[1]! - p[1]!, candidate.p[2]! - p[2]!];
        const along = dot(d, comb);
        const square = dot(d, d) - along * along + (along / LOCK_STRETCH) ** 2;
        if (square < best) [lock, best] = [candidate, square];
      }
      // Toward the lock's middle, across the hair and along the skin.
      let across = [lock.p[0]! - p[0]!, lock.p[1]! - p[1]!, lock.p[2]! - p[2]!];
      across = subtract(across, comb, dot(across, comb));
      across = subtract(across, normal, dot(across, normal));
      const hair = Math.max(0.2, prim.fur!);
      const lean = across.map((v) => (v / (hair * 1.7)) * 0.8 * long);
      const scale = Math.min(1, 0.9 / (Math.hypot(...lean) || 1));
      // Darker in the grooves between locks.
      const groove = smooth(0.35, 1.1, Math.hypot(...across) / LOCK_HALF) * long;
      const tone = 0.62 + 0.3 * (lock.tone - 0.5) + 0.12 * (random() - 0.5) - 0.28 * groove;
      data.push(
        index,
        ...root,
        ...lean.map((v) => v * scale),
        Math.min(1, Math.max(0, tone)),
        (0.95 + 0.1 * random()) * (1 + (lock.length - 1) * long),
      );
    }
  }
  // Soft hairs from the lower half of each ear's pink, up and out.
  prims.forEach((prim, index) => {
    if (prim.surface !== SURFACE.skin || prim.slot !== SLOT.pink) return;
    for (let s = 0; s < EAR_HAIRS; s += 1) {
      const lean = [(random() - 0.5) * 0.7, (random() - 0.5) * 0.9, (random() - 0.5) * 0.9];
      data.push(index, 0, random() ** 1.6 * 0.7, random() * 2 * Math.PI, ...lean, 0.6 + 0.4 * random(), -(0.25 + 0.6 * random() ** 1.5));
    }
  });
  // Shuffled, so a smaller render can draw just the first strands evenly.
  const shuffled = new Float32Array(data);
  shuffleRecords(random, shuffled.length / PHOTO_STRAND_FLOATS, [[shuffled, PHOTO_STRAND_FLOATS]]);
  return shuffled;
}

function smooth(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function dot(a: readonly number[], b: readonly number[]): number {
  return a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
}

function cross(a: readonly number[], b: readonly number[]): number[] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

// v less a times scale.
function subtract(v: readonly number[], a: readonly number[], scale: number): number[] {
  return v.map((c, k) => c - a[k]! * scale);
}

function unit(v: readonly number[]): number[] {
  const length = Math.hypot(...v) || 1;
  return v.map((c) => c / length);
}
