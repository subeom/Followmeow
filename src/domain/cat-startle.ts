// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Startle state is independently reexpressed from Deskflow v2.0.32, commit
// 6755739860769c57861d2ac964dff03d340056d4. See
// artwork/source/deskflow-v2.0.32/NOTICE.md.

import type { LanguageGlyph, Point } from "./types";

export const CAT_STARTLE_DURATION_MS = 300;
export const CAT_STARTLE_MINIMUM_INTERVAL_MS = 50;

type KnownGlyph = Exclude<LanguageGlyph, "hidden">;

export type CatStartleState = Readonly<{
  latestGlyph: KnownGlyph | "hidden";
  active: boolean;
  pending: boolean;
  hasStarted: boolean;
  startedAtMs: number;
  lastStartedAtMs: number;
}>;

export type CatStartleFrame = Readonly<{
  active: boolean;
  progress: number;
  recoilOffsetX: number;
  horizontalScale: number;
  dorsalLift: number;
  haloScale: number;
  haloAlpha: number;
}>;

export type CatStartleStep = Readonly<{
  state: CatStartleState;
  frame: CatStartleFrame;
}>;

const REST_FRAME: CatStartleFrame = Object.freeze({
  active: false,
  progress: 0,
  recoilOffsetX: 0,
  horizontalScale: 1,
  dorsalLift: 0,
  haloScale: 1,
  haloAlpha: 0,
});

export function initialCatStartleState(): CatStartleState {
  return {
    latestGlyph: "hidden",
    active: false,
    pending: false,
    hasStarted: false,
    startedAtMs: 0,
    lastStartedAtMs: 0,
  };
}

export function triggerCatStartle(
  state: CatStartleState,
  previousGlyph: LanguageGlyph,
  glyph: LanguageGlyph,
  nowMilliseconds: number,
  reducedMotion: boolean,
): CatStartleState {
  if (reducedMotion) {
    return { ...state, active: false, pending: false };
  }
  if (
    previousGlyph === glyph ||
    previousGlyph === "hidden" ||
    glyph === "hidden"
  ) {
    return state;
  }
  const now = finiteNonNegative(nowMilliseconds);
  const latest: KnownGlyph = glyph;
  if (
    !state.hasStarted ||
    now - state.lastStartedAtMs >= CAT_STARTLE_MINIMUM_INTERVAL_MS
  ) {
    return {
      ...state,
      latestGlyph: latest,
      active: true,
      pending: false,
      hasStarted: true,
      startedAtMs: now,
      lastStartedAtMs: now,
    };
  }
  return {
    ...state,
    latestGlyph: latest,
    pending: true,
  };
}

export function advanceCatStartle(
  state: CatStartleState,
  nowMilliseconds: number,
  reducedMotion: boolean,
): CatStartleStep {
  if (reducedMotion) {
    return {
      state: { ...state, active: false, pending: false },
      frame: REST_FRAME,
    };
  }
  const now = finiteNonNegative(nowMilliseconds);
  let next = state;
  if (
    next.pending &&
    now - next.lastStartedAtMs >= CAT_STARTLE_MINIMUM_INTERVAL_MS
  ) {
    const startedAtMs =
      next.lastStartedAtMs + CAT_STARTLE_MINIMUM_INTERVAL_MS;
    next = {
      ...next,
      active: true,
      pending: false,
      startedAtMs,
      lastStartedAtMs: startedAtMs,
    };
  }
  if (!next.active) {
    return { state: next, frame: REST_FRAME };
  }
  const age = now - next.startedAtMs;
  if (age >= CAT_STARTLE_DURATION_MS) {
    return {
      state: { ...next, active: false, pending: false },
      frame: REST_FRAME,
    };
  }
  const progress = clamp(age / CAT_STARTLE_DURATION_MS, 0, 1);
  const haloEnvelope = Math.sin(progress * Math.PI);
  const frame = {
    active: true,
    progress,
    recoilOffsetX: 0,
    horizontalScale: 1,
    dorsalLift: 0,
    haloScale: 1 + 0.12 * haloEnvelope,
    haloAlpha: 0.16 * haloEnvelope,
  };
  if (age <= 70) {
    const attack = smoothstep(age / 70);
    return {
      state: next,
      frame: Object.freeze({
        ...frame,
        recoilOffsetX: normalizeZero(-0.45 * attack),
        horizontalScale: 1 - 0.08 * attack,
      }),
    };
  }
  if (age <= 160) {
    const rise = smoothstep((age - 70) / 90);
    return {
      state: next,
      frame: Object.freeze({
        ...frame,
        recoilOffsetX: normalizeZero(-0.45 * (1 - rise)),
        horizontalScale: 0.92 + 0.08 * rise,
        dorsalLift: 2.4 * rise,
      }),
    };
  }
  const settle = smoothstep((age - 160) / 140);
  return {
    state: next,
    frame: Object.freeze({
      ...frame,
      dorsalLift: 2.4 * (1 - settle),
    }),
  };
}

export function applyCatStartlePoint(
  point: Point,
  frame: CatStartleFrame,
  dorsalContour: boolean,
  // The drawn side view carries its back higher than the rear-view idle art.
  drawn = false,
): Point {
  if (
    !frame.active ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    return point;
  }
  const x = point.x;
  const next = {
    x:
      15 +
      (x - 15) * frame.horizontalScale +
      frame.recoilOffsetX,
    y: point.y,
  };
  if (!dorsalContour || frame.dorsalLift <= 0) {
    return next;
  }
  const hackles = drawn
    ? { fromX: 9, toX: 18.5, fromY: 14, toY: 18.5 }
    : { fromX: 11.5, toX: 17.2, fromY: 9.5, toY: 14.2 };
  const horizontalWeight =
    smoothstep((x - hackles.fromX) / 2.5) *
    (1 - smoothstep((x - hackles.toX) / 1.5));
  const verticalWeight =
    smoothstep((point.y - hackles.fromY) / 2) *
    (1 - smoothstep((point.y - hackles.toY) / 2));
  return {
    ...next,
    y:
      next.y +
      frame.dorsalLift * horizontalWeight * verticalWeight,
  };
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
