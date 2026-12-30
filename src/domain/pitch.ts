// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// How far each companion tips toward the way it is travelling, and how a tipped
// drawing is kept inside its overlay. Pitch is positive nose-up, whichever way
// the companion faces.

import { normalizeAngle } from "./pursuit";
import type { CompanionStyle, Point } from "./types";

// Degrees. Walkers climb and dive with the path, birds and swimmers further,
// robots and penguins barely; the floaters below only lean into travel.
export const PITCH_LIMIT_DEGREES: Readonly<Record<CompanionStyle, number>> = {
  cat: 32,
  copilot: 18,
  fox: 28,
  bunny: 26,
  penguin: 14,
  owl: 26,
  dragon: 38,
  robot: 12,
  ghost: 20,
  jellyfish: 26,
  axolotl: 32,
  hummingbird: 42,
};

// Upright bodies that drift: their top leans the way they move sideways and
// they stay upright rising or sinking.
const FLOATERS: ReadonlySet<CompanionStyle> = new Set(["ghost", "jellyfish"]);

// It starts to tip above the first speed and tips fully above the second, in
// DIP per second at 100% follow speed: slowing down levels it out again.
export const PITCH_SPEED_FROM = 25;
export const PITCH_SPEED_FULL = 110;
const PITCH_EASE_SECONDS = 0.09;
const PITCH_MAX_RATE = 5;

export function travelPitch(
  velocity: Point,
  style: CompanionStyle,
  speedMultiplier: number,
): number {
  const speed = Math.hypot(velocity.x, velocity.y);
  if (!(speed > 0)) {
    return 0;
  }
  const weight = smoothstep(
    (speed / speedMultiplier - PITCH_SPEED_FROM) /
      (PITCH_SPEED_FULL - PITCH_SPEED_FROM),
  );
  const limit = (PITCH_LIMIT_DEGREES[style] * Math.PI) / 180;
  if (FLOATERS.has(style)) {
    return -limit * (Math.abs(velocity.x) / speed) * weight;
  }
  // Screen y grows downward.
  const climb = Math.atan2(-velocity.y, Math.abs(velocity.x));
  return Math.max(-limit, Math.min(limit, climb)) * weight;
}

export function advancePitch(
  previous: number,
  velocity: Point,
  style: CompanionStyle,
  speedMultiplier: number,
  elapsedMs: number,
): number {
  const from = Number.isFinite(previous) ? previous : 0;
  const seconds = Math.max(0, Math.min(elapsedMs, 100)) / 1_000;
  const eased =
    (travelPitch(velocity, style, speedMultiplier) - from) *
    (1 - Math.exp(-seconds / PITCH_EASE_SECONDS));
  const most = PITCH_MAX_RATE * seconds;
  return from + Math.max(-most, Math.min(most, eased));
}

// Frames carry the pitch as the heading of the body, as seen on screen.
export function pitchHeading(pitch: number, facesRight: boolean): number {
  return normalizeAngle(facesRight ? pitch : Math.PI - pitch);
}

// The nose-up angle of a heading, whichever way it faces: never past upright.
export function headingPitch(heading: number): number {
  return Number.isFinite(heading)
    ? Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)))
    : 0;
}

// Looks whose overlay fit is measured separately: the classic Cat and Copilot
// are drawn by the SVG, every other companion by the canvas.
export type PitchLook = "classic" | CompanionStyle;

// At the pitch limit: how much to shrink, and how far to move, toward the head
// (x) and down (y), in view units. In between it scales with the pitch. Measured
// by drawing every look's walking and running poses at the limit.
export type PitchFit = Readonly<{ shrink: number; x: number; y: number }>;

export const PITCH_FITS: Readonly<
  Record<PitchLook, Readonly<{ up: PitchFit; down: PitchFit }>>
> = {
  classic: { up: fit(0.12, 1.1, 0), down: fit(0.12, -0.4, -0.6) },
  // Copilot keeps its squares in view itself.
  copilot: { up: fit(0, 0, 0), down: fit(0, 0, 0) },
  cat: { up: fit(0.11, 0.35, -1.9), down: fit(0.07, -0.1, -2.6) },
  fox: { up: fit(0.1, 0, -1.8), down: fit(0.05, 0.6, -1.4) },
  bunny: { up: fit(0.11, 0, -2), down: fit(0.02, 1.2, -0.7) },
  penguin: { up: fit(0, 0, -1), down: fit(0, 0, -0.2) },
  owl: { up: fit(0.1, 1, -0.1), down: fit(0.14, -0.1, -0.3) },
  dragon: { up: fit(0.02, 0, -2.3), down: fit(0.03, 0, -1.6) },
  robot: { up: fit(0.01, 0, -0.3), down: fit(0.02, 0, -0.6) },
  ghost: { up: fit(0, 0, 0), down: fit(0, 0, 0) },
  jellyfish: { up: fit(0, 0, 0), down: fit(0, 0, 0.1) },
  axolotl: { up: fit(0.1, 0, -3.1), down: fit(0.09, 0.2, -0.9) },
  hummingbird: { up: fit(0, 0.3, -1.1), down: fit(0, -0.1, 0) },
};

function fit(shrink: number, x: number, y: number): PitchFit {
  return { shrink, x, y };
}

// The point of the body that stays put while it tips, in view units.
export const PITCH_PIVOT: Readonly<Point> = Object.freeze({ x: 15, y: 17 });

// Affine [a, b, c, d, e, f], the order of CanvasRenderingContext2D.transform and
// SVG matrix(), in the 30 x 28 view box (y down). facing runs -1..1 through a
// turn, so the tip mirrors smoothly and is level seen from the front.
export function pitchTransform(
  look: PitchLook,
  style: CompanionStyle,
  pitch: number,
  facing: number,
): readonly [number, number, number, number, number, number] {
  const turn = Math.max(-1, Math.min(1, Number.isFinite(facing) ? facing : 1));
  const tip = Number.isFinite(pitch) ? pitch : 0;
  const limit = (PITCH_LIMIT_DEGREES[style] * Math.PI) / 180;
  const fit = tip >= 0 ? PITCH_FITS[look].up : PITCH_FITS[look].down;
  const amount = Math.min(1, Math.abs(tip) / limit) * Math.abs(turn);
  const scale = 1 - fit.shrink * amount;
  // Canvas and SVG angles run clockwise; a nose-up body facing right turns
  // counter-clockwise.
  const angle = -tip * turn;
  const cos = Math.cos(angle) * scale;
  const sin = Math.sin(angle) * scale;
  const { x: px, y: py } = PITCH_PIVOT;
  const moveX = fit.x * amount * Math.sign(turn);
  const moveY = fit.y * amount;
  return [
    cos,
    sin,
    -sin,
    cos,
    px + moveX - (cos * px - sin * py),
    py + moveY - (sin * px + cos * py),
  ];
}

function smoothstep(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function transformPoint(
  matrix: readonly [number, number, number, number, number, number],
  point: Point,
): Point {
  const [a, b, c, d, e, f] = matrix;
  return { x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f };
}
