// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Pure pursuit math is independently reexpressed from Deskflow v2.0.32,
// commit 6755739860769c57861d2ac964dff03d340056d4.

import type { Point } from "./types";

export const PURSUIT_WALK_SPEED = 120;
export const PURSUIT_RUN_SPEED = 720;
export const PURSUIT_RUN_TARGET_SPEED = 260;
export const PURSUIT_RUN_DISTANCE = 48;
export const PURSUIT_RUN_HYSTERESIS_DISTANCE = 12;
export const PURSUIT_REACHED_DISTANCE = 0.25;
export const PURSUIT_FRAME_CAP_MS = 8;
export const PURSUIT_HEADING_RATE = 10;
export const PURSUIT_SETTLE_MS = 100;
// Momentum, in DIP and seconds. Speeds and accelerations scale with the follow
// speed, so the times to get up to speed and to stop are the same at any
// setting. From rest it pushes off gently, then accelerates fully.
export const PURSUIT_ACCELERATION = 3_000;
export const PURSUIT_START_SHARE = 0.3;
export const PURSUIT_FULL_ACCELERATION_SPEED = 240;
// Braking never exceeds this, and near the target it eases into an exponential
// approach with this time constant.
export const PURSUIT_BRAKING = 2_800;
export const PURSUIT_EASE_SECONDS = 0.065;
// Turning round or changing course is firmer than speeding up.
export const PURSUIT_STEERING = 4_200;
// Speed it slows to for a corner of a route around the cursor.
export const PURSUIT_CORNER_SPEED = 240;
// Shown running from the first speed until below the second.
export const PURSUIT_GALLOP_SPEED = 200;
export const PURSUIT_GALLOP_END_SPEED = 150;

export type PursuitState = Readonly<{
  position: Point;
  velocity: Point;
  headingRadians: number;
  stoppedMs: number;
  motionState: "idle" | "walk" | "run";
  // Whether the running speed limit is engaged.
  sprinting: boolean;
  initialized: boolean;
}>;

export type PursuitOptions = Readonly<{
  target: Point;
  targetSpeed: number;
  elapsedMs: number;
  initialize: boolean;
  reducedMotion: boolean;
  speedMultiplier: number;
  forceWalkCap?: boolean;
  // Path length left beyond the target when the target is only a corner of a
  // route: braking is for the far end, and the corner is taken at speed.
  onward?: number;
  // The cursor is about to run into it: no gentle start.
  dodge?: boolean;
  // The cursor is on it: bolt clear at full running speed at once.
  flee?: boolean;
}>;

export type PursuitStep = Readonly<{
  state: PursuitState;
  movement: Point;
  distanceMoved: number;
  speed: number;
  reached: boolean;
}>;

export function initialPursuitState(position: Point): PursuitState {
  if (!finitePoint(position)) {
    throw new RangeError("pursuit position must be finite");
  }
  return {
    position: { ...position },
    velocity: { x: 0, y: 0 },
    headingRadians: 0,
    stoppedMs: 0,
    motionState: "idle",
    sprinting: false,
    initialized: true,
  };
}

// The speed from which a distance can be braked to a stop (or to endSpeed):
// the square-root law far away, easing into distance / ease up close. Its
// deceleration never exceeds braking.
export function brakingSpeed(
  distance: number,
  braking: number,
  easeSpeed: number,
  endSpeed = 0,
): number {
  const floor = easeSpeed + endSpeed;
  return Math.sqrt(floor * floor + 2 * braking * Math.max(0, distance)) - easeSpeed;
}

export function advancePursuit(
  state: PursuitState,
  options: PursuitOptions,
): PursuitStep | null {
  const {
    target,
    targetSpeed,
    elapsedMs,
    initialize,
    reducedMotion,
    speedMultiplier,
  } = options;
  if (
    !finitePoint(target) ||
    !Number.isFinite(targetSpeed) ||
    targetSpeed < 0 ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    !Number.isFinite(speedMultiplier) ||
    speedMultiplier < 0.25 ||
    speedMultiplier > 2 ||
    (!initialize && !validPursuitState(state))
  ) {
    return null;
  }

  if (initialize || reducedMotion) {
    const movement = initialize
      ? { x: 0, y: 0 }
      : {
          x: target.x - state.position.x,
          y: target.y - state.position.y,
        };
    return {
      state: {
        position: { ...target },
        velocity: { x: 0, y: 0 },
        headingRadians: state.headingRadians,
        stoppedMs: 0,
        motionState: "idle",
        sprinting: false,
        initialized: true,
      },
      movement,
      distanceMoved: Math.hypot(movement.x, movement.y),
      speed: 0,
      reached: true,
    };
  }

  const deltaX = target.x - state.position.x;
  const deltaY = target.y - state.position.y;
  const distance = Math.hypot(deltaX, deltaY);
  if (!Number.isFinite(distance)) {
    return null;
  }
  const onward = options.onward ?? 0;
  const easeSpeed = PURSUIT_BRAKING * PURSUIT_EASE_SECONDS * speedMultiplier;
  const speed = Math.hypot(state.velocity.x, state.velocity.y);
  // At rest on the target: stay there, and call it still a moment later.
  if (
    onward <= 0 &&
    distance <= PURSUIT_REACHED_DISTANCE &&
    speed <= easeSpeed
  ) {
    const stoppedMs = state.stoppedMs + elapsedMs;
    return {
      state: {
        ...state,
        position: { ...target },
        velocity: { x: 0, y: 0 },
        stoppedMs,
        sprinting: false,
        motionState:
          stoppedMs >= PURSUIT_SETTLE_MS
            ? "idle"
            : state.motionState,
      },
      movement: { x: deltaX, y: deltaY },
      distanceMoved: distance,
      speed: 0,
      reached: true,
    };
  }

  const seconds = Math.min(elapsedMs, PURSUIT_FRAME_CAP_MS) / 1_000;
  if (seconds <= 0) {
    return {
      state,
      movement: { x: 0, y: 0 },
      distanceMoved: 0,
      speed,
      reached: false,
    };
  }

  const path = distance + onward;
  const flee = options.flee === true;
  const sprinting =
    !options.forceWalkCap &&
    (flee ||
      options.dodge === true ||
      path >= PURSUIT_RUN_DISTANCE ||
      targetSpeed >= PURSUIT_RUN_TARGET_SPEED ||
      (state.sprinting && path > PURSUIT_RUN_HYSTERESIS_DISTANCE));
  const braking = PURSUIT_BRAKING * speedMultiplier;
  let desiredSpeed = (sprinting ? PURSUIT_RUN_SPEED : PURSUIT_WALK_SPEED) * speedMultiplier;
  if (!flee) {
    desiredSpeed = Math.min(desiredSpeed, brakingSpeed(path, braking, easeSpeed));
    if (onward > 0) {
      desiredSpeed = Math.min(
        desiredSpeed,
        brakingSpeed(distance, braking, easeSpeed, PURSUIT_CORNER_SPEED * speedMultiplier),
      );
    }
  }
  const unitX = distance > 1e-9 ? deltaX / distance : 0;
  const unitY = distance > 1e-9 ? deltaY / distance : 0;
  // Speeding up on course starts gently; braking and changing course are firm.
  const along = state.velocity.x * unitX + state.velocity.y * unitY;
  const gentle =
    options.dodge !== true && desiredSpeed > speed && along >= speed * 0.9;
  // Running at a target that is suddenly close, it brakes harder (up to twice
  // as hard) rather than skid far past.
  const needed =
    onward <= 0 && along > desiredSpeed && distance > 0
      ? Math.min((along * along) / (2 * distance), 2 * PURSUIT_STEERING * speedMultiplier)
      : 0;
  const limit = flee
    ? Number.POSITIVE_INFINITY
    : seconds *
      (gentle
        ? PURSUIT_ACCELERATION *
          speedMultiplier *
          Math.min(
            1,
            PURSUIT_START_SHARE +
              ((1 - PURSUIT_START_SHARE) * speed) /
                (PURSUIT_FULL_ACCELERATION_SPEED * speedMultiplier),
          )
        : Math.max(PURSUIT_STEERING * speedMultiplier, needed));
  let changeX = unitX * desiredSpeed - state.velocity.x;
  let changeY = unitY * desiredSpeed - state.velocity.y;
  const change = Math.hypot(changeX, changeY);
  if (change > limit) {
    changeX *= limit / change;
    changeY *= limit / change;
  }
  let velocity = {
    x: state.velocity.x + changeX,
    y: state.velocity.y + changeY,
  };
  const pace = Math.hypot(velocity.x, velocity.y);
  let movement = { x: velocity.x * seconds, y: velocity.y * seconds };
  let position = {
    x: state.position.x + movement.x,
    y: state.position.y + movement.y,
  };
  let reached: boolean;
  if (onward <= 0) {
    // Arrive, rather than creep or step past, once slow enough (or fleeing).
    reached =
      (flee || pace <= easeSpeed) &&
      movement.x * unitX + movement.y * unitY >=
        distance - PURSUIT_REACHED_DISTANCE;
    if (reached) {
      movement = { x: deltaX, y: deltaY };
      position = { ...target };
      velocity = { x: 0, y: 0 };
    }
  } else {
    // A corner is taken once it is within a step, or behind.
    reached =
      (target.x - position.x) * unitX + (target.y - position.y) * unitY <= 0 ||
      Math.hypot(target.x - position.x, target.y - position.y) <=
        Math.max(PURSUIT_REACHED_DISTANCE, pace * seconds);
  }
  if (flee && !(onward <= 0 && reached)) {
    // Once clear, keep only the momentum it can brake from.
    const keep = brakingSpeed(
      Math.hypot(target.x - position.x, target.y - position.y) + onward,
      braking,
      easeSpeed,
    );
    if (pace > keep) {
      velocity = { x: (velocity.x * keep) / pace, y: (velocity.y * keep) / pace };
    }
  }

  let headingRadians = state.headingRadians;
  if (distance > 1e-9) {
    const headingDelta = normalizeAngle(
      Math.atan2(deltaY, deltaX) - state.headingRadians,
    );
    const maximumTurn = PURSUIT_HEADING_RATE * seconds;
    headingRadians = normalizeAngle(
      state.headingRadians +
        Math.max(-maximumTurn, Math.min(maximumTurn, headingDelta)),
    );
  }
  return {
    state: {
      ...state,
      position,
      velocity,
      headingRadians,
      stoppedMs: 0,
      sprinting,
      // The gait shown follows the actual speed, not the speed limit.
      motionState:
        pace >= PURSUIT_GALLOP_SPEED * speedMultiplier ||
        (state.motionState === "run" &&
          pace >= PURSUIT_GALLOP_END_SPEED * speedMultiplier)
          ? "run"
          : "walk",
    },
    movement,
    distanceMoved: Math.hypot(movement.x, movement.y),
    speed: Math.hypot(velocity.x, velocity.y),
    reached,
  };
}

export function normalizeAngle(radians: number): number {
  if (!Number.isFinite(radians)) {
    return 0;
  }
  const full = Math.PI * 2;
  let normalized = (radians + Math.PI) % full;
  if (normalized < 0) {
    normalized += full;
  }
  return normalized - Math.PI;
}

function validPursuitState(state: PursuitState): boolean {
  return (
    finitePoint(state.position) &&
    finitePoint(state.velocity) &&
    Number.isFinite(state.headingRadians) &&
    Number.isFinite(state.stoppedMs) &&
    state.stoppedMs >= 0 &&
    typeof state.sprinting === "boolean" &&
    (state.motionState === "idle" ||
      state.motionState === "walk" ||
      state.motionState === "run") &&
    state.initialized
  );
}

function finitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}
