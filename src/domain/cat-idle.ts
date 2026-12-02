// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// State formulas are independently reexpressed from Deskflow v2.0.32, commit
// 6755739860769c57861d2ac964dff03d340056d4. See
// artwork/source/deskflow-v2.0.32/NOTICE.md.

import type { MotionState, Point } from "./types";

export const IDLE_LOOKBACK_CYCLE_MS = 6200;
export const IDLE_TAIL_SWAY_CYCLE_MS = 7200;

const HOLD_MS = 4000;
const HEAD_TILT_MS = 200;
const FIRST_SETTLE_MS = 150;
const SECOND_SETTLE_MS = 200;
const TURN_MS = 450;
const GLANCE_MS = 500;
const RETURN_MS = 500;
const TAIL_SEED_FALLBACK = 0x6d2b79f5;
const TAIL_MASK = 0x1f;

export type CatIdleLookBackPhase =
  | "rearHold"
  | "headTiltLeft"
  | "headTiltRight"
  | "turning"
  | "glanceHold"
  | "returning";

export type CatIdleLookBackState = Readonly<{
  running: boolean;
  directionRight: boolean;
  startedAtMs: number;
  tailStartedAtMs: number;
}>;

export type CatIdleLookBackFrame = Readonly<{
  phase: CatIdleLookBackPhase;
  progress: number;
  amount: number;
  headTilt: number;
  tailSway: number;
  directionRight: boolean;
  active: boolean;
  tailActive: boolean;
}>;

export type CatIdleLookBackStep = Readonly<{
  state: CatIdleLookBackState;
  frame: CatIdleLookBackFrame;
}>;

export function initialCatIdleLookBackState(): CatIdleLookBackState {
  return {
    running: false,
    directionRight: true,
    startedAtMs: 0,
    tailStartedAtMs: 0,
  };
}

export function advanceCatIdleLookBack(
  state: CatIdleLookBackState,
  motion: MotionState,
  nowMilliseconds: number,
  reducedMotion: boolean,
): CatIdleLookBackStep {
  if (reducedMotion || motion !== "idle") {
    return {
      state: { ...state, running: false },
      frame: idleLookBackFrame(state.directionRight),
    };
  }

  const now = finiteNonNegative(nowMilliseconds);
  let next = state;
  if (!next.running) {
    next = {
      ...next,
      running: true,
      startedAtMs: now,
      tailStartedAtMs: now,
    };
  }

  let cycleElapsed = Math.max(0, now - next.startedAtMs);
  let directionRight = next.directionRight;
  let startedAtMs = next.startedAtMs;
  let advances = 0;
  while (
    cycleElapsed >= IDLE_LOOKBACK_CYCLE_MS &&
    advances < 1024
  ) {
    cycleElapsed -= IDLE_LOOKBACK_CYCLE_MS;
    startedAtMs += IDLE_LOOKBACK_CYCLE_MS;
    directionRight = !directionRight;
    advances += 1;
  }
  if (cycleElapsed >= IDLE_LOOKBACK_CYCLE_MS) {
    startedAtMs = now;
    cycleElapsed = 0;
  }
  next = { ...next, directionRight, startedAtMs };

  const tailElapsed = Math.max(0, now - next.tailStartedAtMs);
  const tailPhase = (tailElapsed % IDLE_TAIL_SWAY_CYCLE_MS) /
    IDLE_TAIL_SWAY_CYCLE_MS;
  const frame: CatIdleLookBackFrame = {
    ...idleLookBackFrame(directionRight),
    tailSway: Math.sin(tailPhase * 2 * Math.PI),
    tailActive: true,
  };

  const headTiltLeftEnd = HOLD_MS + HEAD_TILT_MS;
  const firstSettleEnd = headTiltLeftEnd + FIRST_SETTLE_MS;
  const headTiltRightEnd = firstSettleEnd + HEAD_TILT_MS;
  const secondSettleEnd = headTiltRightEnd + SECOND_SETTLE_MS;
  const turningEnd = secondSettleEnd + TURN_MS;
  const glanceEnd = turningEnd + GLANCE_MS;

  if (cycleElapsed < HOLD_MS) {
    return { state: next, frame };
  }
  if (cycleElapsed < headTiltLeftEnd) {
    const progress = (cycleElapsed - HOLD_MS) / HEAD_TILT_MS;
    return {
      state: next,
      frame: {
        ...frame,
        phase: "headTiltLeft",
        progress,
        headTilt: -Math.sin(progress * Math.PI),
        active: true,
      },
    };
  }
  if (cycleElapsed < firstSettleEnd) {
    return { state: next, frame };
  }
  if (cycleElapsed < headTiltRightEnd) {
    const progress = (cycleElapsed - firstSettleEnd) / HEAD_TILT_MS;
    return {
      state: next,
      frame: {
        ...frame,
        phase: "headTiltRight",
        progress,
        headTilt: Math.sin(progress * Math.PI),
        active: true,
      },
    };
  }
  if (cycleElapsed < secondSettleEnd) {
    return { state: next, frame };
  }
  if (cycleElapsed < turningEnd) {
    const progress = (cycleElapsed - secondSettleEnd) / TURN_MS;
    return {
      state: next,
      frame: {
        ...frame,
        phase: "turning",
        progress,
        amount: smoothstep(progress),
        active: true,
      },
    };
  }
  if (cycleElapsed < glanceEnd) {
    return {
      state: next,
      frame: {
        ...frame,
        phase: "glanceHold",
        progress: (cycleElapsed - turningEnd) / GLANCE_MS,
        amount: 1,
        active: true,
      },
    };
  }
  const progress = clamp((cycleElapsed - glanceEnd) / RETURN_MS, 0, 1);
  return {
    state: next,
    frame: {
      ...frame,
      phase: "returning",
      progress,
      amount: 1 - smoothstep(progress),
      active: true,
    },
  };
}

export function applyCatIdleLookBackPoint(
  point: Point,
  frame: CatIdleLookBackFrame,
): Point {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return point;
  }
  const amount = clampFinite(frame.amount, 0, 1);
  const headTilt = clampFinite(frame.headTilt, -1, 1);
  if (amount <= 0 && headTilt === 0) {
    return point;
  }

  const shoulderWeight = smoothstep((point.y - 8) / 8);
  const headWeight = smoothstep((point.y - 12) / 7.5);
  if (shoulderWeight <= 0 && headWeight <= 0) {
    return point;
  }

  const original = point;
  const pivotX = 15;
  const pivotY = 13;
  const angle = -headTilt * 0.07 * headWeight;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const x = point.x - pivotX;
  const y = point.y - pivotY;
  let next = {
    x: point.x +
      (pivotX + x * cosine - y * sine - point.x) * headWeight,
    y: point.y +
      (pivotY + x * sine + y * cosine - point.y) * headWeight,
  };

  const side = frame.directionRight ? 1 : -1;
  const normalizedX = (next.x - pivotX) / 5;
  const turningSide = clamp(side * normalizedX, 0, 1);
  const horizontalScale = 1 - 0.22 * headWeight * amount;
  next = {
    x:
      pivotX +
      (next.x - pivotX) * horizontalScale +
      side * amount * (1.45 * headWeight + 0.65 * shoulderWeight) +
      side * 0.75 * turningSide * turningSide * headWeight * amount,
    y:
      next.y -
      0.45 * turningSide * headWeight * amount,
  };

  const displacement = Math.hypot(
    next.x - original.x,
    next.y - original.y,
  );
  const maximumDisplacement = 1.2 + 1.6 * amount;
  if (displacement <= maximumDisplacement) {
    return next;
  }
  const scale = maximumDisplacement / displacement;
  return {
    x: original.x + (next.x - original.x) * scale,
    y: original.y + (next.y - original.y) * scale,
  };
}

export function applyCatIdleRearTailPoint(
  point: Point,
  frame: CatIdleLookBackFrame,
): Point {
  if (
    !frame.tailActive ||
    !Number.isFinite(frame.tailSway) ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x > 7 ||
    point.y > 8
  ) {
    return point;
  }
  const sway = clamp(frame.tailSway, -1, 1);
  const rootWeight = smoothstep((7.5 - point.x) / 4.5);
  const verticalWeight = smoothstep((8.2 - point.y) / 2.5);
  const weight = rootWeight * verticalWeight;
  return {
    x: point.x + 0.2 * sway * weight,
    y: point.y + 0.9 * sway * weight,
  };
}

export type CatIdleTailMotion =
  | "relaxedSway"
  | "tipFlick"
  | "curlUnfurl"
  | "lazySweep"
  | "questionLift";

export type CatIdleTailState = Readonly<{
  seed: number;
  remainingMask: number;
  lastMotion: CatIdleTailMotion;
  hasLastMotion: boolean;
  running: boolean;
  startedAtMs: number;
}>;

export type CatIdleTailFrame = Readonly<{
  motion: CatIdleTailMotion;
  progress: number;
  active: boolean;
}>;

export type CatIdleTailStep = Readonly<{
  state: CatIdleTailState;
  frame: CatIdleTailFrame;
}>;

const TAIL_MOTIONS = [
  "relaxedSway",
  "tipFlick",
  "curlUnfurl",
  "lazySweep",
  "questionLift",
] as const satisfies readonly CatIdleTailMotion[];

export function initialCatIdleTailState(seed: number): CatIdleTailState {
  const normalizedSeed = Number.isFinite(seed)
    ? (seed >>> 0)
    : TAIL_SEED_FALLBACK;
  return {
    seed: normalizedSeed === 0 ? TAIL_SEED_FALLBACK : normalizedSeed,
    remainingMask: TAIL_MASK,
    lastMotion: "relaxedSway",
    hasLastMotion: false,
    running: false,
    startedAtMs: 0,
  };
}

export function advanceCatIdleTail(
  state: CatIdleTailState,
  motion: MotionState,
  nowMilliseconds: number,
  reducedMotion: boolean,
): CatIdleTailStep {
  if (reducedMotion || motion !== "idle") {
    return {
      state: { ...state, running: false },
      frame: {
        motion: state.lastMotion,
        progress: 0,
        active: false,
      },
    };
  }

  const now = finiteNonNegative(nowMilliseconds);
  let next = state;
  if (!next.running) {
    next = selectTailMotion(next);
    next = { ...next, running: true, startedAtMs: now };
  } else {
    for (let advancement = 0; advancement < 1024; advancement += 1) {
      const completion = next.startedAtMs + catIdleTailDuration(next.lastMotion);
      if (now < completion) {
        break;
      }
      next = selectTailMotion(next);
      next = {
        ...next,
        startedAtMs:
          advancement === 1023 ? now : completion,
      };
    }
  }

  const duration = catIdleTailDuration(next.lastMotion);
  return {
    state: next,
    frame: {
      motion: next.lastMotion,
      progress: clamp(
        (now - next.startedAtMs) / duration,
        0,
        1 - Number.EPSILON,
      ),
      active: true,
    },
  };
}

export function catIdleTailDuration(motion: CatIdleTailMotion): number {
  switch (motion) {
    case "relaxedSway":
      return 2400;
    case "tipFlick":
      return 1800;
    case "curlUnfurl":
      return 2800;
    case "lazySweep":
      return 3200;
    case "questionLift":
      return 2400;
  }
}

export function catIdleTailOffset(
  motion: CatIdleTailMotion,
  progressValue: number,
): Point {
  if (
    !Number.isFinite(progressValue) ||
    progressValue <= 0 ||
    progressValue >= 1
  ) {
    return { x: 0, y: 0 };
  }
  const progress = clamp(progressValue, 0, 1);
  const window = smoothWindow(progress);
  const visibilityScale = 2;
  switch (motion) {
    case "relaxedSway": {
      const wave = Math.sin(progress * 2 * Math.PI) * window;
      return {
        x: 0.18 * wave * visibilityScale,
        y: 0.68 * wave * visibilityScale,
      };
    }
    case "tipFlick": {
      const local = clamp((progress - 0.3) / 0.4, 0, 1);
      if (local <= 0 || local >= 1) {
        return { x: 0, y: 0 };
      }
      const wave = Math.sin(local * 2 * Math.PI) *
        Math.sin(local * Math.PI);
      return {
        x: -0.22 * wave * visibilityScale,
        y: 1.1 * wave * visibilityScale,
      };
    }
    case "curlUnfurl": {
      const curl = Math.sin(progress * Math.PI);
      const eased = curl * curl;
      return {
        x: 0.78 * eased * visibilityScale,
        y: -0.58 * eased * visibilityScale,
      };
    }
    case "lazySweep": {
      const wave = Math.sin(progress * 2 * Math.PI) * window;
      return {
        x: -0.62 * wave * visibilityScale,
        y: 0.42 * wave * visibilityScale,
      };
    }
    case "questionLift": {
      const lift = pulseWindow(progress, 0.12, 0.44) *
        (1 - pulseWindow(progress, 0.7, 0.98));
      return {
        x: 0.5 * lift * visibilityScale,
        y: 1.28 * lift * visibilityScale,
      };
    }
  }
}

export function applyCatIdleTailPoint(
  point: Point,
  frame: CatIdleTailFrame,
): Point {
  if (
    !frame.active ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x >= 12.4
  ) {
    return point;
  }
  const raw = clamp((12.4 - point.x) / (12.4 - 2.8), 0, 1);
  const influence = smoothstep(raw);
  const offset = catIdleTailOffset(frame.motion, frame.progress);
  let xWeight = influence;
  let yWeight = influence;
  switch (frame.motion) {
    case "relaxedSway":
      yWeight = influence * (1 - 1.75 * influence);
      break;
    case "tipFlick":
      xWeight = influence * influence * influence;
      yWeight = xWeight;
      break;
    case "curlUnfurl":
      xWeight = influence * Math.sqrt(influence);
      yWeight = xWeight;
      break;
    case "lazySweep":
      xWeight = Math.sqrt(influence);
      yWeight = Math.pow(influence, 0.75);
      break;
    case "questionLift":
      xWeight = influence * influence;
      yWeight = xWeight;
      break;
  }
  return {
    x: point.x + offset.x * xWeight,
    y: point.y + offset.y * yWeight,
  };
}

function idleLookBackFrame(directionRight: boolean): CatIdleLookBackFrame {
  return {
    phase: "rearHold",
    progress: 0,
    amount: 0,
    headTilt: 0,
    tailSway: 0,
    directionRight,
    active: false,
    tailActive: false,
  };
}

function selectTailMotion(state: CatIdleTailState): CatIdleTailState {
  let remainingMask = state.remainingMask & TAIL_MASK;
  if (remainingMask === 0) {
    remainingMask = TAIL_MASK;
  }
  let candidates = remainingMask;
  if (
    state.hasLastMotion &&
    popcount(candidates) > 1
  ) {
    candidates &= ~tailMotionBit(state.lastMotion);
  }
  if (candidates === 0) {
    candidates = remainingMask;
  }
  const seed = nextTailSeed(state.seed);
  const selection = seed % popcount(candidates);
  let candidateIndex = 0;
  let selected = 0;
  for (let index = 0; index < TAIL_MOTIONS.length; index += 1) {
    const bit = 1 << index;
    if ((candidates & bit) === 0) {
      continue;
    }
    if (candidateIndex === selection) {
      selected = index;
      break;
    }
    candidateIndex += 1;
  }
  const lastMotion = TAIL_MOTIONS[selected]!;
  return {
    ...state,
    seed,
    remainingMask: remainingMask & ~tailMotionBit(lastMotion),
    lastMotion,
    hasLastMotion: true,
  };
}

function nextTailSeed(seed: number): number {
  let next = seed >>> 0;
  next ^= next << 13;
  next ^= next >>> 17;
  next ^= next << 5;
  next >>>= 0;
  return next === 0 ? TAIL_SEED_FALLBACK : next;
}

function tailMotionBit(motion: CatIdleTailMotion): number {
  return 1 << TAIL_MOTIONS.indexOf(motion);
}

function popcount(value: number): number {
  let count = 0;
  let remaining = value >>> 0;
  while (remaining !== 0) {
    count += remaining & 1;
    remaining >>>= 1;
  }
  return count;
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function smoothstep(value: number): number {
  const clamped = clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function smoothWindow(progress: number): number {
  return smoothstep(progress / 0.22) *
    (1 - smoothstep((progress - 0.78) / 0.22));
}

function pulseWindow(progress: number, start: number, end: number): number {
  return smoothstep((progress - start) / (end - start));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function clampFinite(
  value: number,
  minimum: number,
  maximum: number,
): number {
  return Number.isFinite(value) ? clamp(value, minimum, maximum) : 0;
}
