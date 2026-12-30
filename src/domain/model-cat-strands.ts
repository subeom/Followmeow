// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The 3D cat's long hair: fine strands rooted all over the skin, which the
// renderer draws as tapered ribbons bending with the coat. Neighbouring strands
// lean together into locks. The roots come from a fixed seed, so the coat is
// the same every time.

import type { ModelMesh } from "./model-cat-asset";
import { seeded, shuffleRecords } from "./strands";

export const STRAND_COUNT = 20000;
export const LOCK_COUNT = 1300;
// Per strand: position, normal, uv, weights, morph, lick, fur, flow, lean and
// reach, shade.
export const STRAND_FLOATS = 25;
// How strongly the strands of a lock lean together.
const LOCK_PULL = 0.45;

export type Strands = Readonly<{
  count: number;
  data: Float32Array;
  joints: Uint8Array;
}>;

type Root = Readonly<{ triangle: number; bary: readonly number[] }>;

export function growStrands(
  body: ModelMesh,
  jointNames: readonly string[],
  furMax: number,
  count = STRAND_COUNT,
): Strands {
  const random = seeded(0x5eed);
  const position = (i: number, k: number) => (body.position[i * 3 + k]! * body.positionScale) / 32767;
  const morph = (i: number, k: number) => (body.morph[i * 3 + k]! * body.morphScale) / 32767;
  const roots = scatter(body, position, count, random);
  const data = new Float32Array(count * STRAND_FLOATS);
  const joints = new Uint8Array(count * 4);
  const corners = (root: Root) => [0, 1, 2].map((k) => body.indices[root.triangle * 3 + k]!);
  const at = (root: Root, value: (i: number) => number) =>
    corners(root).reduce((sum, i, k) => sum + root.bary[k]! * value(i), 0);
  const point = (root: Root) => [0, 1, 2].map((k) => at(root, (i) => position(i, k)));
  const locks = scatter(body, position, Math.round(count / (STRAND_COUNT / LOCK_COUNT)), seeded(0x10c5))
    .map((root) => ({ p: point(root), shade: random() }));
  const nearest = grid(locks.map((lock) => lock.p));

  for (let s = 0; s < roots.length; s += 1) {
    const root = roots[s]!;
    const influence = new Map<number, number>();
    corners(root).forEach((i, c) => {
      for (let k = 0; k < 4; k += 1) {
        const weight = (body.weights[i * 4 + k]! / 255) * root.bary[c]!;
        const joint = body.joints[i * 4 + k]!;
        if (weight > 0) influence.set(joint, (influence.get(joint) ?? 0) + weight);
      }
    });
    const bones = [...influence].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const sum = bones.reduce((acc, [, w]) => acc + w, 0);
    bones.forEach(([joint], k) => (joints[s * 4 + k] = joint));

    const p = point(root);
    const normal = unit([0, 1, 2].map((k) => at(root, (i) => body.normal[i * 3 + k]! / 127)));
    const flow = unit([0, 1, 2].map((k) => at(root, (i) => body.flow[i * 3 + k]! / 127)));
    const fur = at(root, (i) => body.fur[i]! / 255);
    const lock = locks[nearest(p)]!;
    // Lean toward the lock's middle, more the shorter the hair.
    const lean = [0, 1, 2].map((k) => ((lock.p[k]! - p[k]!) / Math.max(0.004, fur * furMax)) * LOCK_PULL);
    const scale = Math.min(1, 1.1 / (Math.hypot(...lean) || 1));
    // The plume's strands reach further, to stay bushy.
    const tail = /^tail/.test(jointNames[bones[0]![0]]!) ? 1.15 : 1;
    data.set(
      [
        ...p,
        ...normal,
        at(root, (i) => body.uv[i * 2]!),
        at(root, (i) => body.uv[i * 2 + 1]!),
        ...[0, 1, 2, 3].map((k) => (bones[k]?.[1] ?? 0) / sum),
        ...[0, 1, 2].map((k) => at(root, (i) => morph(i, k))),
        at(root, (i) => body.lick[i]! / 255),
        fur,
        ...flow,
        ...lean.map((v) => v * scale),
        (0.94 + 0.12 * random()) * tail,
        lock.shade * 0.8 + random() * 0.2,
      ],
      s * STRAND_FLOATS,
    );
  }
  // Shuffled, so a smaller render can draw just the first strands evenly.
  shuffleRecords(random, roots.length, [[data, STRAND_FLOATS], [joints, 4]]);
  return { count: roots.length, data, joints };
}

// How many strands a render of this many pixels needs.
export function strandsFor(pixels: number): number {
  return Math.min(STRAND_COUNT, Math.max(12000, Math.round(pixels * 0.6)));
}

// Roots spread over the skin by area, thicker where the hair is longer.
function scatter(
  body: ModelMesh,
  position: (i: number, k: number) => number,
  count: number,
  random: () => number,
): Root[] {
  const weighted: number[] = [];
  let total = 0;
  for (let t = 0; t < body.indices.length; t += 3) {
    const [a, b, c] = [body.indices[t]!, body.indices[t + 1]!, body.indices[t + 2]!];
    const u = [0, 1, 2].map((k) => position(b, k) - position(a, k));
    const v = [0, 1, 2].map((k) => position(c, k) - position(a, k));
    const area = Math.hypot(
      u[1]! * v[2]! - u[2]! * v[1]!,
      u[2]! * v[0]! - u[0]! * v[2]!,
      u[0]! * v[1]! - u[1]! * v[0]!,
    );
    total += area * (0.3 + (body.fur[a]! + body.fur[b]! + body.fur[c]!) / 765);
    weighted.push(total);
  }
  const roots: Root[] = [];
  let triangle = 0;
  for (let s = 0; s < count && total > 0; s += 1) {
    const at = ((s + random()) / count) * total;
    while (weighted[triangle]! < at) triangle += 1;
    const r = Math.sqrt(random());
    const q = random();
    roots.push({ triangle, bary: [1 - r, r * (1 - q), r * q] });
  }
  return roots;
}

// The index of the nearest of the points to p, by searching nearby cells.
function grid(points: readonly (readonly number[])[]): (p: readonly number[]) => number {
  const size = 0.02;
  const cells = new Map<string, number[]>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const cell = (p: readonly number[]) => p.map((c) => Math.floor(c / size)) as [number, number, number];
  points.forEach((p, i) => {
    const k = key(...cell(p));
    cells.set(k, [...(cells.get(k) ?? []), i]);
  });
  return (p) => {
    const [cx, cy, cz] = cell(p);
    let best = 0;
    let distance = Infinity;
    for (let reach = 1; reach < 64 && distance === Infinity; reach += 1) {
      for (let x = cx - reach; x <= cx + reach; x += 1) {
        for (let y = cy - reach; y <= cy + reach; y += 1) {
          for (let z = cz - reach; z <= cz + reach; z += 1) {
            for (const i of cells.get(key(x, y, z)) ?? []) {
              const d = Math.hypot(points[i]![0]! - p[0]!, points[i]![1]! - p[1]!, points[i]![2]! - p[2]!);
              if (d < distance) [best, distance] = [i, d];
            }
          }
        }
      }
    }
    return best;
  };
}

function unit(v: readonly number[]): number[] {
  const length = Math.hypot(...v) || 1;
  return v.map((c) => c / length);
}
