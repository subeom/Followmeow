// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Stateful performance layer for the rigged companions: gait phase driven by
// travelled distance, feet anchored to the desktop while planted, eased state
// weights, springs for follow-through, turns and the timers behind blinks,
// fidgets and reactions. Units are view-box units.

import type { RigSpecies } from "./companion-art";
import { FurMotion, STILL_FUR, type FurSway } from "./fur-motion";
import { STILL_TAIL, TailMotion, type TailSway } from "./tail-motion";
import type { MotionState } from "./types";

export const GROUND_Y = 26;

export type FootSpec = Readonly<{
  // Standing position along the body.
  x: number;
  // Phase offsets within the walking and running cycles.
  walk: number;
  run: number;
  lift: number;
}>;

export type GaitProfile = Readonly<{
  // Horizontal distance a foot covers while planted.
  sweep: number;
  walkDuty: number;
  runDuty: number;
  walkHz: number;
  runHz: number;
  feet: readonly FootSpec[];
}>;

// Hind far, front far, hind near, front near.
function quadruped(
  positions: readonly [number, number, number, number],
  lift: number,
): FootSpec[] {
  const walk = [0, 0.5, 0.75, 0.25];
  const gallop = [0, 0.12, 0.5, 0.62];
  return positions.map((x, i) => ({ x, walk: walk[i]!, run: gallop[i]!, lift }));
}

// Near then far, half a cycle apart.
function biped(near: number, far: number, lift: number): FootSpec[] {
  return [
    { x: near, walk: 0, run: 0, lift },
    { x: far, walk: 0.5, run: 0.5, lift },
  ];
}

// Where a sitting Cat's paws rest, in the gait profile's order.
const SEATED_PAWS: readonly number[] = [12, 16.4, 13.2, 18.6];

const FLOATING = {
  sweep: 5,
  walkDuty: 0.62,
  runDuty: 0.34,
  feet: [],
} as const;

export const GAITS: Readonly<Record<RigSpecies, GaitProfile>> = {
  cat: {
    sweep: 5.6, walkDuty: 0.62, runDuty: 0.34, walkHz: 2.3, runHz: 3,
    feet: quadruped([9, 17, 11, 19.2], 1.8),
  },
  fox: {
    sweep: 5.4, walkDuty: 0.62, runDuty: 0.34, walkHz: 2.4, runHz: 3,
    feet: quadruped([8.6, 17.4, 10.8, 19.4], 1.8),
  },
  bunny: {
    sweep: 4.6, walkDuty: 0.48, runDuty: 0.26, walkHz: 2.1, runHz: 2.5,
    feet: [
      { x: 9.8, walk: 0, run: 0, lift: 1 },
      { x: 18.6, walk: -0.08, run: -0.08, lift: 1 },
    ],
  },
  penguin: {
    sweep: 3.6, walkDuty: 0.6, runDuty: 0.5, walkHz: 2.3, runHz: 2,
    feet: biped(17.4, 12.6, 1.8),
  },
  owl: {
    sweep: 6.6, walkDuty: 0.58, runDuty: 0.42, walkHz: 2.1, runHz: 3.2,
    feet: biped(16.4, 14, 3),
  },
  dragon: {
    sweep: 5.2, walkDuty: 0.62, runDuty: 0.4, walkHz: 1.9, runHz: 2.4,
    feet: biped(15.6, 11.4, 2.2),
  },
  robot: {
    sweep: 6.6, walkDuty: 0.56, runDuty: 0.38, walkHz: 1.9, runHz: 2.8,
    feet: biped(16.8, 14, 3.2),
  },
  ghost: { ...FLOATING, walkHz: 1.1, runHz: 1.8 },
  jellyfish: { ...FLOATING, walkHz: 1.25, runHz: 1.9 },
  axolotl: {
    sweep: 3.6, walkDuty: 0.66, runDuty: 0.4, walkHz: 2.1, runHz: 2.4,
    feet: [
      { x: 8.6, walk: 0.5, run: 0.5, lift: 1.3 },
      { x: 18.4, walk: 0, run: 0, lift: 1.3 },
      { x: 11, walk: 0, run: 0, lift: 1.3 },
      { x: 20.6, walk: 0.5, run: 0.5, lift: 1.3 },
    ],
  },
  hummingbird: { ...FLOATING, walkHz: 1.4, runHz: 2.2 },
};

export type FootPose = Readonly<{
  x: number;
  y: number;
  planted: boolean;
  // 0 on the ground, 1 at the top of the swing.
  lifted: number;
}>;

export type Rig = Readonly<{
  timeSec: number;
  // Gait cycle position, 0..1.
  phase: number;
  duty: number;
  cadenceHz: number;
  moveWeight: number;
  runWeight: number;
  // Positive squashes, negative stretches.
  squash: number;
  // Forward tilt in radians.
  lean: number;
  // Trailing offset for ears, tails, antennae: negative is left behind.
  dragX: number;
  dragY: number;
  blink: number;
  look: number;
  twitch: number;
  // Seconds since the companion last started, stopped or was startled.
  startedAgo: number;
  stoppedAgo: number;
  startledAgo: number;
  idleFor: number;
  // -1..1; passes through zero while turning around.
  facing: number;
  // 0 standing, 1 sat down (the Cat rests like that).
  sit: number;
  // In the gait profile's order; kept live even when the pose is held.
  feet: readonly FootPose[];
  // How the Cat's tail lags and swings behind the carriage.
  tail: TailSway;
  // How the long-haired Cats' coat lags behind the body.
  fur: FurSway;
}>;

export type MotionInput = Readonly<{
  motion: MotionState;
  // Ground speed in view-box units per second.
  speed: number;
  // Horizontal window position in view-box units, to anchor planted feet.
  travel: number;
  facesRight: boolean;
  startled: boolean;
  // The window teleported, so anchored feet must be re-planted.
  jumped?: boolean;
  // Window velocity in view-box units per second, y down, and the tilt.
  velocity?: Readonly<{ x: number; y: number }>;
  pitch?: number;
}>;

export type MotionFeel = "clay" | "anime" | "scifi" | "watercolor" | "oil" | "photo" | "model";

const NEVER = 1e6;
// Turns start past the side pose: the app already took a beat to flip.
const TURN_START = 0.7;
const TURN_RATE = 6;
// View-box units per second below which the step cycle slows with the body.
const STILL_SPEED = 12;

export const REST_RIG: Rig = Object.freeze({
  timeSec: 0,
  phase: 0,
  duty: 0.6,
  cadenceHz: 0,
  moveWeight: 0,
  runWeight: 0,
  squash: 0,
  lean: 0,
  dragX: 0,
  dragY: 0,
  blink: 0,
  look: 0,
  twitch: 0,
  startedAgo: NEVER,
  stoppedAgo: NEVER,
  startledAgo: NEVER,
  idleFor: 0,
  facing: 1,
  sit: 0,
  feet: [],
  tail: STILL_TAIL,
  fur: STILL_FUR,
});

// Spring stiffness/damping and acting amplitude are what make the three styles
// move differently: clay is soft and rubbery, anime snaps, servos barely ring.
export const FEELS: Readonly<
  Record<
    MotionFeel,
    Readonly<{ stiffness: number; damping: number; squash: number; lean: number }>
  >
> = {
  clay: { stiffness: 190, damping: 11, squash: 1.35, lean: 0.8 },
  anime: { stiffness: 320, damping: 17, squash: 1.1, lean: 1.3 },
  scifi: { stiffness: 420, damping: 34, squash: 0.2, lean: 1 },
  // Loose springs: it keeps quaking after the body has arrived.
  watercolor: { stiffness: 130, damping: 10, squash: 1.1, lean: 1 },
  // Heavy and settled: a deep, well-damped give that arrives once.
  oil: { stiffness: 150, damping: 19, squash: 1.1, lean: 0.9 },
  // Flesh and bone: only a slight give, well damped.
  photo: { stiffness: 210, damping: 24, squash: 0.35, lean: 0.6 },
  model: { stiffness: 210, damping: 24, squash: 0.35, lean: 0.6 },
};

// The 3D cat model strides as its walk clip and gallop do: the walk sweep is
// the clip's ground travel per stance in view units / FIT; the run duty is set
// so that the run cadence matches the gallop's longer stride.
export const MODEL_CAT_GAIT: GaitProfile = {
  sweep: 8.39, walkDuty: 0.52, runDuty: 0.43, walkHz: 1.8, runHz: 2.8,
  feet: quadruped([9, 17, 11, 19.2], 1.8),
};

class Spring {
  value = 0;
  private velocity = 0;

  step(
    target: number,
    stiffness: number,
    damping: number,
    seconds: number,
  ): number {
    this.velocity +=
      ((target - this.value) * stiffness - this.velocity * damping) * seconds;
    this.value += this.velocity * seconds;
    return this.value;
  }

  kick(amount: number): void {
    this.velocity += amount;
  }
}

function approach(
  value: number,
  target: number,
  rate: number,
  seconds: number,
): number {
  return target + (value - target) * Math.exp(-rate * seconds);
}

export function gaitCadence(
  profile: GaitProfile,
  motion: Exclude<MotionState, "idle">,
  speed: number,
): Readonly<{ hz: number; duty: number }> {
  const nominalHz = motion === "run" ? profile.runHz : profile.walkHz;
  const nominalDuty = motion === "run" ? profile.runDuty : profile.walkDuty;
  if (!(speed > 4)) {
    return { hz: nominalHz, duty: nominalDuty };
  }
  // Past the cadence cap the stance shortens into a longer airborne phase.
  const sweep = strideSweep(profile, motion === "run" ? 1 : 0);
  const hz = Math.min(
    nominalHz * 1.35,
    Math.max(nominalHz * 0.6, (speed * nominalDuty) / sweep),
  );
  return {
    hz,
    duty: Math.min(nominalDuty, Math.max(0.1, (hz * sweep) / speed)),
  };
}

// Running reaches further than walking.
export function strideSweep(profile: GaitProfile, runWeight: number): number {
  return profile.sweep * (1 + 0.4 * runWeight);
}

function frac(value: number): number {
  return ((value % 1) + 1) % 1;
}

function easeInOut(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

type FootState = {
  planted: boolean;
  x: number;
  // Where the foot was planted and how far the window had travelled then.
  anchor: number;
  anchorTravel: number;
  from: number;
  swing: number;
  duration: number;
  local: number;
};

export class CompanionAnimator {
  private rig: Rig = REST_RIG;
  private readonly squashSpring = new Spring();
  private readonly leanSpring = new Spring();
  private readonly dragXSpring = new Spring();
  private readonly dragYSpring = new Spring();
  private moving = false;
  private facing = 1;
  private target = 1;
  private wasStartled = false;
  private feet: FootState[] = [];
  private readonly tailMotion = new TailMotion();
  private readonly furMotion = new FurMotion();

  constructor(
    private readonly species: RigSpecies,
    private readonly feel: MotionFeel,
  ) {}

  step(input: MotionInput, elapsedSec: number): Rig {
    const total = Number.isFinite(elapsedSec)
      ? Math.min(0.25, Math.max(0, elapsedSec))
      : 0;
    const slices = Math.max(1, Math.ceil(total / 0.012));
    const travel = Number.isFinite(input.travel) ? input.travel : 0;
    const direction = input.facesRight ? 1 : -1;
    if (this.feet.length === 0 || input.jumped || direction !== this.target) {
      this.plantAll(travel);
    }
    this.turnToward(direction);
    for (let slice = 0; slice < slices; slice += 1) {
      this.advance({ ...input, travel }, total / slices);
    }
    return this.rig;
  }

  private plantAll(travel: number): void {
    this.feet = GAITS[this.species].feet.map((spec) => ({
      planted: true,
      x: spec.x,
      anchor: spec.x,
      anchorTravel: travel,
      from: spec.x,
      swing: 0,
      duration: 0.1,
      local: 0,
    }));
  }

  private turnToward(direction: 1 | -1): void {
    if (direction === this.target) {
      return;
    }
    this.target = direction;
    // The same desktop velocity, seen from the other side.
    this.tailMotion.turn();
    // Drawn styles skip the side pose; a 3D body turns through every angle.
    if (this.feel !== "photo" && this.feel !== "model" && Math.abs(this.facing) > TURN_START) {
      this.facing = Math.sign(this.facing) * TURN_START;
    }
  }

  private advance(input: MotionInput, seconds: number): void {
    const previous = this.rig;
    const feel = FEELS[this.feel];
    const profile = this.feel === "model" ? MODEL_CAT_GAIT : GAITS[this.species];
    const moving = input.motion !== "idle";
    let { startedAgo, stoppedAgo, startledAgo, idleFor } = previous;
    startedAgo += seconds;
    stoppedAgo += seconds;
    startledAgo += seconds;
    idleFor = moving ? 0 : idleFor + seconds;

    if (moving !== this.moving) {
      this.moving = moving;
      if (moving) {
        // Anticipation: crouch and rock back before driving forward.
        startedAgo = 0;
        this.squashSpring.kick(3.4 * feel.squash);
        this.leanSpring.kick(-2.2 * feel.lean);
      } else {
        stoppedAgo = 0;
        this.squashSpring.kick(2.6 * feel.squash);
        this.leanSpring.kick(-3 * feel.lean);
        this.dragXSpring.kick(22);
      }
    }
    if (input.startled && !this.wasStartled) {
      startledAgo = 0;
      this.squashSpring.kick(-4.2 * feel.squash);
    }
    this.wasStartled = input.startled;

    const moveWeight = approach(
      previous.moveWeight,
      moving ? 1 : 0,
      moving ? 11 : 8,
      seconds,
    );
    const runWeight = approach(
      previous.runWeight,
      input.motion === "run" ? 1 : 0,
      9,
      seconds,
    );

    let { phase, duty, cadenceHz } = previous;
    // Barely moving, the step cycle slows to a stop with the body rather than
    // marching in place.
    const stepping = Math.min(1, input.speed / STILL_SPEED);
    if (input.motion !== "idle") {
      const cadence = gaitCadence(profile, input.motion, input.speed);
      duty = cadence.duty;
      cadenceHz = cadence.hz;
      phase = (phase + cadenceHz * stepping * seconds) % 1;
    } else if (moveWeight > 0.02) {
      // Finish the step in flight instead of freezing mid-air.
      phase = (phase + cadenceHz * moveWeight * seconds) % 1;
    }

    const turn = seconds * TURN_RATE;
    this.facing =
      this.facing < this.target
        ? Math.min(this.target, this.facing + turn)
        : Math.max(this.target, this.facing - turn);

    const sits = this.species === "cat" && !moving && idleFor > 0.9;
    // A real cat takes a moment to settle; getting up to follow stays quick.
    const settle = this.feel === "model" ? 3.5 : 7;
    const sit = approach(previous.sit, sits ? 1 : 0, sits ? settle : 16, seconds);

    const feet = this.advanceFeet(
      input,
      { phase, duty, cadenceHz, runWeight, sits },
      seconds,
    );

    const pace = Math.min(1, input.speed / 110);
    const squash = this.squashSpring.step(0, feel.stiffness, feel.damping, seconds);
    const lean = this.leanSpring.step(
      feel.lean * (moveWeight * 0.05 + runWeight * 0.13),
      feel.stiffness * 0.55,
      feel.damping,
      seconds,
    );
    const dragX = this.dragXSpring.step(
      -(moveWeight * 0.9 + runWeight * 1.2) * Math.max(0.5, pace),
      feel.stiffness * 0.45,
      feel.damping * 0.55,
      seconds,
    );
    const step = Math.sin(phase * Math.PI * 4) * moveWeight;
    const dragY = this.dragYSpring.step(
      step * 0.8 + squash * 2.5,
      feel.stiffness,
      feel.damping * 0.6,
      seconds,
    );

    const timeSec = previous.timeSec + seconds;
    let tail = STILL_TAIL;
    let fur = STILL_FUR;
    if (this.species === "cat") {
      const body = {
        forward: (input.velocity?.x ?? 0) * this.target,
        rise: -(input.velocity?.y ?? 0),
        pitch: input.pitch ?? 0,
        facing: this.facing,
        phase,
        moveWeight,
        runWeight,
        timeSec,
        sit,
      };
      tail = this.tailMotion.step(body, seconds);
      fur = this.furMotion.step({ ...body, velocity: input.velocity?.x ?? 0, tail }, seconds);
    }
    this.rig = {
      timeSec,
      phase,
      duty,
      cadenceHz,
      moveWeight,
      runWeight,
      squash,
      lean,
      dragX,
      dragY,
      blink: blinkAt(timeSec),
      look: moving ? 0 : lookAt(idleFor),
      twitch: moving ? 0 : twitchAt(timeSec),
      startedAgo,
      stoppedAgo,
      startledAgo,
      idleFor,
      facing: this.facing,
      sit,
      feet,
      tail,
      fur,
    };
  }

  // A planted foot is fixed to the desktop: as the window moves on, it moves
  // back by exactly that much. It only steps when the gait says so, when the
  // leg cannot reach any further, or to settle back under a resting body.
  private advanceFeet(
    input: MotionInput,
    {
      phase,
      duty,
      cadenceHz,
      runWeight,
      sits,
    }: Readonly<{
      phase: number;
      duty: number;
      cadenceHz: number;
      runWeight: number;
      sits: boolean;
    }>,
    seconds: number,
  ): FootPose[] {
    const profile = GAITS[this.species];
    const sweep = strideSweep(profile, runWeight);
    const stepping = input.motion !== "idle" && input.speed > 4;
    const direction = this.target;
    return this.feet.map((foot, i) => {
      const spec = profile.feet[i]!;
      const local = frac(phase + (runWeight > 0.5 ? spec.run : spec.walk));
      // Where the foot rests; a sitting Cat steps its paws in under itself.
      const home = sits ? SEATED_PAWS[i]! : spec.x;
      if (foot.planted) {
        foot.x = foot.anchor - direction * (input.travel - foot.anchorTravel);
        const due = stepping && foot.local < duty && local >= duty;
        const overreach = Math.abs(foot.x - spec.x) > sweep / 2 + 1;
        const settle =
          !stepping &&
          Math.abs(foot.x - home) > 0.7 &&
          this.feet.every((other) => other.planted);
        if (due || overreach || settle) {
          foot.planted = false;
          foot.from = foot.x;
          foot.swing = 0;
          foot.duration = settle
            ? 0.16
            : Math.max(0.07, (due ? 1 - local : (1 - duty) * 0.7) / cadenceHz);
        }
      } else {
        foot.swing = Math.min(1, foot.swing + seconds / foot.duration);
        const landing = stepping ? spec.x + sweep / 2 : home;
        foot.x = foot.from + (landing - foot.from) * easeInOut(foot.swing);
        if (foot.swing >= 1) {
          foot.planted = true;
          foot.anchor = foot.x;
          foot.anchorTravel = input.travel;
        }
      }
      foot.local = local;
      const lifted = foot.planted ? 0 : Math.sin(foot.swing * Math.PI);
      return {
        x: foot.x,
        y: GROUND_Y - lifted * spec.lift * (1 + 0.5 * runWeight),
        planted: foot.planted,
        lifted,
      };
    });
  }
}

function blinkAt(timeSec: number): number {
  const local = (timeSec + 1.3) % 3.4;
  const second = local - 0.28;
  const pulse = (at: number): number =>
    at >= 0 && at < 0.16 ? Math.sin((at / 0.16) * Math.PI) : 0;
  return Math.max(pulse(local), Math.floor((timeSec + 1.3) / 3.4) % 3 === 2 ? pulse(second) : 0);
}

// A held glance up, then back: eased in and out, never a pendulum.
function lookAt(idleFor: number): number {
  const local = (idleFor % 5.6) - 2.2;
  return easeInOut(local / 0.35) * (1 - easeInOut((local - 1.5) / 0.45));
}

function twitchAt(timeSec: number): number {
  const local = (timeSec % 4.3) - 3.5;
  return local > 0 && local < 0.3 ? Math.sin((local / 0.3) * Math.PI * 3) : 0;
}

// A single pose for places without a running animator (tray icon, stills).
export function stillRig(
  species: RigSpecies,
  motion: MotionState,
  phaseMs: number,
): Rig {
  const phase = Number.isFinite(phaseMs) ? Math.max(0, phaseMs) : 0;
  const profile = GAITS[species];
  if (motion === "idle") {
    const sits = species === "cat";
    return {
      ...REST_RIG,
      timeSec: phase / 1000,
      sit: sits ? 1 : 0,
      feet: sits
        ? SEATED_PAWS.map((x) => ({ x, y: GROUND_Y, planted: true, lifted: 0 }))
        : [],
    };
  }
  const cycle = (phase % 750) / 750;
  const run = motion === "run";
  const duty = run ? profile.runDuty : profile.walkDuty;
  const sweep = strideSweep(profile, run ? 1 : 0);
  return {
    ...REST_RIG,
    timeSec: phase / 1000,
    phase: cycle,
    duty,
    cadenceHz: run ? profile.runHz : profile.walkHz,
    moveWeight: 1,
    runWeight: run ? 1 : 0,
    lean: run ? 0.16 : 0.05,
    dragX: run ? -2 : -0.9,
    feet: profile.feet.map((spec) => {
      const p = frac(cycle + (run ? spec.run : spec.walk));
      const planted = p < duty;
      const q = planted ? p / duty : (p - duty) / (1 - duty);
      const lifted = planted ? 0 : Math.sin(q * Math.PI);
      return {
        x: spec.x + (planted ? 0.5 - q : easeInOut(q) - 0.5) * sweep,
        y: GROUND_Y - lifted * spec.lift,
        planted,
        lifted,
      };
    }),
  };
}
