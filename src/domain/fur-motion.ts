// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The long coat's follow-through. The hair tips lag behind the body on a loose,
// underdamped spring: they stream back at a run, swing on past and settle when
// it stops, trail turns, tilts and the tail, bounce with each step and stir
// gently at rest. A short history makes the wave run from head to tail.

import type { TailSway } from "./tail-motion";

type Vec3 = readonly [number, number, number];

export const FUR_SAMPLES = 8;
const SPACING = 0.03;

export type FurSway = Readonly<{
  // How far the tips are bent, in hair lengths, in the body's frame (x forward,
  // y up, z toward the viewer of the side view): newest first, SPACING apart.
  trail: readonly Vec3[];
  // Extra trailing of the plume from the tail's own swinging.
  tail: Vec3;
}>;

export const STILL_FUR: FurSway = Object.freeze({
  trail: Object.freeze(Array.from({ length: FUR_SAMPLES }, () => Object.freeze([0, 0, 0]) as Vec3)),
  tail: Object.freeze([0, 0, 0]) as Vec3,
});

export type FurDrive = Readonly<{
  // View units per second across the desktop, right and up.
  velocity: number;
  rise: number;
  pitch: number;
  // -1 (facing left) to 1 (right), through zero head-on in a turn.
  facing: number;
  phase: number;
  moveWeight: number;
  runWeight: number;
  timeSec: number;
  sit: number;
  tail: TailSway;
}>;

const FREQUENCY = 2 * Math.PI * 2.2;
const STIFFNESS = FREQUENCY * FREQUENCY;
// Loose, so it swings past once or twice before it settles.
const DAMPING = 2 * 0.17 * FREQUENCY;
// The speed at which the coat streams fully, in view units per second.
const FULL_SPEED = 260;
const STREAM = 1;
// The hair's inertia against a change of speed, strong when braking so the
// gentle stop still swings the coat past, soft when speeding up; acceleration
// is capped so a jump does not whip it. Then a turn, and the lag of a tilt.
const KICK = 24;
const BRAKE_KICK = 120;
const MAX_ACCEL = 420;
const TURN_KICK = 4;
const INERTIA = 0.7;
const TAIL_TRAIL = 0.1;
const LIMIT = 1.4;
const SLICE = 0.012;

// The tip bend at s, 0 at the head to 1 at the tail's tip: later the further back.
export function sampleFur(sway: FurSway, s: number): Vec3 {
  const at = Math.min(1, Math.max(0, s)) * (FUR_SAMPLES - 1);
  const i = Math.floor(at);
  const a = sway.trail[i]!;
  const b = sway.trail[Math.min(FUR_SAMPLES - 1, i + 1)]!;
  return [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * (at - i)) as unknown as Vec3;
}

type Previous = { velocity: number; rise: number; pitch: number; facing: number; lift: number; swing: number };

// The body's heading as it turns: 0 facing right, a quarter turn head-on.
const heading = (facing: number): number => ((1 - Math.max(-1, Math.min(1, facing))) / 2) * Math.PI;

// Desktop axes (right, up, toward the viewer) seen from a body heading that way,
// and back again.
const toBody = ([x, y, z]: Vec3, turn: number): Vec3 => [
  x * Math.cos(turn) + z * Math.sin(turn),
  y,
  z * Math.cos(turn) - x * Math.sin(turn),
];
const toDesktop = (body: Vec3, turn: number): Vec3 => toBody(body, -turn);

export class FurMotion {
  // The bend and its speed in desktop axes, so turning round needs no jump.
  private bend: [number, number, number] = [0, 0, 0];
  private speed: [number, number, number] = [0, 0, 0];
  private previous: Previous | null = null;
  private trailing = [0, 0];
  private history: { at: number; bend: Vec3 }[] = [];
  private clock = 0;

  step(drive: FurDrive, seconds: number): FurSway {
    const total = Number.isFinite(seconds) ? Math.min(0.25, Math.max(0, seconds)) : 0;
    const slices = Math.max(1, Math.ceil(total / SLICE));
    for (let i = 0; i < slices; i += 1) {
      this.advance(drive, total / slices);
    }
    const turn = heading(finite(drive.facing));
    const trail = Array.from({ length: FUR_SAMPLES }, (_unused, i) => toBody(this.past(this.clock - i * SPACING), turn));
    const [lift, swing] = this.trailing as [number, number];
    return Object.freeze({
      trail,
      tail: [0, clamp(-TAIL_TRAIL * lift, LIMIT), clamp(-TAIL_TRAIL * swing, LIMIT)] as Vec3,
    });
  }

  private advance(drive: FurDrive, dt: number): void {
    const move = unit(drive.moveWeight);
    const run = unit(drive.runWeight) * move;
    const now: Previous = {
      velocity: finite(drive.velocity),
      rise: finite(drive.rise),
      pitch: finite(drive.pitch),
      facing: finite(drive.facing),
      lift: finite(drive.tail.lift.at(-1) ?? 0),
      swing: finite(drive.tail.swing.at(-1) ?? 0),
    };
    const previous = this.previous ?? now;
    // Window speeds are sampled from whole pixels, so ease them a little.
    const ease = 1 - Math.exp(-dt / 0.07);
    const velocity = previous.velocity + (now.velocity - previous.velocity) * ease;
    const rise = previous.rise + (now.rise - previous.rise) * ease;
    const kick = (before: number, after: number): number =>
      ((Math.abs(after) < Math.abs(before) ? BRAKE_KICK : KICK) * clamp(after - before, MAX_ACCEL * dt)) / FULL_SPEED;
    this.speed[0] -= kick(previous.velocity, velocity);
    this.speed[1] -= kick(previous.rise, rise);
    // Swinging round flings the hair out sideways; by inertia the tips also
    // stay where they were while the body tips under them.
    const turn = heading(now.facing);
    const [flingX, , flingZ] = toDesktop([0, 0, -TURN_KICK * (now.facing - previous.facing)], turn);
    this.speed[0] += flingX;
    this.speed[2] += flingZ;
    const tipped = -INERTIA * (now.pitch - previous.pitch);
    const tip = (vector: Vec3): [number, number, number] => {
      const [x, y, z] = toBody(vector, turn);
      const [cos, sin] = [Math.cos(tipped), Math.sin(tipped)];
      return [...toDesktop([x * cos - y * sin, x * sin + y * cos, z], turn)];
    };
    this.bend = tip(this.bend);
    this.speed = tip(this.speed);
    if (dt > 0) {
      const rate = [(now.lift - previous.lift) / dt, (now.swing - previous.swing) / dt];
      const blend = 1 - Math.exp(-dt / 0.05);
      this.trailing = this.trailing.map((value, i) => value + (clamp(rate[i]!, 14) - value) * blend);
    }
    this.previous = { ...now, velocity, rise };

    const phase = finite(drive.phase) * 2 * Math.PI;
    const t = finite(drive.timeSec) * 2 * Math.PI;
    // A gentle breeze, kept slow so it never flickers.
    const breeze = 1 - 0.6 * move;
    const target = [
      -STREAM * clamp(velocity / FULL_SPEED, 1.2) + breeze * 0.13 * Math.sin(0.33 * t + 4),
      -0.7 * STREAM * clamp(rise / FULL_SPEED, 1) +
        move * (0.2 * Math.sin(2 * phase) * (1 - run) + 0.35 * Math.sin(phase) * run) +
        breeze * 0.1 * Math.sin(0.57 * t + 2) -
        0.12 * unit(drive.sit),
      breeze * (0.2 * Math.sin(0.4 * t) + 0.06 * Math.sin(1.05 * t + 0.7)),
    ];
    for (const axis of [0, 1, 2] as const) {
      this.speed[axis] +=
        (STIFFNESS * (target[axis]! - this.bend[axis]) - DAMPING * this.speed[axis]) * dt;
      const next = this.bend[axis] + this.speed[axis] * dt;
      this.bend[axis] = clamp(next, LIMIT);
      if (this.bend[axis] !== next) this.speed[axis] = 0;
    }
    this.clock += dt;
    this.history.push({ at: this.clock, bend: [...this.bend] });
    while (this.history.length > 2 && this.history[1]!.at < this.clock - FUR_SAMPLES * SPACING) {
      this.history.shift();
    }
  }

  // The bend as it was at a past time.
  private past(at: number): Vec3 {
    const history = this.history;
    let i = history.length - 1;
    while (i > 0 && history[i - 1]!.at >= at) i -= 1;
    const after = history[i];
    if (after === undefined) return [0, 0, 0];
    const before = history[i - 1];
    if (before === undefined || after.at <= at) return after.bend;
    const t = (at - before.at) / (after.at - before.at);
    return [0, 1, 2].map((k) => before.bend[k]! + (after.bend[k]! - before.bend[k]!) * t) as unknown as Vec3;
  }
}

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

function unit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}
