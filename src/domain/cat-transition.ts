// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Transition formulas are independently reexpressed from Deskflow v2.0.32,
// commit 6755739860769c57861d2ac964dff03d340056d4. See
// artwork/source/deskflow-v2.0.32/NOTICE.md.

import type { CatRect } from "./cat-artwork";
import type {
  CatIdleLookBackFrame,
  CatIdleTailFrame,
} from "./cat-idle";
import type { Point } from "./types";

export const CAT_TRANSITION_DURATION_MS = 320;
export const CAT_TRANSITION_REVIEW_PROGRESS = Object.freeze([
  0,
  6.25,
  12.5,
  18.75,
  25,
  31.25,
  37.5,
  43.75,
  50,
  56.25,
  62.5,
  68.75,
  75,
  100,
] as const);

const MICRO_END = 0.75;
const MICRO_CARRY_END = 0.0625;
const PAW_AMPLITUDE = [0.78, -0.5, 0.3] as const;
const TURN_AMPLITUDE = [0.38, -0.62, 0.52] as const;
const HEAD_AMPLITUDE = [0.36, 0.48, -0.78] as const;

export type CatMovingState = "walk" | "run";

export type CatTransitionMicroFrame = Readonly<{
  canonicalProgress: number;
  localProgress: number;
  pawHaunch: number;
  upperTurn: number;
  headAlign: number;
  quarter: number;
  subphase: number;
  active: boolean;
}>;

export type CatTransitionState = Readonly<{
  initialized: boolean;
  active: boolean;
  targetIdle: boolean;
  idleWeight: number;
  startedIdleWeight: number;
  startedAtMs: number;
  movingState: CatMovingState;
  movingPhase: number;
  startedMicro: CatTransitionMicroFrame;
  idleLookBack: CatIdleLookBackFrame;
  idleTail: CatIdleTailFrame | null;
}>;

export type CatTransitionFrame = Readonly<{
  active: boolean;
  progress: number;
  idleWeight: number;
  movingState: CatMovingState;
  movingPhase: number;
  targetIdle: boolean;
  micro: CatTransitionMicroFrame;
  idleLookBack: CatIdleLookBackFrame;
  idleTail: CatIdleTailFrame | null;
}>;

export type CatTransitionStep = Readonly<{
  state: CatTransitionState;
  frame: CatTransitionFrame;
}>;

export type CatTransitionPose = Readonly<{
  torsoBounds: CatRect;
  headBounds: CatRect;
  frontPawBounds: CatRect;
  rearPawBounds: CatRect;
  innerLanguageBounds: CatRect;
}>;

const EMPTY_MICRO: CatTransitionMicroFrame = Object.freeze({
  canonicalProgress: 0,
  localProgress: 0,
  pawHaunch: 0,
  upperTurn: 0,
  headAlign: 0,
  quarter: 0,
  subphase: 0,
  active: false,
});

const REST_LOOK_BACK: CatIdleLookBackFrame = Object.freeze({
  phase: "rearHold",
  progress: 0,
  amount: 0,
  headTilt: 0,
  tailSway: 0,
  directionRight: true,
  active: false,
  tailActive: false,
});

export function initialCatTransitionState(): CatTransitionState {
  return {
    initialized: false,
    active: false,
    targetIdle: false,
    idleWeight: 0,
    startedIdleWeight: 0,
    startedAtMs: 0,
    movingState: "walk",
    movingPhase: 0,
    startedMicro: EMPTY_MICRO,
    idleLookBack: REST_LOOK_BACK,
    idleTail: null,
  };
}

export function advanceCatTransition(
  state: CatTransitionState,
  targetState: CatMovingState | "idle",
  targetMotionPhase: number,
  nowMilliseconds: number,
  reducedMotion: boolean,
  outgoingIdleLookBack: CatIdleLookBackFrame = REST_LOOK_BACK,
  outgoingIdleTail: CatIdleTailFrame | null = null,
): CatTransitionStep {
  const now = finiteNonNegative(nowMilliseconds);
  const targetIdle = targetState === "idle";
  const movingPhase = Number.isFinite(targetMotionPhase)
    ? clamp(targetMotionPhase, 0, 1)
    : 0;
  let next = state;
  // The gait keeps turning while a walk stands up from a full sit; backing out
  // of a partial sit keeps the pose it was sitting down from.
  if (!targetIdle && (!next.active || next.startedIdleWeight >= 1)) {
    next = {
      ...next,
      movingState: targetState,
      movingPhase,
    };
  }
  if (!next.initialized) {
    const idleWeight = targetIdle ? 1 : 0;
    next = {
      ...next,
      initialized: true,
      targetIdle,
      idleWeight,
      startedIdleWeight: idleWeight,
      startedAtMs: now,
      active: false,
      idleLookBack: outgoingIdleLookBack,
      idleTail: outgoingIdleTail,
    };
  }

  const weightAt = (): number => {
    if (!next.active) {
      return next.idleWeight;
    }
    const progress = clamp(
      (now - next.startedAtMs) / CAT_TRANSITION_DURATION_MS,
      0,
      1,
    );
    const targetWeight = next.targetIdle ? 1 : 0;
    return next.startedIdleWeight +
      (targetWeight - next.startedIdleWeight) * smoothstep(progress);
  };

  const currentWeight = clamp(weightAt(), 0, 1);
  const progressAtNow = next.active
    ? clamp(
        (now - next.startedAtMs) / CAT_TRANSITION_DURATION_MS,
        0,
        1,
      )
    : 1;
  const currentMicro = catTransitionMicroFrameForProgress(
    progressAtNow,
    next.active,
    next.startedMicro,
  );

  if (reducedMotion) {
    const endpoint = targetIdle ? 1 : 0;
    next = {
      ...next,
      active: false,
      targetIdle,
      startedIdleWeight: endpoint,
      idleWeight: endpoint,
      startedAtMs: now,
      startedMicro: EMPTY_MICRO,
    };
  } else if (targetIdle !== next.targetIdle) {
    const targetWeight = targetIdle ? 1 : 0;
    next = {
      ...next,
      startedMicro: currentMicro,
      startedIdleWeight: currentWeight,
      idleWeight: currentWeight,
      startedAtMs: now,
      targetIdle,
      active: Math.abs(targetWeight - currentWeight) > 1e-9,
      idleLookBack:
        targetIdle ? next.idleLookBack : outgoingIdleLookBack,
      idleTail: targetIdle ? next.idleTail : outgoingIdleTail,
    };
  } else {
    next = { ...next, idleWeight: currentWeight };
    if (
      next.active &&
      now - next.startedAtMs >= CAT_TRANSITION_DURATION_MS
    ) {
      next = {
        ...next,
        active: false,
        idleWeight: targetIdle ? 1 : 0,
      };
    }
  }

  const progress = next.active
    ? clamp(
        (now - next.startedAtMs) / CAT_TRANSITION_DURATION_MS,
        0,
        1,
      )
    : 1;
  let micro = next.active
    ? catTransitionMicroFrameForProgress(
        progress,
        true,
        next.startedMicro,
      )
    : catTransitionMicroFrameForWeight(next.idleWeight, false);
  const targetWeight = next.targetIdle ? 1 : 0;
  if (
    !next.active &&
    progress >= 1 &&
    Math.abs(next.startedIdleWeight - targetWeight) > 1e-9
  ) {
    micro = { ...micro, canonicalProgress: 1 };
  }

  return {
    state: next,
    frame: Object.freeze({
      active: next.active,
      progress,
      idleWeight: clamp(next.idleWeight, 0, 1),
      movingState: next.movingState,
      movingPhase: next.movingPhase,
      targetIdle: next.targetIdle,
      micro,
      idleLookBack: next.idleLookBack,
      idleTail: next.idleTail,
    }),
  };
}

export function catTransitionMicroFrameForWeight(
  idleWeight: number,
  transitionActive: boolean,
): CatTransitionMicroFrame {
  const canonicalProgress = transitionCanonicalProgress(idleWeight);
  if (
    !transitionActive ||
    !Number.isFinite(idleWeight) ||
    canonicalProgress <= 0 ||
    canonicalProgress >= MICRO_END
  ) {
    return { ...EMPTY_MICRO, canonicalProgress };
  }
  const quarter = Math.min(2, Math.floor(canonicalProgress * 4));
  const localProgress = canonicalProgress * 4 - quarter;
  const subphase = Math.min(3, Math.floor(localProgress * 4 + 1e-9));
  const pawHaunch =
    normalizeZero(PAW_AMPLITUDE[quarter]! * microPulse(localProgress, 0));
  const upperTurn =
    normalizeZero(TURN_AMPLITUDE[quarter]! * microPulse(localProgress, 0.25));
  const headAlign =
    normalizeZero(HEAD_AMPLITUDE[quarter]! * microPulse(localProgress, 0.5));
  return Object.freeze({
    canonicalProgress,
    localProgress,
    pawHaunch,
    upperTurn,
    headAlign,
    quarter,
    subphase,
    active:
      Math.abs(pawHaunch) > 1e-9 ||
      Math.abs(upperTurn) > 1e-9 ||
      Math.abs(headAlign) > 1e-9,
  });
}

export function catTransitionMicroFrameForProgress(
  transitionProgress: number,
  transitionActive: boolean,
  startedMicro: CatTransitionMicroFrame,
): CatTransitionMicroFrame {
  if (!transitionActive || !Number.isFinite(transitionProgress)) {
    return EMPTY_MICRO;
  }
  const progress = clamp(transitionProgress, 0, 1);
  const scheduled = catTransitionMicroFrameForWeight(
    smoothstep(progress),
    true,
  );
  const carryWeight = 1 - smoothstep(progress / MICRO_CARRY_END);
  if (carryWeight <= 0) {
    return scheduled;
  }
  const scheduledWeight = 1 - carryWeight;
  return Object.freeze({
    canonicalProgress:
      scheduled.canonicalProgress * scheduledWeight +
      startedMicro.canonicalProgress * carryWeight,
    localProgress:
      scheduled.localProgress * scheduledWeight +
      startedMicro.localProgress * carryWeight,
    pawHaunch: normalizeZero(clamp(
      scheduled.pawHaunch * scheduledWeight +
        startedMicro.pawHaunch * carryWeight,
      -1,
      1,
    )),
    upperTurn: normalizeZero(clamp(
      scheduled.upperTurn * scheduledWeight +
        startedMicro.upperTurn * carryWeight,
      -1,
      1,
    )),
    headAlign: normalizeZero(clamp(
      scheduled.headAlign * scheduledWeight +
        startedMicro.headAlign * carryWeight,
      -1,
      1,
    )),
    quarter:
      carryWeight >= scheduledWeight
        ? startedMicro.quarter
        : scheduled.quarter,
    subphase:
      carryWeight >= scheduledWeight
        ? startedMicro.subphase
        : scheduled.subphase,
    active:
      Math.abs(
        scheduled.pawHaunch * scheduledWeight +
          startedMicro.pawHaunch * carryWeight,
      ) > 1e-9 ||
      Math.abs(
        scheduled.upperTurn * scheduledWeight +
          startedMicro.upperTurn * carryWeight,
      ) > 1e-9 ||
      Math.abs(
        scheduled.headAlign * scheduledWeight +
          startedMicro.headAlign * carryWeight,
      ) > 1e-9,
  });
}

export function applyCatTransitionMicroOffset(
  sourcePoint: Point,
  pose: CatTransitionPose,
  micro: CatTransitionMicroFrame,
  idleEndpoint: boolean,
): Point {
  if (
    !micro.active ||
    !Number.isFinite(sourcePoint.x) ||
    !Number.isFinite(sourcePoint.y)
  ) {
    return { x: 0, y: 0 };
  }
  const frontPawWeight = transitionRectWeight(
    sourcePoint,
    pose.frontPawBounds,
    0.55,
  );
  const rearPawWeight = transitionRectWeight(
    sourcePoint,
    pose.rearPawBounds,
    0.55,
  );
  const pawWeight = Math.max(frontPawWeight, rearPawWeight);
  const torsoWeight = transitionRectWeight(
    sourcePoint,
    pose.torsoBounds,
    0.75,
  );
  const headWeight = transitionRectWeight(
    sourcePoint,
    pose.headBounds,
    0.5,
  );
  const centerX =
    pose.innerLanguageBounds.x + pose.innerLanguageBounds.width / 2;
  const lowerBodyWeight =
    torsoWeight * (1 - smoothstep((sourcePoint.y - 5) / 7));
  const upperBodyWeight =
    torsoWeight * smoothstep((sourcePoint.y - 7) / 6);
  const side = sourcePoint.x < centerX ? -1 : 1;
  const pawDirection = idleEndpoint ? side : -side;

  const x =
    pawWeight * 0.45 * micro.pawHaunch * pawDirection +
    upperBodyWeight * 0.45 * micro.upperTurn +
    headWeight * 0.4 * micro.headAlign;
  const y =
    pawWeight * 0.55 * Math.abs(micro.pawHaunch) -
    lowerBodyWeight * 0.35 * Math.abs(micro.pawHaunch) +
    upperBodyWeight * 0.25 * micro.upperTurn * side -
    headWeight * 0.18 * micro.headAlign;
  return {
    x: clamp(x, -1, 1),
    y: clamp(y, -1, 1),
  };
}

export function applyCatTransitionPoint(
  point: Point,
  frame: CatTransitionFrame,
  idleEndpoint: boolean,
): Point {
  if (
    !frame.active ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    !Number.isFinite(frame.idleWeight)
  ) {
    return point;
  }
  const idleWeight = clamp(frame.idleWeight, 0, 1);
  const eased = smoothstep(idleWeight);
  const pivotX = 15;
  const pivotY = 4;
  if (idleEndpoint) {
    const scaleX = 0.2 + 0.8 * eased;
    const scaleY = 0.58 + 0.42 * eased;
    return {
      x: pivotX + (point.x - pivotX) * scaleX,
      y: pivotY + (point.y - pivotY) * scaleY,
    };
  }
  const upperWeight = smoothstep((point.y - 8) / 8);
  const scaleX = 1 - 0.72 * eased;
  const scaleY = 1 - 0.16 * eased;
  return {
    x: pivotX + (point.x - pivotX) * scaleX,
    y:
      pivotY +
      (point.y - pivotY) * scaleY -
      0.9 * eased * upperWeight,
  };
}

function transitionCanonicalProgress(idleWeight: number): number {
  if (!Number.isFinite(idleWeight)) {
    return 0;
  }
  const value = clamp(idleWeight, 0, 1);
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  const progress =
    0.5 - Math.sin(Math.asin(1 - 2 * value) / 3);
  const scaled = progress * 4;
  const nearestQuarter = Math.round(scaled);
  return Math.abs(scaled - nearestQuarter) < 1e-12
    ? nearestQuarter / 4
    : progress;
}

function microPulse(localProgress: number, start: number): number {
  if (localProgress < start || localProgress > start + 0.5) {
    return 0;
  }
  const phase = (localProgress - start) / 0.5;
  const sine = Math.sin(Math.PI * phase);
  return sine * sine;
}

function transitionRectWeight(
  point: Point,
  rect: CatRect,
  feather: number,
): number {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    !Number.isFinite(feather) ||
    feather <= 0
  ) {
    return 0;
  }
  const left = smoothstep((point.x - (rect.x - feather)) / feather);
  const right = smoothstep(
    (rect.x + rect.width + feather - point.x) / feather,
  );
  const bottom = smoothstep((point.y - (rect.y - feather)) / feather);
  const top = smoothstep(
    (rect.y + rect.height + feather - point.y) / feather,
  );
  return clamp(left * right * bottom * top, 0, 1);
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function smoothstep(value: number): number {
  const clamped = clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) <= 1e-15 ? 0 : value;
}
