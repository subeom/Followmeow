// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The Cat's tail as a living chain: how it is carried for what the Cat is
// doing, and how it lags, swings and settles behind the body. Angles run base
// to tip. Lift is the elevation from straight back (positive up, past upright
// it curls forward); swing is sideways, positive toward the viewer.

export const TAIL_NODES = 6;

export type TailSway = Readonly<{
  lift: readonly number[];
  swing: readonly number[];
}>;

export const STILL_TAIL: TailSway = Object.freeze({
  lift: Object.freeze(new Array<number>(TAIL_NODES).fill(0)),
  swing: Object.freeze(new Array<number>(TAIL_NODES).fill(0)),
});

// Icons frame the whole drawing, so there the tail is curled up close and
// doesn't shrink the Cat.
export const CURLED_TAIL: TailSway = Object.freeze({
  lift: Object.freeze([0.45, 0.5, 0.55, 0.55, 0.5, 0.4]),
  swing: STILL_TAIL.swing,
});

export type TailDrive = Readonly<{
  // View units per second, forward the way the Cat faces and upward.
  forward: number;
  rise: number;
  // Nose-up body tilt in radians.
  pitch: number;
  // -1..1, through zero in a turn.
  facing: number;
  phase: number;
  moveWeight: number;
  runWeight: number;
  timeSec: number;
  // 0..1; wrapped round the paws it mostly rests.
  sit: number;
}>;

// Relaxed, not held up like a mast: out low behind the rump, curving up, the
// tip curled over. Higher walking, rising and trailing its tip back at a run,
// arched when startled.
const STAND = [-0.22, 0.02, 0.4, 0.9, 1.45, 2.1];
const WALK = [-0.05, 0.25, 0.6, 1, 1.45, 2.05];
const RUN = [0.3, 0.6, 0.9, 1.0, 0.8, 0.4];
const STARTLED = [0.95, 1.2, 1.4, 1.65, 2, 2.4];
// Curved to one side toward the tip, so head-on it never stands as a rod.
const BEND = [0, 0.05, 0.15, 0.3, 0.45, 0.6];

const STIFFNESS = 19 * 19;
const DAMPING = 2 * 0.4 * 19;
// How long a change of speed or a turn takes to reach the tail.
const SPEED_LAG = 0.1;
const TURN_LAG = 0.12;
// How much of a tilt the tail keeps its own direction through.
const INERTIA = 0.7;
// Speed change that bends it fully, in view units per second.
const FULL_PUSH = 26;
const LIMIT = 1.1;
const SLICE = 0.012;

// Interpolates a per-node profile at s, 0 at the base to 1 at the tip.
export function sampleTail(values: readonly number[], s: number): number {
  const last = values.length - 1;
  const at = Math.min(last, Math.max(0, s * values.length - 0.5));
  const i = Math.floor(at);
  const next = values[Math.min(last, i + 1)]!;
  return values[i]! + (next - values[i]!) * (at - i);
}

export type TailCarriage = Readonly<{
  moveWeight: number;
  runWeight: number;
  startledAgo: number;
}>;

export function tailCarriage(
  { moveWeight, runWeight, startledAgo }: TailCarriage,
  s: number,
): Readonly<{ lift: number; swing: number }> {
  const move = clamp(moveWeight, 0, 1);
  const run = clamp(runWeight, 0, 1) * move;
  const startle =
    startledAgo < 0.7 ? Math.sqrt(Math.sin((Math.max(0, startledAgo) / 0.7) * Math.PI)) : 0;
  const moving = mix(sampleTail(WALK, s), sampleTail(RUN, s), run);
  const lift = mix(mix(sampleTail(STAND, s), moving, move), sampleTail(STARTLED, s), startle);
  return { lift, swing: sampleTail(BEND, s) * (1 - 0.6 * run) * (1 - startle) };
}

// The carriage with the lag and sway on top, at any point along the tail.
export function tailAngle(
  rig: TailCarriage & Readonly<{ tail: TailSway }>,
): (s: number) => Readonly<{ lift: number; swing: number }> {
  return (s) => {
    const carried = tailCarriage(rig, s);
    return {
      lift: carried.lift + sampleTail(rig.tail.lift, s),
      swing: carried.swing + sampleTail(rig.tail.swing, s),
    };
  };
}

// Eases x back inside the window edge, so a streaming tail bends instead of
// being cut off.
export function keepTailInside(x: number, edge: number, soft = 1.5): number {
  return x >= edge + soft ? x : edge + soft * Math.exp((x - edge - soft) / soft);
}

// Points of a tail laid out from its base as a chain of segments: x forward,
// y down, z toward the viewer of the side pose.
export function tailPoints(
  base: readonly [number, number, number],
  lengths: readonly number[],
  angle: (s: number) => Readonly<{ lift: number; swing: number }>,
): [number, number, number][] {
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const points: [number, number, number][] = [[base[0], base[1], base[2]]];
  let along = 0;
  for (const length of lengths) {
    const { lift, swing } = angle((along + length / 2) / total);
    along += length;
    const [x, y, z] = points.at(-1)!;
    points.push([
      x - length * Math.cos(lift) * Math.cos(swing),
      y - length * Math.sin(lift),
      z + length * Math.cos(lift) * Math.sin(swing),
    ]);
  }
  return points;
}

// Swings the chain aside, foreshortening it, only as far as needed to stay clear
// of the window edge at x = edge: it keeps its height and curve. drawnX is where
// a point's x lands after any later body transform.
export function tailPointsInside(
  base: readonly [number, number, number],
  lengths: readonly number[],
  angle: (s: number) => Readonly<{ lift: number; swing: number }>,
  edge: number,
  drawnX: (x: number, y: number) => number = (x) => x,
): [number, number, number][] {
  const aside = (by: number): [number, number, number][] =>
    tailPoints(base, lengths, (s) => {
      const { lift, swing } = angle(s);
      const turned = Math.max(Math.abs(swing), Math.min(1.5, Math.abs(swing) + by));
      return { lift, swing: swing < 0 ? -turned : turned };
    });
  const clear = (points: [number, number, number][]): boolean =>
    points.every(([x, y]) => drawnX(x, y) >= edge);
  const loose = aside(0);
  if (clear(loose)) return loose;
  let low = 0;
  let high = 1.5;
  for (let i = 0; i < 8; i += 1) {
    const middle = (low + high) / 2;
    if (clear(aside(middle))) high = middle;
    else low = middle;
  }
  return aside(high);
}

// A polyline re-divided into count equal segments, for poses given as points.
export function resamplePath(
  points: readonly (readonly number[])[],
  count: number,
): number[][] {
  const lengths = points.slice(1).map((p, i) => Math.hypot(...p.map((c, k) => c - points[i]![k]!)));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return Array.from({ length: count + 1 }, (_unused, n) => {
    let left = (n / count) * total;
    let i = 0;
    while (i < lengths.length - 1 && left > lengths[i]!) left -= lengths[i++]!;
    const t = lengths[i]! > 0 ? Math.min(1, left / lengths[i]!) : 0;
    return points[i]!.map((c, k) => c + (points[i + 1]![k]! - c) * t);
  });
}

// A damped spring chain: each node follows the one before it, pushed by the
// body's changes of speed, turns and tilt, so the tip trails and overshoots.
export class TailMotion {
  private readonly lift = chain();
  private readonly swing = chain();
  private slow: { forward: number; rise: number; pitch: number; facing: number } | null = null;

  // A change of facing keeps the world velocity, mirrored, so it gives no jolt.
  turn(): void {
    if (this.slow !== null) {
      this.slow.forward = -this.slow.forward;
    }
  }

  step(drive: TailDrive, seconds: number): TailSway {
    const total = Number.isFinite(seconds) ? clamp(seconds, 0, 0.25) : 0;
    const slices = Math.max(1, Math.ceil(total / SLICE));
    for (let i = 0; i < slices; i += 1) {
      this.advance(drive, total / slices);
    }
    return Object.freeze({ lift: [...this.lift.angle], swing: [...this.swing.angle] });
  }

  private advance(drive: TailDrive, dt: number): void {
    const forward = finite(drive.forward);
    const rise = finite(drive.rise);
    const pitch = finite(drive.pitch);
    const facing = finite(drive.facing);
    const slow = (this.slow ??= { forward, rise, pitch, facing });
    const toward = (from: number, to: number, lag: number): number =>
      to + (from - to) * Math.exp(-dt / lag);
    slow.forward = toward(slow.forward, forward, SPEED_LAG);
    slow.rise = toward(slow.rise, rise, SPEED_LAG);
    slow.facing = toward(slow.facing, facing, TURN_LAG);
    // By inertia it keeps pointing where it did while the body tips under it.
    const tipped = pitch - slow.pitch;
    slow.pitch = pitch;
    for (let i = 0; i < TAIL_NODES; i += 1) {
      this.lift.angle[i] = clamp(this.lift.angle[i]! + INERTIA * tipped, -LIMIT, LIMIT);
    }

    const move = clamp(finite(drive.moveWeight), 0, 1);
    const run = clamp(finite(drive.runWeight), 0, 1) * move;
    const rest = 1 - 0.75 * clamp(finite(drive.sit), 0, 1);
    const phase = finite(drive.phase) * 2 * Math.PI;
    const time = finite(drive.timeSec) * 2 * Math.PI;
    const faster = clamp((forward - slow.forward) / FULL_PUSH, -1, 1);
    const climbing = clamp((rise - slow.rise) / FULL_PUSH, -1, 1);
    const turning = clamp((facing - slow.facing) / 1.2, -1, 1);
    // Tipped, it stays a little toward level, more nose down, where it would
    // rise out of view.
    const liftBase =
      (pitch < 0 ? 0.6 : 0.3) * pitch +
      move * (0.07 * Math.sin(2 * phase) * (1 - run) + 0.18 * Math.sin(phase - 0.8) * run) +
      (1 - move) * rest * 0.08 * Math.sin(0.17 * time + 1.3);
    const swingBase =
      move * (1 - run) * 0.16 * Math.sin(phase) + (1 - move) * rest * 0.24 * Math.sin(0.21 * time);
    pull(this.lift, liftBase, rest * (-0.22 * faster - 0.14 * climbing), dt);
    pull(this.swing, swingBase, rest * -0.26 * turning, dt);
  }
}

type Chain = { angle: number[]; speed: number[] };

function chain(): Chain {
  return {
    angle: new Array<number>(TAIL_NODES).fill(0),
    speed: new Array<number>(TAIL_NODES).fill(0),
  };
}

// The push weighs more toward the tip, so a steady one curves the tail.
function pull(nodes: Chain, base: number, push: number, dt: number): void {
  let target = base;
  for (let i = 0; i < TAIL_NODES; i += 1) {
    const angle = nodes.angle[i]!;
    const speed =
      nodes.speed[i]! +
      (STIFFNESS * (target - angle + (push * (i + 1)) / TAIL_NODES) - DAMPING * nodes.speed[i]!) * dt;
    const next = clamp(angle + speed * dt, -LIMIT, LIMIT);
    nodes.speed[i] = next === angle + speed * dt ? speed : 0;
    nodes.angle[i] = next;
    target = next;
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
