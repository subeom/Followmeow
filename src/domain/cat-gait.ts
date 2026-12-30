// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The classic Cat's walk and gallop, drawn as a face-free line-art silhouette
// from a jointed skeleton. Coordinates follow the Deskflow art: y grows upward,
// paws rest on the ground line and the Cat faces right. Every subpath is wound
// the same way, so stroking first and filling on top leaves one clean outline.

import type { CatArtwork, CatPathCommand, CatRect } from "./cat-artwork";
import {
  keepTailInside,
  resamplePath,
  STILL_TAIL,
  tailAngle,
  tailPoints,
  type TailSway,
} from "./tail-motion";

type Vec = readonly [x: number, y: number];
type Corner = readonly [x: number, y: number, sharp?: 1];

export type CatGait = "walk" | "run";

// Feet in footfall order: near hind, near front, far hind, far front.
export type CatFoot = Readonly<{
  paw: Vec;
  // Wrist on a fore leg, hock on a hind leg.
  joint: Vec;
}>;

export type CatSkeleton = Readonly<{
  hip: Vec;
  shoulder: Vec;
  // Extra height of the middle of the back and of the shoulder blades.
  arch: number;
  withers: number;
  head: Vec;
  earsBack: number;
  // Base to tip.
  tail: readonly Vec[];
  feet: readonly [CatFoot, CatFoot, CatFoot, CatFoot];
}>;

// Segment lengths of the tail, base to tip.
const TAIL = [1.75, 1.75, 1.75, 1.75, 1.75, 1.75];

// How the live tail is carried: running or walking, with its lag and sway.
export type CatTailPose = Readonly<{ runWeight: number; tail: TailSway }>;

// The shared carriage from a base on the rump, in the art's y-up coordinates.
// The classic window is snug, so its tail's lag stays gentle.
const CLASSIC_LAG = 0.35;

function carriedTail(base: Vec, pose: CatTailPose): Vec[] {
  const lift = pose.tail.lift.map((v) => CLASSIC_LAG * Math.tanh(v / CLASSIC_LAG));
  const angle = tailAngle({ moveWeight: 1, startledAgo: 99, ...pose, tail: { ...pose.tail, lift } });
  return tailPoints([base[0], -base[1], 0], TAIL, angle).map(([x, y]) => [keepTailInside(x, 3.2), -y]);
}

const GROUND = 4.3;
const TAU = Math.PI * 2;

type Gait = Readonly<{
  duty: number;
  // How far a paw travels back while it is on the ground.
  stride: number;
  offsets: readonly [number, number, number, number];
  homes: readonly [number, number, number, number];
  lift: readonly [hind: number, front: number];
}>;

// A lateral-sequence walk (near hind, near front, far hind, far front) and a
// rotary gallop with both hind legs driving almost together.
export const CAT_GAITS: Readonly<Record<CatGait, Gait>> = Object.freeze({
  walk: {
    duty: 0.64,
    stride: 8,
    offsets: [0, 0.25, 0.5, 0.75],
    homes: [10, 20.2, 11.2, 21.2],
    lift: [1.6, 2],
  },
  run: {
    duty: 0.32,
    stride: 10,
    offsets: [0, 0.48, 0.1, 0.58],
    // Far enough forward for the hind feet to reach in under the chest.
    homes: [13, 20.4, 14, 21.4],
    lift: [2.4, 4],
  },
});

function frac(value: number): number {
  return ((value % 1) + 1) % 1;
}

function ease(value: number): number {
  return value * value * (3 - 2 * value);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixVec(a: Vec, b: Vec, t: number): Vec {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t)];
}

// Paw position and how far the wrist or hock is folded at a gait phase.
function step(gait: Gait, index: number, phase: number) {
  const local = frac(phase - gait.offsets[index]!);
  const home = gait.homes[index]!;
  if (local < gait.duty) {
    return {
      x: home + gait.stride * (0.5 - local / gait.duty),
      y: GROUND,
      fold: 0,
    };
  }
  const u = (local - gait.duty) / (1 - gait.duty);
  const front = index % 2 === 1;
  const galloping = gait === CAT_GAITS.run;
  // A galloping fore paw snaps up against the chest early in its swing, then
  // flings out ahead; a hind paw trails behind the rump before swinging under.
  const rise = front && galloping ? u ** 0.6 : u;
  let fling = 0;
  if (galloping) {
    fling = front
      ? 2.4 * Math.sin(Math.PI * Math.max(0, u * 2 - 1))
      : -2.6 * Math.sin(Math.PI * Math.min(1, u * 2));
  }
  return {
    x: home + gait.stride * (ease(u) - 0.5) + fling,
    y: GROUND + gait.lift[front ? 1 : 0] * Math.sin(Math.PI * rise),
    fold: Math.sin(Math.PI * rise),
  };
}

function footAt(gait: Gait, index: number, phase: number): CatFoot {
  const { x, y, fold } = step(gait, index, phase);
  const front = index % 2 === 1;
  const paw: Vec = front ? [x + 0.35, y + 0.75] : [x + 0.45, y + 0.72];
  // In swing the fore paw curls under the wrist and the hock flexes.
  const reach: Vec = front
    ? mixVec([-0.45, 1.35], [0.85, 1.05], fold)
    : mixVec([-1.25, 2.75], [-2.35, 1.9], fold);
  return { paw, joint: [paw[0] + reach[0], paw[1] + reach[1]] };
}

function walkSkeleton(phase: number): CatSkeleton {
  const gait = CAT_GAITS.walk;
  // Shoulders and hips rise in turn as each pair takes the weight.
  const shoulderBob = 0.4 * Math.cos(2 * TAU * (phase - 0.07));
  const hipBob = 0.35 * Math.cos(2 * TAU * (phase - 0.32));
  const blade = Math.max(0, Math.cos(TAU * (phase - 0.57)));
  const hip: Vec = [10.4, 12.4 + hipBob];
  const shoulder: Vec = [19.2, 12 + shoulderBob];
  const sway = Math.sin(TAU * phase);
  const base: Vec = [hip[0] - 2.1, hip[1] + 3];
  return {
    hip,
    shoulder,
    arch: 0.16 * Math.sin(2 * TAU * phase),
    withers: 0.65 * blade,
    head: [23 + 0.2 * Math.sin(2 * TAU * phase), 18.8 - 0.28 * Math.cos(2 * TAU * (phase - 0.2))],
    earsBack: 0,
    tail: carriedTail([base[0], base[1] + 0.2 * sway], { runWeight: 0, tail: STILL_TAIL }),
    feet: [0, 1, 2, 3].map((i) => footAt(gait, i, phase)) as unknown as CatSkeleton["feet"],
  };
}

function runSkeleton(phase: number): CatSkeleton {
  const gait = CAT_GAITS.run;
  // +1 stretched out after the hind drive, -1 gathered with the back arched.
  const stretch = Math.cos(TAU * (phase - 0.38));
  const lift =
    0.9 * Math.max(0, Math.sin(TAU * (phase - 0.72))) +
    0.5 * Math.max(0, Math.sin(TAU * (phase - 0.22)));
  const hip: Vec = [10.6 - 1 * stretch, 12 + lift];
  const shoulder: Vec = [19 + 0.7 * stretch, 11.6 + lift + 0.4 * stretch];
  const whip = Math.sin(TAU * (phase - 0.2));
  const base: Vec = [hip[0] - 2, hip[1] + 3];
  return {
    hip,
    shoulder,
    arch: -0.6 * stretch + 0.4,
    withers: 0.3,
    head: [23.3 + 0.5 * stretch, 17.4 + lift * 0.6],
    earsBack: 1,
    tail: carriedTail([base[0], base[1] + 0.3 * whip], { runWeight: 1, tail: STILL_TAIL }),
    feet: [0, 1, 2, 3].map((i) => footAt(gait, i, phase)) as unknown as CatSkeleton["feet"],
  };
}

// Haunches down, fore legs straight, tail along the ground.
export function seatedCatSkeleton(): CatSkeleton {
  const front = (x: number): CatFoot => ({
    paw: [x + 0.35, GROUND + 0.75],
    joint: [x - 0.1, GROUND + 2.1],
  });
  const hind = (x: number): CatFoot => ({
    paw: [x + 0.45, GROUND + 0.72],
    joint: [x - 2.6, GROUND + 0.95],
  });
  const hip: Vec = [11.8, 8.8];
  const base: Vec = [hip[0] - 2.2, hip[1] - 0.6];
  return {
    hip,
    shoulder: [18.4, 11.6],
    arch: 0.5,
    withers: 0.2,
    head: [21, 17.6],
    earsBack: 0,
    // Along the floor and curled up at the tip.
    tail: resamplePath(
      bezier(
        base,
        [base[0] - 2.4, GROUND + 0.8],
        [base[0] - 5, GROUND + 1.3],
        [base[0] - 5.4, GROUND + 4],
        12,
      ),
      TAIL.length,
    ).map(([x, y]): Vec => [x!, y!]),
    feet: [hind(13), front(18.4), hind(14), front(19.4)],
  };
}

export function catGaitSkeleton(gait: CatGait, phase: number): CatSkeleton {
  return gait === "run" ? runSkeleton(frac(phase)) : walkSkeleton(frac(phase));
}

export function blendCatSkeleton(
  from: CatSkeleton,
  to: CatSkeleton,
  t: number,
): CatSkeleton {
  return {
    hip: mixVec(from.hip, to.hip, t),
    shoulder: mixVec(from.shoulder, to.shoulder, t),
    arch: mix(from.arch, to.arch, t),
    withers: mix(from.withers, to.withers, t),
    head: mixVec(from.head, to.head, t),
    earsBack: mix(from.earsBack, to.earsBack, t),
    tail: from.tail.map((point, i) => mixVec(point, to.tail[i]!, t)) as unknown as CatSkeleton["tail"],
    feet: from.feet.map((foot, i) => ({
      paw: mixVec(foot.paw, to.feet[i]!.paw, t),
      joint: mixVec(foot.joint, to.feet[i]!.joint, t),
    })) as unknown as CatSkeleton["feet"],
  };
}

// ---------------------------------------------------------------- outlines

function move(x: number, y: number): CatPathCommand {
  return { type: "move", x, y };
}

const CLOSE: CatPathCommand = { type: "close" };

// Smooth closed outline through the corners, wound counter-clockwise.
function outline(corners: readonly Corner[]): CatPathCommand[] {
  let area = 0;
  corners.forEach(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % corners.length]!;
    area += x * ny - nx * y;
  });
  const ring = area < 0 ? [...corners].reverse() : corners;
  const count = ring.length;
  const at = (i: number): Corner => ring[((i % count) + count) % count]!;
  const commands: CatPathCommand[] = [move(ring[0]![0], ring[0]![1])];
  for (let i = 0; i < count; i += 1) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k1 = p1[2] === 1 ? 0 : 1 / 6;
    const k2 = p2[2] === 1 ? 0 : 1 / 6;
    commands.push({
      type: "cubic",
      x1: p1[0] + (p2[0] - p0[0]) * k1,
      y1: p1[1] + (p2[1] - p0[1]) * k1,
      x2: p2[0] - (p3[0] - p1[0]) * k2,
      y2: p2[1] - (p3[1] - p1[1]) * k2,
      x: p2[0],
      y: p2[1],
    });
  }
  commands.push(CLOSE);
  return commands;
}

function arc(
  cx: number,
  cy: number,
  r: number,
  from: number,
  to: number,
): CatPathCommand[] {
  const pieces = Math.max(1, Math.ceil((to - from) / (Math.PI / 2) - 1e-9));
  const delta = (to - from) / pieces;
  const k = (4 / 3) * Math.tan(delta / 4) * r;
  return Array.from({ length: pieces }, (_unused, i) => {
    const a = from + delta * i;
    const b = a + delta;
    return {
      type: "cubic",
      x1: cx + Math.cos(a) * r - Math.sin(a) * k,
      y1: cy + Math.sin(a) * r + Math.cos(a) * k,
      x2: cx + Math.cos(b) * r + Math.sin(b) * k,
      y2: cy + Math.sin(b) * r - Math.cos(b) * k,
      x: cx + Math.cos(b) * r,
      y: cy + Math.sin(b) * r,
    };
  });
}

// The convex hull of two circles: one tapered limb segment.
function capsule(a: Vec, ra: number, b: Vec, rb: number): CatPathCommand[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length <= Math.abs(ra - rb) + 1e-3) {
    const [c, r] = ra > rb ? [a, ra] : [b, rb];
    return [move(c[0] + r, c[1]), ...arc(c[0], c[1], r, 0, TAU), CLOSE];
  }
  const theta = Math.atan2(dy, dx);
  const beta = Math.acos((ra - rb) / length);
  const right = theta - beta;
  const left = theta + beta;
  return [
    move(a[0] + Math.cos(right) * ra, a[1] + Math.sin(right) * ra),
    { type: "line", x: b[0] + Math.cos(right) * rb, y: b[1] + Math.sin(right) * rb },
    ...arc(b[0], b[1], rb, right, left),
    { type: "line", x: a[0] + Math.cos(left) * ra, y: a[1] + Math.sin(left) * ra },
    ...arc(a[0], a[1], ra, left, right + TAU),
    CLOSE,
  ];
}

// Two bones from root to end; `bend` picks the side the middle joint takes.
function jointFor(
  root: Vec,
  end: Vec,
  upper: number,
  lower: number,
  bend: 1 | -1,
): Vec {
  const dx = end[0] - root[0];
  const dy = end[1] - root[1];
  const reach = Math.min(upper + lower - 0.02, Math.max(Math.abs(upper - lower) + 0.02, Math.hypot(dx, dy)));
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const across = Math.sqrt(Math.max(0, upper * upper - along * along));
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return [
    root[0] + ux * along - uy * across * bend,
    root[1] + uy * along + ux * across * bend,
  ];
}

function paw(centre: Vec, rx: number, ry: number): CatPathCommand[] {
  const [x, y] = centre;
  return outline([
    [x - rx, y],
    [x - rx * 0.45, y + ry],
    [x + rx * 0.5, y + ry],
    [x + rx * 1.12, y + ry * 0.1],
    [x + rx * 0.7, y - ry * 0.95],
    [x - rx * 0.6, y - ry * 0.9],
  ]);
}

function frontLeg(shoulder: Vec, foot: CatFoot): CatPathCommand[] {
  const root: Vec = [shoulder[0] + 0.2, shoulder[1] - 0.4];
  const elbow = jointFor(root, foot.joint, 3.9, 3.9, -1);
  return [
    ...capsule(root, 1.95, elbow, 1.15),
    ...capsule(elbow, 1.15, foot.joint, 0.82),
    ...capsule(foot.joint, 0.82, foot.paw, 0.78),
    ...paw(foot.paw, 1.3, 0.78),
  ];
}

function hindLeg(hip: Vec, foot: CatFoot): CatPathCommand[] {
  const knee = jointFor(hip, foot.joint, 4.1, 4.1, 1);
  return [
    ...capsule(hip, 2.5, knee, 1.3),
    ...capsule(knee, 1.3, foot.joint, 0.8),
    ...capsule(foot.joint, 0.8, foot.paw, 0.72),
    ...paw(foot.paw, 1.3, 0.75),
  ];
}

function bezier(a: Vec, b: Vec, c: Vec, d: Vec, pieces: number): Vec[] {
  return Array.from({ length: pieces + 1 }, (_unused, i) => {
    const t = i / pieces;
    const s = 1 - t;
    return [
      s * s * s * a[0] + 3 * s * s * t * b[0] + 3 * s * t * t * c[0] + t * t * t * d[0],
      s * s * s * a[1] + 3 * s * s * t * b[1] + 3 * s * t * t * c[1] + t * t * t * d[1],
    ];
  });
}

// A smooth (Catmull-Rom) curve through the joints, tapering to the tip.
function tailOutline(tail: CatSkeleton["tail"]): CatPathCommand[] {
  const last = tail.length - 1;
  const at = (i: number): Vec => tail[Math.min(last, Math.max(0, i))]!;
  const point = (t: number): Vec => {
    const i = Math.min(last - 1, Math.floor(t * last));
    const u = t * last - i;
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k = [
      -u * u * u + 2 * u * u - u,
      3 * u * u * u - 5 * u * u + 2,
      -3 * u * u * u + 4 * u * u + u,
      u * u * u - u * u,
    ];
    return [0, 1].map((c) => (k[0]! * p0[c]! + k[1]! * p1[c]! + k[2]! * p2[c]! + k[3]! * p3[c]!) / 2) as unknown as Vec;
  };
  const radius = (t: number): number => 1.22 - 0.34 * t;
  const commands: CatPathCommand[] = [];
  const pieces = 12;
  for (let i = 0; i < pieces; i += 1) {
    const from = i / pieces;
    const to = (i + 1) / pieces;
    commands.push(...capsule(point(from), radius(from), point(to), radius(to)));
  }
  return commands;
}

function headOutlines(head: Vec, earsBack: number) {
  const [x, y] = head;
  const at = (dx: number, dy: number, sharp?: 1): Corner =>
    sharp === 1 ? [x + dx, y + dy, 1] : [x + dx, y + dy];
  const skull = outline([
    at(-3.3, 0.7),
    at(-2.1, 2.7),
    at(0.5, 3.3),
    at(2.5, 2.3),
    at(3.4, 0.6),
    at(4.35, -0.4),
    at(4.05, -1.35),
    at(2.7, -2.35),
    at(0.5, -3.05),
    at(-0.9, -3.75, 1),
    at(-1.55, -2.85),
    at(-3.05, -1.6),
  ]);
  const back = earsBack * 1.25;
  const nearEar = outline([
    at(-3.05, 1.6),
    at(-2.65 - back * 0.7, 4.2 - back * 0.3),
    at(-2.15 - back, 6.15 - back * 0.9, 1),
    at(-0.55 - back * 0.4, 4.7 - back * 0.45),
    at(0.55, 2.9),
    at(-1.2, 1.6),
  ]);
  const farEar = outline([
    at(0.1, 2.6),
    at(1.35 - back * 0.7, 4.55 - back * 0.3),
    at(2.75 - back, 5.75 - back * 0.9, 1),
    at(3.05 - back * 0.3, 3.7 - back * 0.4),
    at(2.95, 1.4),
    at(1.4, 1.6),
  ]);
  return { skull, nearEar, farEar };
}

function open(points: readonly Vec[]): CatPathCommand[] {
  const [start, c1, c2, end] = points as readonly [Vec, Vec, Vec, Vec];
  return [
    move(start[0], start[1]),
    { type: "cubic", x1: c1[0], y1: c1[1], x2: c2[0], y2: c2[1], x: end[0], y: end[1] },
  ];
}

// The tail-side edge of one tapered limb segment, as an open line.
function rearEdge(a: Vec, ra: number, b: Vec, rb: number): CatPathCommand[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const side = dy / length > 0 ? 1 : -1;
  const nx = (-dy / length) * side;
  const ny = (dx / length) * side;
  return [
    move(a[0] + nx * ra, a[1] + ny * ra),
    { type: "line", x: b[0] + nx * rb, y: b[1] + ny * rb },
  ];
}

function bounds(commands: readonly CatPathCommand[]): CatRect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const command of commands) {
    if (command.type === "close") {
      continue;
    }
    minX = Math.min(minX, command.x);
    minY = Math.min(minY, command.y);
    maxX = Math.max(maxX, command.x);
    maxY = Math.max(maxY, command.y);
  }
  return Object.freeze({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
}

export function drawCatSkeleton(skeleton: CatSkeleton): CatArtwork {
  const { hip, shoulder, arch, withers, head, earsBack, feet } = skeleton;
  const [nearHind, nearFront, farHind, farFront] = feet;
  const [hx, hy] = hip;
  const [sx, sy] = shoulder;
  const middle = (hy + sy) / 2;
  const torso = outline([
    [hx - 2.5, hy + 1.3],
    [hx - 0.9, hy + 3.9],
    [14.8 + (hx - 10.4) * 0.3, middle + 4.35 + arch],
    [sx - 1.1, sy + 5.25 + withers],
    [sx + 2, sy + 4.2],
    [sx + 2.9, sy + 1.2],
    [sx + 1.4, sy - 2],
    [15, Math.min(9, middle - 3.2)],
    [hx + 2.2, Math.min(9.4, hy - 3)],
    [hx - 1.6, hy - 2.3],
  ]);
  const { skull, nearEar, farEar } = headOutlines(head, earsBack);
  const neck = outline([
    [sx - 1.2, sy + 4.6 + withers],
    [sx + 0.7, sy + 5.3 + withers * 0.4],
    [head[0] - 2.8, head[1] - 0.2],
    [head[0] - 0.6, head[1] + 0.4],
    [head[0] + 0.9, head[1] - 2.4],
    [sx + 2.7, sy + 1.4],
    [sx, sy + 2.4],
  ]);
  const farHip: Vec = [hx + 0.9, hy + 0.1];
  const farShoulder: Vec = [sx + 0.9, sy + 0.2];
  // Everything near but the tail, so a live tail can be drawn instead.
  const bodyNear = [
    ...hindLeg(hip, nearHind),
    ...torso,
    ...neck,
    ...skull,
    ...nearEar,
    ...frontLeg(shoulder, nearFront),
  ];
  const near = [...tailOutline(skeleton.tail), ...bodyNear];
  const far = [
    ...farEar,
    ...hindLeg(farHip, farHind),
    ...frontLeg(farShoulder, farFront),
  ];
  const knee = jointFor(hip, nearHind.joint, 4.1, 4.1, 1);
  const elbow = jointFor([sx + 0.2, sy - 0.4], nearFront.joint, 3.9, 3.9, -1);
  // Short haunch and shoulder lines show the muscles rolling under the coat,
  // kept clear of the 한/A label.
  const detail = [
    ...open([
      [hx - 0.6, hy + 1.1],
      [hx + 0.9, hy + 0.9],
      [hx + 1.9, hy - 0.4],
      [(hx + knee[0]) / 2 + 1.2, Math.min(hy - 1.4, knee[1] + 0.6)],
    ]),
    ...open([
      [sx + 0.9, sy + 1.6],
      [sx + 1.3, sy + 0.7],
      [sx + 1, sy - 0.4],
      [(sx + elbow[0]) / 2 + 0.4, sy - 1.5],
    ]),
  ];
  // A fore paw tucked under the belly would otherwise melt into the hind leg.
  const tuckedPaw: CatPathCommand[] = [];
  if (nearFront.paw[1] > GROUND + 2.8 && nearFront.paw[0] < sx - 0.5) {
    const [px, py] = nearFront.paw;
    const top = open([
      [px - 1.25, py + 0.15],
      [px - 1.2, py - 1],
      [px + 0.9, py - 1.2],
      [px + 1.45, py + 0.1],
    ]);
    detail.push(...rearEdge(nearFront.joint, 0.82, nearFront.paw, 0.78), ...top);
    tuckedPaw.push(...top, { type: "close" });
  }
  const labelX = 14.8;
  const labelY = middle + 0.8;
  return Object.freeze({
    near,
    far,
    torso,
    cover: [...skull, ...nearEar, ...tuckedPaw],
    silhouetteBounds: bounds([...near, ...far]),
    languageBounds: Object.freeze({ x: labelX - 4.5, y: labelY - 4, width: 9, height: 8 }),
    drawn: Object.freeze({
      detail,
      bodyNear,
      headBounds: Object.freeze({ x: head[0] - 3.4, y: head[1] - 3.4, width: 7.8, height: 6.8 }),
      torsoBounds: Object.freeze({ x: hx - 2.5, y: 9.4, width: sx + 2.9 - (hx - 2.5), height: sy + 5.25 - 9.4 }),
      frontPawBounds: Object.freeze({ x: nearFront.paw[0] - 1.5, y: nearFront.paw[1] - 0.8, width: 3, height: 2 }),
      rearPawBounds: Object.freeze({ x: nearHind.paw[0] - 1.5, y: nearHind.paw[1] - 0.8, width: 3, height: 2 }),
    }),
  });
}

const PHASE_STEPS = 48;
const SIT_STEPS = 12;
const cache = new Map<string, CatArtwork>();

// The drawn pose at a gait phase; `sit` eases it down into a seated Cat.
export function catGaitArtwork(
  gait: CatGait,
  phase: number,
  sit = 0,
): CatArtwork {
  const { frame, settle } = poseSteps(phase, sit);
  const key = `${gait}:${frame}:${settle}`;
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  let skeleton = catGaitSkeleton(gait, frame / PHASE_STEPS);
  if (settle > 0) {
    skeleton = blendCatSkeleton(skeleton, seatedCatSkeleton(), ease(settle / SIT_STEPS));
  }
  const artwork = drawCatSkeleton(skeleton);
  cache.set(key, artwork);
  return artwork;
}

// The tail of the same pose, carried with its live lag and sway.
export function catGaitTail(
  gait: CatGait,
  phase: number,
  sit: number,
  pose: CatTailPose,
): CatPathCommand[] {
  const { frame, settle } = poseSteps(phase, sit);
  const skeleton = catGaitSkeleton(gait, frame / PHASE_STEPS);
  let tail = carriedTail(skeleton.tail[0]!, pose);
  if (settle > 0) {
    const seated = seatedCatSkeleton().tail;
    tail = tail.map((point, i) => mixVec(point, seated[i]!, ease(settle / SIT_STEPS)));
  }
  return tailOutline(tail);
}

function poseSteps(phase: number, sit: number): { frame: number; settle: number } {
  const finite = Number.isFinite(phase) ? phase : 0;
  return {
    frame: Math.round(frac(finite) * PHASE_STEPS) % PHASE_STEPS,
    settle: Math.round(Math.min(1, Math.max(0, sit || 0)) * SIT_STEPS),
  };
}
