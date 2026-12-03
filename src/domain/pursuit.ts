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
export const PURSUIT_SETTLE_MS = 180;

export type PursuitState = Readonly<{
  position: Point;
  velocity: Point;
  headingRadians: number;
  stoppedMs: number;
  motionState: "idle" | "walk" | "run";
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
    initialized: true,
  };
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
  if (distance <= PURSUIT_REACHED_DISTANCE) {
    const stoppedMs = state.stoppedMs + elapsedMs;
    return {
      state: {
        ...state,
        position: { ...target },
        velocity: { x: 0, y: 0 },
        stoppedMs,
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

  const simulatedMs = Math.min(elapsedMs, PURSUIT_FRAME_CAP_MS);
  const run =
    !options.forceWalkCap &&
    (distance >= PURSUIT_RUN_DISTANCE ||
      targetSpeed >= PURSUIT_RUN_TARGET_SPEED ||
      (state.motionState === "run" &&
        distance > PURSUIT_RUN_HYSTERESIS_DISTANCE));
  const speed =
    (run ? PURSUIT_RUN_SPEED : PURSUIT_WALK_SPEED) * speedMultiplier;
  const stepDistance = Math.min(
    distance,
    speed * (simulatedMs / 1_000),
  );
  const unitX = deltaX / distance;
  const unitY = deltaY / distance;
  let movement = {
    x: unitX * stepDistance,
    y: unitY * stepDistance,
  };
  let distanceMoved = stepDistance;
  let position = {
    x: state.position.x + movement.x,
    y: state.position.y + movement.y,
  };
  let reached = distance - stepDistance <= PURSUIT_REACHED_DISTANCE;
  if (reached) {
    movement = { x: deltaX, y: deltaY };
    distanceMoved = distance;
    position = { ...target };
  }

  if (simulatedMs > 0 && distanceMoved > 0) {
    const seconds = simulatedMs / 1_000;
    const velocity = {
      x: movement.x / seconds,
      y: movement.y / seconds,
    };
    const requestedHeading = Math.atan2(deltaY, deltaX);
    const headingDelta = normalizeAngle(
      requestedHeading - state.headingRadians,
    );
    const maximumTurn = PURSUIT_HEADING_RATE * seconds;
    return {
      state: {
        ...state,
        position,
        velocity,
        headingRadians: normalizeAngle(
          state.headingRadians +
            Math.max(-maximumTurn, Math.min(maximumTurn, headingDelta)),
        ),
        stoppedMs: 0,
        motionState: run ? "run" : "walk",
      },
      movement,
      distanceMoved,
      speed: Math.hypot(velocity.x, velocity.y),
      reached,
    };
  }

  const stoppedMs = state.stoppedMs + elapsedMs;
  return {
    state: {
      ...state,
      position,
      velocity: { x: 0, y: 0 },
      stoppedMs,
      motionState:
        stoppedMs >= PURSUIT_SETTLE_MS
          ? "idle"
          : state.motionState,
    },
    movement,
    distanceMoved,
    speed: 0,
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
    (state.motionState === "idle" ||
      state.motionState === "walk" ||
      state.motionState === "run") &&
    state.initialized
  );
}

function finitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}
