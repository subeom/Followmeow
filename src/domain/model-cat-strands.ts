// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The 3D cat's long hair: fine strands rooted all over the skin, which the
// renderer draws as tapered ribbons standing off it and bending with the coat.
// Brushed out, the hair is longest on the ruff, belly, britches and plume and
// short on the face. Strands gather into long locks whose tips draw together.
// The roots come from a fixed seed, so the coat is the same every time.

import type { ModelCatAsset, ModelMesh } from "./model-cat-asset";
import { opening, type EyeFrame, type EyeShape } from "./cat-eyes";
import { seeded, shuffleRecords } from "./strands";

export const STRAND_COUNT = 20000;
export const LOCK_COUNT = 170;
// Per strand: position, normal, uv, weights, morph, lick, fur, flow, lean and
// length, shade.
export const STRAND_FLOATS = 25;
// How far a lock's strands draw toward its middle by their tips.
const LOCK_PULL = 0.75;
// Locks run this many times longer along the hair than across it.
const LOCK_STRETCH = 2.4;
// Half a lock's width, in model units.
const LOCK_HALF = 0.016;

export type Strands = Readonly<{
  count: number;
  data: Float32Array;
  joints: Uint8Array;
}>;

type Root = Readonly<{ triangle: number; bary: readonly number[] }>;

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mixNumber = (a: number, b: number, t: number): number => a + (b - a) * t;

// Length of the brushed-out hair, from the skin's own fur length and where on
// the cat it grows (model units; x forward, y up).
function brushed(joint: string, p: readonly number[], n: readonly number[], fur: number): number {
  const [x, y, z] = p as [number, number, number];
  const [nx, ny] = n as [number, number, number];
  if (/^tail/.test(joint)) return Math.min(0.096, fur * 1.45);
  if (/^ear/.test(joint)) {
    // Soft white tufts growing from inside the ears.
    return nx > 0.35 && y < 0.318 ? Math.max(0.022, fur * 1.6) : fur * 1.2;
  }
  // The lower legs stay neat, with feathering behind.
  if (y < 0.1) return fur * mixNumber(1, 2, smooth(-0.1, -0.7, nx));
  const head = smooth(0.2, 0.24, x) * smooth(0.19, 0.215, y);
  // Short on the face; round, full cheeks; a little more on top of the head.
  const cheek = smooth(0.02, 0.034, Math.abs(z)) * smooth(0.292, 0.27, y) * smooth(0.308, 0.286, x);
  const skull = mixNumber(mixNumber(1.35, 1, smooth(0.285, 0.305, x)), 1.75, cheek);
  const under = smooth(0.1, 0.8, -ny);
  const ruff = smooth(0.05, 0.15, x) * smooth(-0.2, 0.55, nx * 0.6 - ny * 0.8);
  const britches = smooth(-0.1, -0.16, x);
  const legs = /^(upper_arm|forearm)/.test(joint) ? 1 : 0;
  const trunk = mixNumber(mixNumber(mixNumber(2.6, 3, under), 2.1, britches), 1.9, ruff);
  const body = mixNumber(trunk, 1.7, legs);
  return Math.min(0.092, fur * mixNumber(body, skull, head));
}

// The nose tip and the eyes, which hair keeps clear of.
export type FaceLandmarks = Readonly<{
  nose: ModelCatAsset["nose"];
  eyes: readonly EyeFrame[];
  shape: EyeShape;
}>;

// No hair over the eyes, the nose leather or the mouth, and only short hair
// close round them.
function clearOfFace(p: readonly number[], face: FaceLandmarks): number {
  let clear = 1;
  for (const eye of face.eyes) {
    clear *= smooth(0.15, 1.1, opening(p, eye, face.shape));
  }
  const [x, y, z] = face.nose;
  const mouth = Math.hypot((p[0]! - x) * 0.6, p[1]! - (y - 0.008), (p[2]! - z) * 0.8);
  return clear * smooth(0.011, 0.022, mouth);
}

export function growStrands(
  body: ModelMesh,
  jointNames: readonly string[],
  furMax: number,
  face: FaceLandmarks,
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
  const normalOf = (root: Root) => unit([0, 1, 2].map((k) => at(root, (i) => body.normal[i * 3 + k]! / 127)));
  const lockRandom = seeded(0x10c5);
  const locks = scatter(body, position, LOCK_COUNT, lockRandom).map((root) => ({
    p: point(root),
    n: normalOf(root),
    tone: lockRandom(),
    length: 0.82 + 0.36 * lockRandom(),
    turn: (lockRandom() - 0.5) * 0.4,
  }));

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
    const joint = jointNames[bones[0]![0]]!;

    const p = point(root);
    const normal = normalOf(root);
    const flow = unit([0, 1, 2].map((k) => at(root, (i) => body.flow[i * 3 + k]! / 127)));
    const fur = at(root, (i) => body.fur[i]! / 255);
    const lock = locks[nearestLock(locks, p, normal, flow)]!;
    let length = brushed(joint, p, normal, fur * furMax) * (0.95 + 0.1 * random()) * clearOfFace(p, face);
    const long = smooth(0.012, 0.035, length);
    length *= mixNumber(1, lock.length, long);
    // The end of the plume runs on into a soft brush.
    if (/^tail/.test(joint)) length *= 1 + 0.3 * smooth(-0.4, -0.48, p[0]!) * random();

    // Toward the lock's middle, across the hair and along the skin.
    let across = lock.p.map((v, k) => v - p[k]!);
    across = subtract(across, flow, dot(across, flow));
    across = subtract(across, normal, dot(across, normal));
    const wide = Math.hypot(...across);
    const pull = (/^tail/.test(joint) ? 0.6 : 1) * LOCK_PULL * long;
    const lean = across.map((v) => (v / Math.max(length, 1e-3)) * pull);
    const limit = Math.min(1, 0.9 / (Math.hypot(...lean) || 1));
    // Each lock lies a little its own way.
    const side = cross(normal, flow);
    const turned = unit(flow.map((v, k) => v + side[k]! * lock.turn * long));

    // Darker in the grooves between locks.
    const groove = smooth(0.35, 1.1, wide / LOCK_HALF) * long;
    const tone = 0.62 + 0.3 * (lock.tone - 0.5) + 0.12 * (random() - 0.5) - 0.28 * groove;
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
        ...turned,
        ...lean.map((v) => v * limit),
        length,
        Math.min(1, Math.max(0, tone)),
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

// The lock a root belongs to: nearest, measuring along the hair as shorter, and
// avoiding locks on a surface facing another way.
function nearestLock(
  locks: readonly Readonly<{ p: readonly number[]; n: readonly number[] }>[],
  p: readonly number[],
  normal: readonly number[],
  flow: readonly number[],
): number {
  let best = 0;
  let distance = Infinity;
  for (let i = 0; i < locks.length; i += 1) {
    const lock = locks[i]!;
    const d = [lock.p[0]! - p[0]!, lock.p[1]! - p[1]!, lock.p[2]! - p[2]!];
    const along = dot(d, flow);
    const square = dot(d, d) - along * along + (along / LOCK_STRETCH) ** 2;
    const score = dot(lock.n, normal) > 0.3 ? square : square * 4 + 0.001;
    if (score < distance) [best, distance] = [i, score];
  }
  return best;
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
    const area = Math.hypot(...cross(u, v));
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
