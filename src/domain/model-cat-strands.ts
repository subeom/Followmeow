// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The 3D cat's long hair: fine strands rooted all over the skin, which the
// renderer draws as tapered ribbons standing off it and bending with the coat.
// Brushed out, the hair is longest on the ruff, belly, britches and plume; on
// the face it is short, growing from the muzzle out, with soft hair inside the
// ears. Strands gather into long locks whose tips draw together. The roots come
// from fixed seeds, so the coat is the same every time.

import type { ModelCatAsset, ModelMesh } from "./model-cat-asset";
import { opening, type EyeFrame, type EyeShape } from "./cat-eyes";
import { seeded, shuffleRecords } from "./strands";

export const STRAND_COUNT = 20000;
export const LOCK_COUNT = 170;
// The face's short strands, and the hairs inside each ear, on its rim and in
// the tuft at its tip.
export const FACE_STRAND_COUNT = 9000;
const EAR_HAIRS = 240;
const EAR_RIM = 160;
const EAR_TUFT = 40;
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

// How far a point is from the muzzle, where the hair is shortest; height counts
// less, as the fur over the forehead stays short.
export function faceDistance(p: readonly number[], nose: readonly number[]): number {
  return Math.hypot(p[0]! - (nose[0]! - 0.012), 0.75 * (p[1]! - (nose[1]! - 0.008)), 0.9 * p[2]!);
}

// The face's short hair grows gradually from the muzzle over the forehead and
// cheeks, so it runs into the ruff without a step.
export function faceLength(distance: number): number {
  return mixNumber(0.005, 0.022, smooth(0.025, 0.115, distance));
}

// Length of the brushed-out hair, from the skin's own fur length and where on
// the cat it grows (model units; x forward, y up).
function brushed(joint: string, p: readonly number[], n: readonly number[], fur: number, nose: readonly number[]): number {
  const [x, y] = p as [number, number, number];
  const [nx, ny] = n as [number, number, number];
  if (/^tail/.test(joint)) return Math.min(0.096, fur * 1.45);
  // The ears' own hair is grown with the face's.
  if (/^ear/.test(joint)) return Math.min(fur, 0.007);
  // The lower legs stay neat, with feathering behind.
  if (y < 0.1) return fur * mixNumber(1, 2, smooth(-0.1, -0.7, nx));
  const head = smooth(0.2, 0.24, x) * smooth(0.19, 0.215, y);
  const under = smooth(0.1, 0.8, -ny);
  const ruff = smooth(0.05, 0.15, x) * smooth(-0.2, 0.55, nx * 0.6 - ny * 0.8);
  const britches = smooth(-0.1, -0.16, x);
  const legs = /^(upper_arm|forearm)/.test(joint) ? 1 : 0;
  const trunk = mixNumber(mixNumber(mixNumber(2.6, 3, under), 2.1, britches), 1.9, ruff);
  const body = mixNumber(trunk, 1.7, legs);
  // Near the face the ruff starts short and lengthens downward and back.
  const distance = faceDistance(p, nose);
  const grown = mixNumber(0.35, 1, smooth(0.1, 0.19, distance));
  return mixNumber(Math.min(0.092, fur * body) * grown, faceLength(distance), head);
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
    clear *= smooth(0.15, 0.65, opening(p, eye, face.shape));
  }
  const [x, y, z] = face.nose;
  const mouth = Math.hypot((p[0]! - x) * 0.6, p[1]! - (y - 0.008), (p[2]! - z) * 0.8);
  return clear * smooth(0.011, 0.022, mouth);
}

// The mouth's lines below the nose tip, as [side, up] points.
const MOUTH = [
  [[0, -0.005], [0, -0.0095]],
  [[0, -0.0095], [0.0046, -0.0122]],
  [[0.0046, -0.0122], [0.009, -0.0112]],
] as const;

// Over an eye or its rim, the nose leather or the mouth's lines.
export function onFeature(q: readonly number[], face: FaceLandmarks): boolean {
  if (face.eyes.some((eye) => opening(q, eye, face.shape) < 0.2)) return true;
  const [x, y, z] = face.nose;
  if (q[0]! < x - 0.035) return false;
  const side = Math.abs(q[2]! - z);
  const up = q[1]! - y;
  if (Math.hypot(side / 0.0075, (up + 0.001) / 0.006) < 1) return true;
  return MOUTH.some(([a, b]) => {
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((side - a[0]) * ex + (up - a[1]) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(side - a[0] - ex * t, up - a[1] - ey * t) < 0.0016;
  });
}

// Shortens a strand that would lie across an eye, the nose or the mouth, and
// drops one rooted on them.
function keepOff(p: readonly number[], direction: readonly number[], length: number, face: FaceLandmarks): number {
  if (onFeature(p, face)) return 0;
  let out = length;
  for (let i = 0; i < 6; i += 1) {
    if (![0.25, 0.5, 0.75, 1].some((t) => onFeature(p.map((v, k) => v + direction[k]! * out * t), face))) return out;
    out *= 0.65;
  }
  return 0;
}

type Skin = ReturnType<typeof skinOf>;

// The skin's attributes, sampled at roots.
function skinOf(body: ModelMesh) {
  const position = (i: number, k: number) => (body.position[i * 3 + k]! * body.positionScale) / 32767;
  const morph = (i: number, k: number) => (body.morph[i * 3 + k]! * body.morphScale) / 32767;
  const corners = (root: Root) => [0, 1, 2].map((k) => body.indices[root.triangle * 3 + k]!);
  const at = (root: Root, value: (i: number) => number) =>
    corners(root).reduce((sum, i, k) => sum + root.bary[k]! * value(i), 0);
  const point = (root: Root) => [0, 1, 2].map((k) => at(root, (i) => position(i, k)));
  const normal = (root: Root) => unit([0, 1, 2].map((k) => at(root, (i) => body.normal[i * 3 + k]! / 127)));
  const flow = (root: Root) => unit([0, 1, 2].map((k) => at(root, (i) => body.flow[i * 3 + k]! / 127)));
  // The four joints that move a root most, and their weights.
  const bones = (root: Root): [number, number][] => {
    const influence = new Map<number, number>();
    corners(root).forEach((i, c) => {
      for (let k = 0; k < 4; k += 1) {
        const weight = (body.weights[i * 4 + k]! / 255) * root.bary[c]!;
        const joint = body.joints[i * 4 + k]!;
        if (weight > 0) influence.set(joint, (influence.get(joint) ?? 0) + weight);
      }
    });
    return [...influence].sort((x, y) => y[1] - x[1]).slice(0, 4);
  };
  return { body, position, morph, corners, at, point, normal, flow, bones };
}

// Writes one strand's record and joints.
function record(
  out: Readonly<{ data: Float32Array; joints: Uint8Array }>,
  s: number,
  skin: Skin,
  root: Root,
  hair: Readonly<{ flow: readonly number[]; lean: readonly number[]; length: number; tone: number }>,
): void {
  const { body, at, point, normal, morph } = skin;
  const bones = skin.bones(root);
  const sum = bones.reduce((acc, [, w]) => acc + w, 0);
  bones.forEach(([joint], k) => (out.joints[s * 4 + k] = joint));
  out.data.set(
    [
      ...point(root),
      ...normal(root),
      at(root, (i) => body.uv[i * 2]!),
      at(root, (i) => body.uv[i * 2 + 1]!),
      ...[0, 1, 2, 3].map((k) => (bones[k]?.[1] ?? 0) / sum),
      ...[0, 1, 2].map((k) => at(root, (i) => morph(i, k))),
      at(root, (i) => body.lick[i]! / 255),
      at(root, (i) => body.fur[i]! / 255),
      ...hair.flow,
      ...hair.lean,
      hair.length,
      Math.min(1, Math.max(0, hair.tone)),
    ],
    s * STRAND_FLOATS,
  );
}

export function growStrands(
  body: ModelMesh,
  jointNames: readonly string[],
  furMax: number,
  face: FaceLandmarks,
  count = STRAND_COUNT,
): Strands {
  const random = seeded(0x5eed);
  const skin = skinOf(body);
  const roots = scatter(body, skin.position, count, random);
  const out = { data: new Float32Array(count * STRAND_FLOATS), joints: new Uint8Array(count * 4) };
  const lockRandom = seeded(0x10c5);
  const locks = scatter(body, skin.position, LOCK_COUNT, lockRandom).map((root) => ({
    p: skin.point(root),
    n: skin.normal(root),
    tone: lockRandom(),
    length: 0.82 + 0.36 * lockRandom(),
    turn: (lockRandom() - 0.5) * 0.4,
  }));

  for (let s = 0; s < roots.length; s += 1) {
    const root = roots[s]!;
    const joint = jointNames[skin.bones(root)[0]![0]]!;
    const p = skin.point(root);
    const normal = skin.normal(root);
    const flow = skin.flow(root);
    const fur = skin.at(root, (i) => body.fur[i]! / 255);
    const lock = locks[nearestLock(locks, p, normal, flow)]!;
    let length = brushed(joint, p, normal, fur * furMax, face.nose) * (0.95 + 0.1 * random()) * clearOfFace(p, face);
    const long = smooth(0.012, 0.035, length);
    // Near the face the hair lies evenly rather than clumping into locks.
    const locked = mixNumber(0.35, 1, smooth(0.1, 0.17, faceDistance(p, face.nose)));
    length *= mixNumber(1, lock.length, long * locked);
    // The end of the plume runs on into a soft brush.
    if (/^tail/.test(joint)) length *= 1 + 0.3 * smooth(-0.4, -0.48, p[0]!) * random();

    // Toward the lock's middle, across the hair and along the skin.
    let across = lock.p.map((v, k) => v - p[k]!);
    across = subtract(across, flow, dot(across, flow));
    across = subtract(across, normal, dot(across, normal));
    const wide = Math.hypot(...across);
    const pull = (/^tail/.test(joint) ? 0.6 : 1) * LOCK_PULL * long * locked;
    const lean = across.map((v) => (v / Math.max(length, 1e-3)) * pull);
    const limit = Math.min(1, 0.9 / (Math.hypot(...lean) || 1));
    // Each lock lies a little its own way.
    const side = cross(normal, flow);
    const turned = unit(flow.map((v, k) => v + side[k]! * lock.turn * long));
    length = keepOff(p, turned, length, face);

    // Darker in the grooves between locks.
    const groove = smooth(0.35, 1.1, wide / LOCK_HALF) * long * locked;
    const tone = 0.62 + 0.3 * (lock.tone - 0.5) + 0.12 * (random() - 0.5) - 0.28 * groove;
    record(out, s, skin, root, { flow: turned, lean: lean.map((v) => v * limit), length, tone });
  }
  // Shuffled, so a smaller render can draw just the first strands evenly.
  shuffleRecords(random, roots.length, [[out.data, STRAND_FLOATS], [out.joints, 4]]);
  return { count: roots.length, ...out };
}

// Short fur over the face and the ears' own hair, drawn in full after the
// coat: fine even strands from the muzzle out, short on the backs of the ears,
// a fringe along their rims and soft white hair growing from inside them.
export function growFaceStrands(
  body: ModelMesh,
  jointNames: readonly string[],
  face: FaceLandmarks,
): Strands {
  const random = seeded(0xface);
  const skin = skinOf(body);
  const ears = earsOf(skin, jointNames);
  const earOf = (i: number) => ears.find((ear) => ear.vertices.has(i));
  const facing = (i: number) => {
    const ear = earOf(i);
    return ear === undefined ? 0 : [0, 1, 2].reduce((sum, k) => sum + (body.normal[i * 3 + k]! / 127) * ear.inner[k]!, 0);
  };
  // Head skin by area, inner ears apart; the ruff takes over behind.
  const head = scatterOver(skin, random, FACE_STRAND_COUNT, ([a, b, c]) => {
    const mask = [a!, b!, c!].reduce((sum, i) => {
      const [x, y] = [skin.position(i, 0), skin.position(i, 1)];
      return sum + smooth(0.2, 0.24, x) * smooth(0.19, 0.215, y) * (facing(i) > 0.55 ? 0 : 1);
    }, 0);
    return mask / 3;
  });
  // The ears' inner hair, mostly from the lower inner side.
  const furnish = ears.flatMap((ear) =>
    scatterOver(skin, random, EAR_HAIRS, (corners) =>
      corners.every((i) => ear.vertices.has(i))
        ? corners.reduce((sum, i) => {
            const rise = (skin.position(i, 1) - ear.base[1]!) / ear.height;
            const medial = smooth(-0.008, 0.008, ear.side * (ear.base[2]! - skin.position(i, 2)));
            return sum + (facing(i) > 0.55 ? (1 - smooth(0.25, 0.75, rise)) * (0.35 + medial) : 0);
          }, 0) / 3
        : 0,
    ).map((root) => ({ root, ear })),
  );
  const rim = ears.flatMap((ear) =>
    scatterOver(skin, random, EAR_RIM, (corners) =>
      corners.every((i) => ear.vertices.has(i))
        ? corners.filter((i) => Math.abs(facing(i)) < 0.45 && skin.position(i, 1) > ear.base[1]! + 0.25 * ear.height)
            .length / 3
        : 0,
    ).map((root) => ({ root, ear })),
  );

  const count = head.length + furnish.length + rim.length + ears.length * EAR_TUFT;
  const out = { data: new Float32Array(count * STRAND_FLOATS), joints: new Uint8Array(count * 4) };
  let s = 0;
  const add = (root: Root, direction: readonly number[], length: number, tone: number) => {
    const p = skin.point(root);
    const flow = unit(direction);
    record(out, s, skin, root, {
      flow,
      lean: [0, 0, 0],
      length: keepOff(p, flow, length * clearOfFace(p, face), face),
      tone,
    });
    s += 1;
  };
  // Lying along the skin, turned a little, or away from an eye close by.
  const lie = (root: Root, direction: readonly number[]) => {
    const p = skin.point(root);
    const normal = skin.normal(root);
    let flow = subtract(direction, normal, dot(direction, normal));
    for (const eye of face.eyes) {
      const near = 1 - smooth(0.2, 1.6, opening(p, eye, face.shape));
      const away = subtract(p, eye.centre, 1);
      flow = flow.map((v, k) => v + 1.5 * near * unit(subtract(away, normal, dot(away, normal)))[k]!);
    }
    const turn = (random() - 0.5) * 0.35;
    const across = cross(normal, flow);
    return flow.map((v, k) => v + across[k]! * turn);
  };
  for (const root of head) {
    const ear = earOf(skin.corners(root)[0]!);
    const p = skin.point(root);
    // The lower side cheeks feather out into the ruff.
    const cheek = ear === undefined ? smooth(0.026, 0.048, Math.abs(p[2]!)) * smooth(0.29, 0.255, p[1]!) : 0;
    const length = ear === undefined ? faceLength(faceDistance(p, face.nose)) * (1 + 0.6 * cheek) : 0.008;
    const direction =
      ear === undefined
        ? skin.flow(root).map((v, k) => v + cheek * (k === 1 ? -0.3 : k === 2 ? 0.7 * Math.sign(p[2]!) : 0))
        : ear.up;
    add(root, lie(root, direction), length * (0.8 + 0.4 * random()), 0.62 + 0.24 * (random() - 0.5));
  }
  for (const { root, ear } of furnish) {
    // Up and outward across the pink, standing a little off it.
    const direction = [0, 1, 2].map(
      (k) => 0.8 * ear.up[k]! + 0.45 * (k === 2 ? ear.side : 0) + 0.3 * ear.inner[k]! + 0.7 * (random() - 0.5),
    );
    add(root, direction, 0.006 + 0.018 * random() ** 1.5, 0.8 + 0.2 * random());
  }
  for (const { root, ear } of rim) {
    const direction = skin.normal(root).map((v, k) => 0.55 * v + 0.75 * ear.up[k]!);
    add(root, direction, 0.004 + 0.005 * random(), 0.66 + 0.2 * random());
  }
  // A small soft tuft standing off each ear tip.
  for (const ear of ears) {
    const tip = scatterOver(skin, random, EAR_TUFT, (corners) =>
      corners.every((i) => ear.vertices.has(i))
        ? corners.filter((i) => skin.position(i, 1) > ear.base[1]! + 0.86 * ear.height).length / 3
        : 0,
    );
    for (const root of tip) {
      const direction = ear.up.map((v, k) => v + 0.3 * (k === 2 ? ear.side : 0) + 0.45 * (random() - 0.5));
      add(root, direction, 0.008 + 0.012 * random(), 0.85 + 0.15 * random());
    }
  }
  shuffleRecords(random, count, [[out.data, STRAND_FLOATS], [out.joints, 4]]);
  return { count, ...out };
}

type Ear = Readonly<{
  side: -1 | 1;
  vertices: ReadonlySet<number>;
  base: readonly number[];
  height: number;
  up: readonly number[];
  inner: readonly number[];
}>;

// Each ear's skin, base, upward axis and inward-facing side.
function earsOf(skin: Skin, jointNames: readonly string[]): Ear[] {
  const { body, position } = skin;
  return ([["L", -1], ["R", 1]] as const).map(([name, side]) => {
    const pattern = new RegExp(`^ear\\.${name}(\\.|$)`);
    const vertices: number[] = [];
    for (let i = 0; i < body.vertexCount; i += 1) {
      let dominant = 0;
      for (let k = 1; k < 4; k += 1) if (body.weights[i * 4 + k]! > body.weights[i * 4 + dominant]!) dominant = k;
      if (pattern.test(jointNames[body.joints[i * 4 + dominant]!]!)) vertices.push(i);
    }
    const mean = (list: readonly number[], of: (i: number, k: number) => number) =>
      [0, 1, 2].map((k) => list.reduce((sum, i) => sum + of(i, k), 0) / list.length);
    const low = Math.min(...vertices.map((i) => position(i, 1)));
    const high = Math.max(...vertices.map((i) => position(i, 1)));
    const base = mean(vertices.filter((i) => position(i, 1) < low + 0.008), position);
    const tip = mean(vertices.filter((i) => position(i, 1) > high - 0.004), position);
    const normal = (i: number, k: number) => body.normal[i * 3 + k]! / 127;
    const inner = unit(mean(vertices.filter((i) => normal(i, 0) > 0.35), normal));
    return {
      side,
      vertices: new Set(vertices),
      base,
      height: high - low,
      up: unit(subtract(tip, base, 1)),
      inner,
    };
  });
}

// Roots spread over the skin by area, weighted per triangle.
function scatterOver(
  skin: Skin,
  random: () => number,
  count: number,
  weight: (corners: number[]) => number,
): Root[] {
  const { body, position } = skin;
  return spread(body, position, count, random, (a, b, c) => weight([a, b, c]));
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
  return spread(body, position, count, random, (a, b, c) => 0.3 + (body.fur[a]! + body.fur[b]! + body.fur[c]!) / 765);
}

// count roots over the triangles, each taking its share of area times weight.
function spread(
  body: ModelMesh,
  position: (i: number, k: number) => number,
  count: number,
  random: () => number,
  weight: (a: number, b: number, c: number) => number,
): Root[] {
  const weighted: number[] = [];
  let total = 0;
  for (let t = 0; t < body.indices.length; t += 3) {
    const [a, b, c] = [body.indices[t]!, body.indices[t + 1]!, body.indices[t + 2]!];
    const share = weight(a, b, c);
    if (share > 0) {
      const u = [0, 1, 2].map((k) => position(b, k) - position(a, k));
      const v = [0, 1, 2].map((k) => position(c, k) - position(a, k));
      total += Math.hypot(...cross(u, v)) * share;
    }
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
