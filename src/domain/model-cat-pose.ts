// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Poses the 3D cat from the companion rig: the artist's walk clip, a
// procedural rotary gallop, the artist's sit and paw-lick, and tail, head,
// ear and lid acting. Model space is +x forward, y up, paws on y = 0.

import type { Rig } from "./companion-motion";
import { POSE_STRIDE, type ModelCatAsset, type Pose } from "./model-cat-asset";
import { eyeOpen } from "./photo-kit";
import { tailAngle } from "./tail-motion";

export type Quat = readonly [number, number, number, number];
export type Point3 = readonly [number, number, number];

type Skeleton = Readonly<{
  index: ReadonlyMap<string, number>;
  subtree: readonly (readonly number[])[];
  head: readonly boolean[];
  // How late each joint joins the sit, 0 at the hips to 0.3 at the chest.
  delay: readonly number[];
  bind: Pose;
  walk: readonly Pose[];
}>;

const skeletons = new WeakMap<ModelCatAsset, Skeleton>();

export function skeletonOf(asset: ModelCatAsset): Skeleton {
  const cached = skeletons.get(asset);
  if (cached !== undefined) {
    return cached;
  }
  const count = asset.joints.length;
  const subtree: number[][] = Array.from({ length: count }, () => []);
  for (let j = 0; j < count; j += 1) {
    for (let k = j; k >= 0; k = asset.parents[k]!) {
      subtree[k]!.push(j);
    }
  }
  const index = new Map(asset.joints.map((name, j) => [name, j]));
  const head = new Array<boolean>(count).fill(false);
  for (const j of subtree[index.get("spine.006") ?? -1] ?? []) head[j] = true;
  // Graded along the body, so no crease opens between the parts.
  const delay = Array.from({ length: count }, (_unused, j) =>
    head[j] ? 0.3 : 0.25 * Math.min(1, Math.max(0, (asset.heads[j * 3]! + 0.17) / 0.33)),
  );
  const bind = new Float32Array(count * POSE_STRIDE);
  for (let j = 0; j < count; j += 1) {
    bind.set([0, 0, 0, 1, asset.heads[j * 3]!, asset.heads[j * 3 + 1]!, asset.heads[j * 3 + 2]!, 1, 1, 1, 0, 0, 0], j * POSE_STRIDE);
  }
  const size = count * POSE_STRIDE;
  const walk = Array.from({ length: asset.walk.frames }, (_unused, f) =>
    asset.walk.data.subarray(f * size, (f + 1) * size),
  );
  const skeleton: Skeleton = { index, subtree, head, delay, bind, walk };
  skeletons.set(asset, skeleton);
  return skeleton;
}

// --- Quaternions -------------------------------------------------------------

export function axisAngle(x: number, y: number, z: number, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
}
const aboutZ = (angle: number): Quat => axisAngle(0, 0, 1, angle);
const aboutY = (angle: number): Quat => axisAngle(0, 1, 0, angle);

function rotateVector([x, y, z, w]: Quat, vx: number, vy: number, vz: number): [number, number, number] {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

// --- Pose editing ------------------------------------------------------------

export function position(pose: Pose, j: number): Point3 {
  const o = j * POSE_STRIDE + 4;
  return [pose[o]!, pose[o + 1]!, pose[o + 2]!];
}

// Turns a joint and everything hanging from it about a point.
function rotate(pose: Pose, skeleton: Skeleton, name: string, q: Quat, pivot?: Point3): void {
  const root = skeleton.index.get(name);
  if (root === undefined) {
    return;
  }
  const [cx, cy, cz] = pivot ?? position(pose, root);
  for (const j of skeleton.subtree[root]!) {
    const o = j * POSE_STRIDE;
    const [x, y, z] = rotateVector(q, pose[o + 4]! - cx, pose[o + 5]! - cy, pose[o + 6]! - cz);
    pose[o + 4] = cx + x;
    pose[o + 5] = cy + y;
    pose[o + 6] = cz + z;
    const [ax, ay, az, aw] = q;
    const bx = pose[o]!;
    const by = pose[o + 1]!;
    const bz = pose[o + 2]!;
    const bw = pose[o + 3]!;
    pose[o] = aw * bx + ax * bw + ay * bz - az * by;
    pose[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
    pose[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
    pose[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }
}

function shift(pose: Pose, skeleton: Skeleton, name: string, dx: number, dy: number, dz: number): void {
  const root = skeleton.index.get(name);
  if (root === undefined) {
    return;
  }
  for (const j of skeleton.subtree[root]!) {
    const o = j * POSE_STRIDE + 4;
    pose[o] = pose[o]! + dx;
    pose[o + 1] = pose[o + 1]! + dy;
    pose[o + 2] = pose[o + 2]! + dz;
  }
}

// Mixes b into a, joint by joint.
function blend(a: Pose, b: Pose, weight: number | ((j: number) => number)): Pose {
  const out = new Float32Array(a.length);
  for (let j = 0, o = 0; o < a.length; j += 1, o += POSE_STRIDE) {
    const t = typeof weight === "number" ? weight : weight(j);
    const dot = a[o]! * b[o]! + a[o + 1]! * b[o + 1]! + a[o + 2]! * b[o + 2]! + a[o + 3]! * b[o + 3]!;
    const sign = dot < 0 ? -1 : 1;
    for (let k = 0; k < 4; k += 1) out[o + k] = a[o + k]! * (1 - t) + sign * b[o + k]! * t;
    const norm = Math.hypot(out[o]!, out[o + 1]!, out[o + 2]!, out[o + 3]!) || 1;
    for (let k = 0; k < 4; k += 1) out[o + k] = out[o + k]! / norm;
    for (let k = 4; k < POSE_STRIDE; k += 1) out[o + k] = a[o + k]! * (1 - t) + b[o + k]! * t;
  }
  return out;
}

const frac = (value: number): number => ((value % 1) + 1) % 1;
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (value: number): number => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

export function walkPose(asset: ModelCatAsset, phase: number): Pose {
  const { walk } = skeletonOf(asset);
  const at = frac(Number.isFinite(phase) ? phase : 0) * walk.length;
  const i = Math.floor(at) % walk.length;
  return blend(walk[i]!, walk[(i + 1) % walk.length]!, at - Math.floor(at));
}

// --- Gallop ------------------------------------------------------------------

export const GALLOP = Object.freeze({
  duty: 0.27,
  hindStride: 0.19,
  frontStride: 0.17,
  // When each paw touches down: a rotary gallop, hind pair then fore pair.
  offsets: { "r_toe.R": 0, "r_toe.L": 0.11, "f_toe.L": 0.45, "f_toe.R": 0.57 },
});

type Leg = Readonly<{ root: string; mid: string; end: string; paw: keyof typeof GALLOP.offsets; front: boolean }>;

const LEGS: readonly Leg[] = [
  { root: "thigh.R", mid: "shin.R", end: "foot.R", paw: "r_toe.R", front: false },
  { root: "thigh.L", mid: "shin.L", end: "foot.L", paw: "r_toe.L", front: false },
  { root: "upper_arm.L", mid: "forearm.L", end: "hand.L", paw: "f_toe.L", front: true },
  { root: "upper_arm.R", mid: "forearm.R", end: "hand.R", paw: "f_toe.R", front: true },
];

// Where a paw is relative to its resting spot during the gallop cycle: on the
// ground sweeping back, then lifted and swung forward.
export function gallopPaw(phase: number, offset: number, stride: number): Readonly<{ dx: number; dy: number; swing: number }> {
  const u = frac(phase - offset);
  if (u < GALLOP.duty) {
    return { dx: stride / 2 - (stride * u) / GALLOP.duty, dy: 0, swing: 0 };
  }
  const v = (u - GALLOP.duty) / (1 - GALLOP.duty);
  return {
    dx: -stride / 2 + stride * smooth(v),
    dy: 0.055 * Math.sin(Math.PI * v) ** 0.8,
    swing: Math.sin(Math.PI * v),
  };
}

// Two-bone reach in the side plane; elbows and hocks bend backwards.
function reach(pose: Pose, skeleton: Skeleton, leg: Leg, tx: number, ty: number, fold: number): void {
  const { index, bind } = skeleton;
  const root = index.get(leg.root)!;
  const mid = index.get(leg.mid)!;
  const end = index.get(leg.end)!;
  const span = (a: number, b: number): number => {
    const p = position(bind, a);
    const q = position(bind, b);
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  };
  const upper = span(root, mid);
  const lower = span(mid, end);
  const [rx, ry] = position(pose, root);
  const d = Math.min((upper + lower) * 0.997, Math.max(Math.abs(upper - lower) + 0.002, Math.hypot(tx - rx, ty - ry)));
  const bend = Math.acos(Math.min(1, Math.max(-1, (upper * upper + d * d - lower * lower) / (2 * upper * d))));
  const aim = Math.atan2(ty - ry, tx - rx) - bend;
  const [mx, my] = position(pose, mid);
  const first = aim - Math.atan2(my - ry, mx - rx);
  rotate(pose, skeleton, leg.root, aboutZ(first));
  const [nx, ny] = position(pose, mid);
  const [ex, ey] = position(pose, end);
  const second = Math.atan2(ty - ny, tx - nx) - Math.atan2(ey - ny, ex - nx);
  rotate(pose, skeleton, leg.mid, aboutZ(second));
  // The paw stays level on the ground and curls under in the swing.
  rotate(pose, skeleton, leg.end, aboutZ(-(first + second) + fold));
}

export function gallopPose(asset: ModelCatAsset, phase: number): Pose {
  const skeleton = skeletonOf(asset);
  const pose = skeleton.bind.slice();
  // +1 gathered with the back arched, -1 stretched out.
  const gather = Math.cos(2 * Math.PI * (phase - 0.92));
  rotate(pose, skeleton, "spine.001", aboutZ(0.17 * gather));
  rotate(pose, skeleton, "spine.003", aboutZ(-0.34 * gather));
  rotate(pose, skeleton, "spine.004", aboutZ(0.17 * gather));
  const pitch = 0.07 * Math.sin(2 * Math.PI * (phase - 0.05));
  rotate(pose, skeleton, "spine", aboutZ(pitch));
  rotate(pose, skeleton, "spine.005", aboutZ(-pitch * 0.8));
  // Airborne while gathered; low through the fore stance.
  shift(pose, skeleton, "spine", 0, -0.014 + 0.016 * (1 + gather), 0);
  for (const leg of LEGS) {
    const stride = leg.front ? GALLOP.frontStride : GALLOP.hindStride;
    const { dx, dy, swing } = gallopPaw(phase, GALLOP.offsets[leg.paw], stride);
    if (leg.front) {
      rotate(pose, skeleton, leg.root.replace("upper_arm", "shoulder"), aboutZ((0.3 * dx) / stride));
    }
    const rest = position(skeleton.bind, skeleton.index.get(leg.end)!);
    reach(pose, skeleton, leg, rest[0] + dx, rest[1] + dy, -1.15 * swing);
  }
  return pose;
}

// --- Acting ------------------------------------------------------------------

// The tail is posed as one curve: each segment has a heading (atan2 of z over
// x, pi being straight back) and an elevation, blended between standing and
// sitting and laid out as a chain from its base.
export const TAIL = Array.from({ length: 9 }, (_unused, i) => `tail.00${i + 1}`);

// Sitting, it curls round from the rump along the floor on the viewer's side,
// out past the thigh and forward to the front paws, its tip turned in and up.
// Facing left the viewer sees its other side, so it curls round that one.
const WRAPPED_HEADING = [1.75, 1.05, 0.5, 0.28, 0.16, 0.05, -0.15, -0.4, -0.65];
const WRAPPED_ELEVATION = [-0.25, -0.2, -0.1, 0, 0, 0.05, 0.2, 0.5, 0.8];

export type TailSegment = Readonly<{ heading: number; elevation: number }>;

export function tailShape(rig: Rig, sit: number): TailSegment[] {
  // Sitting down, the plume swings up as the haunches drop, turns round while
  // raised, then comes down to the paws: never pointing flat at the viewer,
  // where it would show as a ball.
  const turn = smooth((sit - 0.55) / 0.25);
  const lie = smooth((sit - 0.55) / 0.45);
  const raise = 1.5 * Math.sin(Math.PI * smooth((sit - 0.3) / 0.65));
  const angle = tailAngle(rig);
  // Head-on it curves further aside, to show beside the head.
  const headOn = 1 - Math.min(1, Math.abs(rig.facing));
  // How far it curls round the other side; while changing over it swings behind.
  const mirror = 1 - smooth((rig.facing + 0.7) / 0.4);
  return TAIL.map((_name, i) => {
    const s = (i + 0.5) / TAIL.length;
    const carried = angle(s);
    // A little higher than the drawn tails, to keep its plume inside the window;
    // head-on it leans lower and aside, so it never stands like a rod.
    let elevation = carried.lift + 0.15 - 0.45 * headOn * s;
    // Pi is straight back; a swing turns it toward the viewer.
    let heading = Math.PI - carried.swing - 1.5 * headOn * s;
    const flick = i >= 6 ? 0.35 * Math.max(0, Math.sin(rig.timeSec * 1.7)) ** 4 : 0;
    const around = WRAPPED_HEADING[i]! + flick;
    heading += (around + (2 * Math.PI - 2 * around) * mirror - heading) * turn;
    elevation += (WRAPPED_ELEVATION[i]! - elevation) * lie + raise * (0.3 + 0.7 * s);
    return { heading, elevation };
  });
}

function multiply([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

// Each segment keeps its bind length, stretched a little to reach round when
// seated; its joint turns the straight-back bind direction to the segment's
// heading and elevation.
function layTail(pose: Pose, skeleton: Skeleton, shape: readonly TailSegment[], stretch: number): void {
  shape.forEach(({ heading, elevation }, i) => {
    const j = skeleton.index.get(TAIL[i]!)!;
    const q = multiply(aboutY(Math.PI - heading), aboutZ(-elevation));
    pose.set(q, j * POSE_STRIDE);
    pose.set([1, 1, 1, 0, 0, 0], j * POSE_STRIDE + 7);
    if (i + 1 < TAIL.length) {
      const next = skeleton.index.get(TAIL[i + 1]!)!;
      const from = position(skeleton.bind, j);
      const to = position(skeleton.bind, next);
      const [x, y, z] = rotateVector(q, to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      const at = position(pose, j);
      // Lying down, it rests on the floor rather than sinking into it.
      pose.set([at[0] + x * stretch, Math.max(0.022, at[1] + y * stretch), at[2] + z * stretch], next * POSE_STRIDE + 4);
    }
  });
}

// Sat down, the head bobbing while it washes a paw.
function sitPose(asset: ModelCatAsset, skeleton: Skeleton, rig: Rig, licking: number): Pose {
  const pose = licking <= 0 ? asset.sit.slice() : blend(asset.sit, asset.lick, licking);
  if (licking > 0) {
    rotate(pose, skeleton, "spine.006", aboutZ(0.09 * licking * Math.sin(rig.timeSec * 2 * Math.PI * 2.4)));
  }
  return pose;
}

// Every few seconds of sitting, a paw gets washed. 0..1.
export function lickAmount(idleFor: number): number {
  const since = idleFor - 4.5;
  if (!(since > 0)) {
    return 0;
  }
  const t = since % 9.5;
  return t < 3 ? smooth(Math.min(t, 3 - t) / 0.5) : 0;
}

// How far forward the whole cat stands, in model units.
const FORWARD = 0.045;

export type ModelCatPose = Readonly<{
  pose: Pose;
  // How far into the sit, and into the paw-lick, for the vertex correction.
  sit: number;
  lick: number;
}>;

// How open the eyes are: 1 relaxed, 0 closed, over 1 wide. Blinking, contented
// just after stopping, asleep after a long rest, wide when startled.
export function eyesOpen(rig: Rig): number {
  return eyeOpen(
    rig.blink,
    rig.stoppedAgo < 0.9 && rig.moveWeight < 0.5,
    rig.idleFor > 14,
    rig.startledAgo < 0.6,
  );
}

// The lids carry the eyes' openness, rolling over the eyeballs: the upper comes
// down to meet the lower, the middle of each moving most.
function moveLids(pose: Pose, skeleton: Skeleton, open: number): void {
  const close = 1 - Math.min(1, open);
  const wide = Math.max(0, open - 1) / 0.15;
  for (const side of ["L", "R"]) {
    const eye = skeleton.index.get(`ORG-eye.${side}`);
    if (eye === undefined) continue;
    const centre = position(pose, eye);
    const o = eye * POSE_STRIDE;
    const turn: Quat = [pose[o]!, pose[o + 1]!, pose[o + 2]!, pose[o + 3]!];
    const [x, y, z] = rotateVector(turn, 0, 0, 1);
    const [fx, fy, fz] = rotateVector(turn, 1, 0, 0);
    // The inner corner lags a little when half closed, so it looks content
    // rather than cross.
    for (const [lid, part, closed] of [["", 0.9, close], [".001", 1, close], [".002", 0.95, close ** 1.7]] as const) {
      const shut = part * closed;
      rotate(pose, skeleton, `lid.T.${side}${lid}`, axisAngle(x, y, z, -0.92 * shut + 0.08 * part * wide), centre);
      rotate(pose, skeleton, `lid.B.${side}${lid}`, axisAngle(x, y, z, 0.38 * shut - 0.04 * part * wide), centre);
      // The upper lid meets the lower from just in front of it.
      shift(pose, skeleton, `lid.T.${side}${lid}`, fx * 0.0008 * shut, fy * 0.0008 * shut, fz * 0.0008 * shut);
    }
  }
}

export function poseModelCat(asset: ModelCatAsset, rig: Rig): ModelCatPose {
  const skeleton = skeletonOf(asset);
  const move = clamp01(rig.moveWeight);
  const run = clamp01(rig.runWeight);
  const still = 1 - move;
  let pose = skeleton.bind.slice();
  if (move > 0.001) {
    let gait = run < 0.999 ? walkPose(asset, rig.phase) : gallopPose(asset, rig.phase);
    if (run > 0.001 && run < 0.999) {
      gait = blend(gait, gallopPose(asset, rig.phase), run);
    }
    pose = blend(pose, gait, move);
  }

  const sit = clamp01(rig.sit);
  const licking = sit > 0.95 ? lickAmount(rig.idleFor) : 0;
  if (sit > 0.001) {
    // The hindquarters fold first, then the chest rises and the head settles.
    pose = blend(pose, sitPose(asset, skeleton, rig, licking), (j) => {
      const delay = skeleton.delay[j]!;
      return smooth((sit - delay) / (1 - delay));
    });
  }
  layTail(pose, skeleton, tailShape(rig, sit), 1 + 0.16 * smooth(sit));

  // Breathing, looking about, ear twitches and blinks.
  const breath = Math.sin((rig.timeSec * 2 * Math.PI) / 2.8) * 0.013 * still;
  rotate(pose, skeleton, "spine.002", aboutZ(breath));
  rotate(pose, skeleton, "spine.004", aboutZ(-breath));
  const gaze = rig.look * (1 - licking);
  rotate(pose, skeleton, "spine.004", aboutY(-0.22 * gaze));
  rotate(pose, skeleton, "spine.006", aboutY(-0.26 * gaze));
  rotate(pose, skeleton, "ear.L", axisAngle(1, 0, 0, -0.35 * rig.twitch));
  moveLids(pose, skeleton, eyesOpen(rig));

  // Startled: a hop with the back arched (the tail goes bolt upright).
  if (rig.startledAgo < 0.7) {
    const jolt = Math.sin(Math.PI * Math.min(1, rig.startledAgo / 0.7));
    rotate(pose, skeleton, "spine.001", aboutZ(0.28 * jolt));
    rotate(pose, skeleton, "spine.003", aboutZ(-0.52 * jolt));
    rotate(pose, skeleton, "spine.004", aboutZ(0.24 * jolt));
    shift(pose, skeleton, "spine", 0, 0.028 * jolt, 0);
  }

  // A slight give through the body: squash on landings, lean into motion.
  const squash = Math.max(-0.2, Math.min(0.2, rig.squash)) * 0.3;
  const lean = Math.max(-0.2, Math.min(0.2, rig.lean)) * 0.35;
  rotate(pose, skeleton, "spine", aboutZ(-lean), [0, 0, 0]);
  if (squash !== 0) {
    for (let o = 4; o < pose.length; o += POSE_STRIDE) {
      pose[o] = pose[o]! * (1 + squash * 0.6);
      pose[o + 1] = pose[o + 1]! * (1 - squash);
    }
  }
  // It stands a little forward in the window, leaving room for the plume.
  for (let o = 4; o < pose.length; o += POSE_STRIDE) {
    pose[o] = pose[o]! + FORWARD;
  }
  return { pose, sit: smooth(sit), lick: licking };
}

// --- Skinning matrices -------------------------------------------------------

// Rows of each joint's 3x4 matrix (model space at bind to posed).
export function boneMatrices(asset: ModelCatAsset, pose: Pose): Float32Array {
  const count = asset.joints.length;
  const out = new Float32Array(count * 12);
  for (let j = 0; j < count; j += 1) {
    const o = j * POSE_STRIDE;
    const x = pose[o]!;
    const y = pose[o + 1]!;
    const z = pose[o + 2]!;
    const w = pose[o + 3]!;
    const r = [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
    ];
    const s = [
      pose[o + 7]!, pose[o + 10]!, pose[o + 11]!,
      pose[o + 10]!, pose[o + 8]!, pose[o + 12]!,
      pose[o + 11]!, pose[o + 12]!, pose[o + 9]!,
    ];
    const h = [asset.heads[j * 3]!, asset.heads[j * 3 + 1]!, asset.heads[j * 3 + 2]!];
    for (let row = 0; row < 3; row += 1) {
      const at = j * 12 + row * 4;
      let moved = 0;
      for (let column = 0; column < 3; column += 1) {
        const value = r[row * 3]! * s[column]! + r[row * 3 + 1]! * s[3 + column]! + r[row * 3 + 2]! * s[6 + column]!;
        out[at + column] = value;
        moved += value * h[column]!;
      }
      out[at + 3] = pose[o + 4 + row]! - moved;
    }
  }
  return out;
}
