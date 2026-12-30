// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The Realistic cat's long hair: strands rooted on its furred shapes, which the
// renderer draws as ribbons over the ray-marched body. Neighbouring strands lean
// together into locks. A root is bound to its shape (side or end cap, along and
// around it), so it moves with it; the seed is fixed, so the coat is always the
// same.

import { MARKS, SHAPE, type PhotoPrimitive } from "./photo-kit";
import { seeded, shuffleRecords } from "./strands";

export const PHOTO_STRAND_COUNT = 24000;
// Per strand: shape index, side (0) or end cap (1, 2), along, around, lean
// toward its lock (along, across, across), shade and reach.
export const PHOTO_STRAND_FLOATS = 9;
const STRANDS_PER_LOCK = 16;

// Shapes that grow hair: round, with a fur length.
export function furred(prim: PhotoPrimitive): boolean {
  return (prim.fur ?? 0) > 0 && prim.shape !== SHAPE.sheet && prim.shape !== SHAPE.box && prim.shape !== SHAPE.dome;
}

type Spot = readonly [region: number, along: number, around: number];

// How many strands a render of this many pixels needs.
export function photoStrandsFor(pixels: number): number {
  return Math.min(PHOTO_STRAND_COUNT, Math.max(9000, Math.round(pixels * 0.45)));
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
    return { prim, index, length, areas, total, weight: furred(prim) ? total * (0.35 + Math.min(1, prim.fur!)) : 0 };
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
      shade: random(),
    }));
    for (let s = 0; s < share; s += 1) {
      const root = spot();
      const p = local(root);
      let lock = locks[0]!;
      let best = Infinity;
      for (const candidate of locks) {
        const d = Math.hypot(candidate.p[0]! - p[0]!, candidate.p[1]! - p[1]!, candidate.p[2]! - p[2]!);
        if (d < best) [lock, best] = [candidate, d];
      }
      const hair = Math.max(0.2, prim.fur!);
      const lean = [0, 1, 2].map((k) => ((lock.p[k]! - p[k]!) / hair) * 0.6);
      const scale = Math.min(1, 1.1 / (Math.hypot(...lean) || 1));
      data.push(
        index,
        ...root,
        ...lean.map((v) => v * scale),
        lock.shade * 0.8 + random() * 0.2,
        0.94 + 0.12 * random(),
      );
    }
  }
  // Shuffled, so a smaller render can draw just the first strands evenly.
  const shuffled = new Float32Array(data);
  shuffleRecords(random, shuffled.length / PHOTO_STRAND_FLOATS, [[shuffled, PHOTO_STRAND_FLOATS]]);
  return shuffled;
}
