// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import type { ClipboardComedyFrame } from "./clipboard-comedy";
import { headingPitch } from "./pitch";
import type { MotionState, Point } from "./types";

export const COPILOT_CENTER_X = 15;
export const COPILOT_CENTER_Y = 14;
export const COPILOT_SCALE = 21.0;

// 2026 two-squircle XOR proportions (fitted to Microsoft Design "More than a mark")
export const COPILOT_FORM_HALF_W = 0.318 * COPILOT_SCALE;
export const COPILOT_FORM_HALF_H = 0.38 * COPILOT_SCALE;
export const COPILOT_FORM_RADIUS = 0.191 * COPILOT_SCALE;
export const COPILOT_SKEW_K = 0.2; // exact 1:5 rightward slant (skewX -11.31 deg)
export const COPILOT_REST_DX = 0.19 * COPILOT_SCALE;
export const COPILOT_REST_DY = 0.12 * COPILOT_SCALE;

// Official 2026 Copilot idle cycle: Thinking -> Planning -> Retrieval
export const COPILOT_IDLE_ACT_MS = 5_400;
export const COPILOT_IDLE_CYCLE_MS = COPILOT_IDLE_ACT_MS * 3;
export const COPILOT_GESTURE_START_MS = 1_500;
export const COPILOT_GESTURE_DURATION_MS = 2_600;

export const COPILOT_GRADIENT_A = Object.freeze({
  start: "#139FF5",
  mid: "#3CB7B5",
  end: "#C0D332",
});

export const COPILOT_GRADIENT_B = Object.freeze({
  start: "#A04DE8",
  mid: "#EB5792",
  end: "#FDA659",
});

export type CopilotGestureKind = "rest" | "thinking" | "planning" | "retrieval";

export type CopilotFormPose = Readonly<{
  cx: number;
  cy: number;
  scaleX: number;
  scaleY: number;
  rotateRad: number;
  skewK: number;
}>;

export type CopilotMotionInput = Readonly<{
  motion: MotionState;
  phaseMs: number;
  observedAtMs: number;
  facesRight: boolean;
  facingScaleX: number;
  bodyHeadingRadians: number;
  idleWeight: number;
  startleProgress: number;
  startleActive: boolean;
  reducedMotion: boolean;
  clipboard: ClipboardComedyFrame;
}>;

export type CopilotGeometryFrame = Readonly<{
  gesture: CopilotGestureKind;
  formA: CopilotFormPose;
  formB: CopilotFormPose;
  formAPath: string;
  formBPath: string;
  glyphCenterX: number;
  glyphCenterY: number;
  glyphScale: number;
  auraAlpha: number;
  auraScale: number;
  anchors: Readonly<{
    mouth: Point;
    faceBridge: Point;
    saddle: Point;
  }>;
}>;

const KAPPA = 0.5522847498;
const TWO_PI = Math.PI * 2;
const BASE_GROUND_Y = 24.0;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function bell(t: number): number {
  const c = clamp(t, 0, 1);
  return Math.sin(c * Math.PI);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function fmt(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

// Compute the two-form offset & transform for the 3 official 2026 Copilot idle gestures
// (Thinking, Planning, Retrieval) plus subtle organic breathing between gestures.
export function copilotIdleGestureAt(
  observedAtMs: number,
  reducedMotion: boolean,
): Readonly<{
  gesture: CopilotGestureKind;
  formA: CopilotFormPose;
  formB: CopilotFormPose;
  auraBoost: number;
}> {
  const restA: CopilotFormPose = {
    cx: COPILOT_CENTER_X - COPILOT_REST_DX,
    cy: COPILOT_CENTER_Y - COPILOT_REST_DY,
    scaleX: 1,
    scaleY: 1,
    rotateRad: 0,
    skewK: COPILOT_SKEW_K,
  };
  const restB: CopilotFormPose = {
    cx: COPILOT_CENTER_X + COPILOT_REST_DX,
    cy: COPILOT_CENTER_Y + COPILOT_REST_DY,
    scaleX: 1,
    scaleY: 1,
    rotateRad: 0,
    skewK: COPILOT_SKEW_K,
  };
  if (reducedMotion || !Number.isFinite(observedAtMs)) {
    return { gesture: "rest", formA: restA, formB: restB, auraBoost: 0 };
  }

  const cycleMs =
    ((observedAtMs % COPILOT_IDLE_CYCLE_MS) + COPILOT_IDLE_CYCLE_MS) %
    COPILOT_IDLE_CYCLE_MS;
  const actIndex = Math.floor(cycleMs / COPILOT_IDLE_ACT_MS);
  const actMs = cycleMs - actIndex * COPILOT_IDLE_ACT_MS;

  // Calm breathing baseline between gestures
  const breathePhase = (observedAtMs / 2_800) * TWO_PI;
  const breatheDx = Math.sin(breathePhase) * 0.24;
  const breatheScale = 1 + Math.sin(breathePhase) * 0.022;
  const breatheY = Math.cos(breathePhase) * 0.22;

  const gestureEnd = COPILOT_GESTURE_START_MS + COPILOT_GESTURE_DURATION_MS;
  if (actMs < COPILOT_GESTURE_START_MS || actMs > gestureEnd) {
    return {
      gesture: "rest",
      formA: {
        ...restA,
        cx: restA.cx - breatheDx,
        cy: restA.cy + breatheY,
        scaleX: breatheScale,
        scaleY: breatheScale,
      },
      formB: {
        ...restB,
        cx: restB.cx + breatheDx,
        cy: restB.cy + breatheY,
        scaleX: breatheScale,
        scaleY: breatheScale,
      },
      auraBoost: 0,
    };
  }

  const u = (actMs - COPILOT_GESTURE_START_MS) / COPILOT_GESTURE_DURATION_MS;

  if (actIndex === 0) {
    // Official Thinking: Form B glides inward to nest inside Form A (hollow slanted ring!),
    // breathes softly inside, then glides back out to the diagonal pair.
    let nest = 0;
    if (u < 0.34) {
      nest = smoothstep(u / 0.34);
    } else if (u < 0.66) {
      const holdU = (u - 0.34) / 0.32;
      nest = 1 - 0.06 * Math.sin(holdU * Math.PI);
    } else {
      nest = 1 - smoothstep((u - 0.66) / 0.34);
    }
    const pulse = Math.sin(u * Math.PI * 2) * 0.03 * nest;
    return {
      gesture: "thinking",
      formA: {
        cx: lerp(restA.cx, COPILOT_CENTER_X - 0.15, nest),
        cy: lerp(restA.cy, COPILOT_CENTER_Y, nest),
        scaleX: lerp(1, 1.13, nest) + pulse,
        scaleY: lerp(1, 1.11, nest) - pulse,
        rotateRad: 0.05 * Math.sin(u * Math.PI),
        skewK: COPILOT_SKEW_K,
      },
      formB: {
        cx: lerp(restB.cx, COPILOT_CENTER_X + 0.15, nest),
        cy: lerp(restB.cy, COPILOT_CENTER_Y, nest),
        scaleX: lerp(1, 0.63, nest) - pulse,
        scaleY: lerp(1, 0.63, nest) + pulse,
        rotateRad: -0.05 * Math.sin(u * Math.PI),
        skewK: COPILOT_SKEW_K,
      },
      auraBoost: 0.12 * nest,
    };
  }

  if (actIndex === 1) {
    // Official Planning: Both forms orbit smoothly around center (vertical stack -> side-by-side -> diagonal reunite)
    // with rhythmic step-like easing so each configuration reads clearly!
    const restAngle = Math.atan2(COPILOT_REST_DY, COPILOT_REST_DX);
    const restRadius = Math.hypot(COPILOT_REST_DX, COPILOT_REST_DY);
    // Two clean planning beats: swing +108 deg (vertical over/under) then glide back smoothly
    const orbitArc =
      u < 0.5
        ? smoothstep(u * 2) * (Math.PI * 0.62)
        : (1 - smoothstep((u - 0.5) * 2)) * (Math.PI * 0.62);
    const angle = restAngle + orbitArc;
    const radius = restRadius * (1 + 0.08 * Math.sin(u * Math.PI * 2));
    const dx = Math.cos(angle) * radius;
    const dy = Math.sin(angle) * radius;
    const scalePulse = 0.055 * Math.sin(u * Math.PI * 2);
    return {
      gesture: "planning",
      formA: {
        cx: COPILOT_CENTER_X - dx,
        cy: COPILOT_CENTER_Y - dy,
        scaleX: 1 + scalePulse,
        scaleY: 1 - scalePulse * 0.6,
        rotateRad: 0.07 * Math.sin(u * Math.PI),
        skewK: COPILOT_SKEW_K,
      },
      formB: {
        cx: COPILOT_CENTER_X + dx,
        cy: COPILOT_CENTER_Y + dy,
        scaleX: 1 - scalePulse,
        scaleY: 1 + scalePulse * 0.6,
        rotateRad: 0.07 * Math.sin(u * Math.PI),
        skewK: COPILOT_SKEW_K,
      },
      auraBoost: 0.1 * bell(u),
    };
  }

  // Official Retrieval: Both forms compact into twin floating tiles, pull apart cleanly,
  // alternate a playful fetch bob, then magnetically snap back together with elastic settle!
  let split = 0;
  let bob = 0;
  let snapBounce = 0;
  if (u < 0.28) {
    split = smoothstep(u / 0.28);
  } else if (u < 0.72) {
    split = 1;
    const fetchU = (u - 0.28) / 0.44;
    bob = Math.sin(fetchU * TWO_PI) * 1.35;
  } else {
    const retU = (u - 0.72) / 0.28;
    split = 1 - smoothstep(retU);
    snapBounce = Math.sin(retU * Math.PI) * 0.055;
  }
  const tileScale = lerp(1, 0.71, split) + snapBounce;
  const sepDx = lerp(COPILOT_REST_DX, COPILOT_REST_DX + 2.45, split);
  const sepDy = lerp(COPILOT_REST_DY, COPILOT_REST_DY - 0.65, split);
  return {
    gesture: "retrieval",
    formA: {
      cx: COPILOT_CENTER_X - sepDx,
      cy: COPILOT_CENTER_Y - sepDy - bob,
      scaleX: tileScale,
      scaleY: tileScale,
      rotateRad: -0.06 * split,
      skewK: COPILOT_SKEW_K,
    },
    formB: {
      cx: COPILOT_CENTER_X + sepDx,
      cy: COPILOT_CENTER_Y + sepDy + bob,
      scaleX: tileScale,
      scaleY: tileScale,
      rotateRad: 0.06 * split,
      skewK: COPILOT_SKEW_K,
    },
    auraBoost: 0.14 * split,
  };
}

function blendPose(a: CopilotFormPose, b: CopilotFormPose, t: number): CopilotFormPose {
  return {
    cx: lerp(a.cx, b.cx, t),
    cy: lerp(a.cy, b.cy, t),
    scaleX: lerp(a.scaleX, b.scaleX, t),
    scaleY: lerp(a.scaleY, b.scaleY, t),
    rotateRad: lerp(a.rotateRad, b.rotateRad, t),
    skewK: lerp(a.skewK, b.skewK, t),
  };
}

function copilotFormBounds(pose: CopilotFormPose): Readonly<{
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}> {
  const hw = COPILOT_FORM_HALF_W * pose.scaleX;
  const hh = COPILOT_FORM_HALF_H * pose.scaleY;
  const cos = Math.cos(pose.rotateRad);
  const sin = Math.sin(pose.rotateRad);
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const lx of [-hw, hw]) {
    for (const ly of [-hh, hh]) {
      const sx = lx - pose.skewK * ly;
      const x = pose.cx + sx * cos - ly * sin;
      const y = pose.cy + sx * sin + ly * cos;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return { minX, maxX, minY, maxY };
}

function containFormsInViewport(
  formA: CopilotFormPose,
  formB: CopilotFormPose,
  topReserveY: number,
): Readonly<{ formA: CopilotFormPose; formB: CopilotFormPose }> {
  const bA = copilotFormBounds(formA);
  const bB = copilotFormBounds(formB);
  const minX = Math.min(bA.minX, bB.minX);
  const maxX = Math.max(bA.maxX, bB.maxX);
  const minY = Math.min(bA.minY, bB.minY);
  const maxY = Math.max(bA.maxY, bB.maxY);

  const safeMinX = 0.8;
  const safeMaxX = 29.2;
  const safeMinY = topReserveY;
  const safeMaxY = 27.2;
  const spanX = Math.max(1e-3, maxX - minX);
  const spanY = Math.max(1e-3, maxY - minY);
  const fitScale = Math.min(
    1,
    (safeMaxX - safeMinX) / spanX,
    (safeMaxY - safeMinY) / spanY,
  );
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const targetMidX = clamp(
    midX,
    safeMinX + (spanX * fitScale) / 2,
    safeMaxX - (spanX * fitScale) / 2,
  );
  const targetMidY = clamp(
    midY,
    safeMinY + (spanY * fitScale) / 2,
    safeMaxY - (spanY * fitScale) / 2,
  );

  if (
    fitScale >= 0.9999 &&
    Math.abs(targetMidX - midX) < 1e-4 &&
    Math.abs(targetMidY - midY) < 1e-4
  ) {
    return { formA, formB };
  }

  const adjust = (pose: CopilotFormPose): CopilotFormPose => ({
    ...pose,
    cx: targetMidX + (pose.cx - midX) * fitScale,
    cy: targetMidY + (pose.cy - midY) * fitScale,
    scaleX: pose.scaleX * fitScale,
    scaleY: pose.scaleY * fitScale,
  });
  return { formA: adjust(formA), formB: adjust(formB) };
}

// Generate an exact smooth slanted rounded-rectangle SVG path (M/L/C/Z) in 30x28 coordinates
// so both SVG renderer and software tray rasterizer render 100% identical geometry.
export function copilotFormPathData(pose: CopilotFormPose): string {
  const hw = COPILOT_FORM_HALF_W * pose.scaleX;
  const hh = COPILOT_FORM_HALF_H * pose.scaleY;
  const r = Math.min(
    COPILOT_FORM_RADIUS * Math.min(pose.scaleX, pose.scaleY),
    hw * 0.92,
    hh * 0.92,
  );
  const c = r * KAPPA;
  const cos = Math.cos(pose.rotateRad);
  const sin = Math.sin(pose.rotateRad);
  const skew = pose.skewK;

  const map = (lx: number, ly: number): readonly [number, number] => {
    // Apply rightward slant (top +x, bottom -x in Y-down SVG space), then rotate, then translate
    const sx = lx - skew * ly;
    const sy = ly;
    return [
      pose.cx + sx * cos - sy * sin,
      pose.cy + sx * sin + sy * cos,
    ];
  };

  const p = (lx: number, ly: number) => {
    const [x, y] = map(lx, ly);
    return `${fmt(x)} ${fmt(y)}`;
  };
  const cub = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x: number,
    y: number,
  ) => `C ${p(x1, y1)} ${p(x2, y2)} ${p(x, y)}`;

  // Clockwise rounded rectangle around (0, 0)
  return [
    `M ${p(-hw + r, -hh)}`,
    `L ${p(hw - r, -hh)}`,
    cub(hw - r + c, -hh, hw, -hh + r - c, hw, -hh + r),
    `L ${p(hw, hh - r)}`,
    cub(hw, hh - r + c, hw - r + c, hh, hw - r, hh),
    `L ${p(-hw + r, hh)}`,
    cub(-hw + r - c, hh, -hw, hh - r + c, -hw, hh - r),
    `L ${p(-hw, -hh + r)}`,
    cub(-hw, -hh + r - c, -hw + r - c, -hh, -hw + r, -hh),
    "Z",
  ].join(" ");
}

export function buildCopilotGeometryFrame(
  input: CopilotMotionInput,
): CopilotGeometryFrame {
  const dirSign = input.facesRight ? 1 : -1;
  const idleStep = copilotIdleGestureAt(input.observedAtMs, input.reducedMotion);
  const idleWeight = input.reducedMotion
    ? 1
    : clamp(input.idleWeight, 0, 1);

  // Moving choreography (Walk: playful tandem leapfrog waltz, Run: turbo split-stream sprint)
  let movA: CopilotFormPose = {
    cx: COPILOT_CENTER_X - COPILOT_REST_DX * dirSign,
    cy: COPILOT_CENTER_Y - COPILOT_REST_DY,
    scaleX: 1,
    scaleY: 1,
    rotateRad: 0,
    skewK: COPILOT_SKEW_K * dirSign,
  };
  let movB: CopilotFormPose = {
    cx: COPILOT_CENTER_X + COPILOT_REST_DX * dirSign,
    cy: COPILOT_CENTER_Y + COPILOT_REST_DY,
    scaleX: 1,
    scaleY: 1,
    rotateRad: 0,
    skewK: COPILOT_SKEW_K * dirSign,
  };
  let movAura = 0;

  if (!input.reducedMotion && idleWeight < 0.999) {
    const isRun = input.motion === "run";
    const cycleMs = isRun ? 380 : 660;
    const gaitAngle = ((input.phaseMs % cycleMs) / cycleMs) * TWO_PI;
    const wave = Math.sin(gaitAngle);
    const waveOpp = Math.sin(gaitAngle + Math.PI);

    if (isRun) {
      // Turbo Split-Stream Sprint: leading tile reaches forward & stretches aerodynamically,
      // trailing tile drafts dynamically behind with an energetic stride pulse!
      const sprintSpread = 1.65 + 0.55 * Math.sin(gaitAngle * 2);
      const bob = Math.abs(wave) * 0.85;
      const bank = dirSign * 0.14;
      const skew = COPILOT_SKEW_K * dirSign + dirSign * 0.12;
      movA = {
        cx: COPILOT_CENTER_X - (COPILOT_REST_DX + sprintSpread) * dirSign + wave * 0.75 * dirSign,
        cy: COPILOT_CENTER_Y - COPILOT_REST_DY * 0.72 - bob * 0.7 + waveOpp * 0.55,
        scaleX: 1.07 + 0.05 * wave,
        scaleY: 0.91 - 0.04 * wave,
        rotateRad: bank,
        skewK: skew,
      };
      movB = {
        cx: COPILOT_CENTER_X + (COPILOT_REST_DX + sprintSpread) * dirSign + wave * 0.75 * dirSign,
        cy: COPILOT_CENTER_Y + COPILOT_REST_DY * 0.72 - bob * 0.7 + wave * 0.55,
        scaleX: 1.07 - 0.05 * wave,
        scaleY: 0.91 + 0.04 * wave,
        rotateRad: bank,
        skewK: skew,
      };
      movAura = 0.15;
    } else {
      // Playful Walk Leapfrog Waltz: alternating bouncy hops & elastic squash-and-stretch!
      const hopA = Math.max(0, wave) * 1.45;
      const hopB = Math.max(0, waveOpp) * 1.45;
      const stride = wave * 0.95 * dirSign;
      const bank = dirSign * 0.07;
      const skew = COPILOT_SKEW_K * dirSign + dirSign * 0.05;
      movA = {
        cx: COPILOT_CENTER_X - COPILOT_REST_DX * dirSign + stride,
        cy: COPILOT_CENTER_Y - COPILOT_REST_DY - hopA + 0.35,
        scaleX: 1 + 0.06 * Math.cos(gaitAngle),
        scaleY: 1 - 0.05 * Math.cos(gaitAngle),
        rotateRad: bank - wave * 0.06,
        skewK: skew,
      };
      movB = {
        cx: COPILOT_CENTER_X + COPILOT_REST_DX * dirSign - stride,
        cy: COPILOT_CENTER_Y + COPILOT_REST_DY - hopB + 0.35,
        scaleX: 1 - 0.06 * Math.cos(gaitAngle),
        scaleY: 1 + 0.05 * Math.cos(gaitAngle),
        rotateRad: bank + wave * 0.06,
        skewK: skew,
      };
      movAura = 0.06;
    }
  }

  // Blend smoothly between idle official gesture and moving choreography
  // Keep idle upright canonical slant (right-leaning 2026 logo) when settled!
  let formA = blendPose(movA, idleStep.formA, idleWeight);
  let formB = blendPose(movB, idleStep.formB, idleWeight);

  // Direction-flip orbital compression: smoothly compress horizontal offset through center on turns
  const turnCompression = input.reducedMotion
    ? 1
    : clamp(1 - (1 - input.facingScaleX) * 2.2, 0.54, 1);
  if (turnCompression < 0.999) {
    const turnAmount = 1 - turnCompression;
    formA = {
      ...formA,
      cx: COPILOT_CENTER_X + (formA.cx - COPILOT_CENTER_X) * turnCompression,
      scaleX: formA.scaleX * (0.86 + 0.14 * turnCompression),
      rotateRad: formA.rotateRad + dirSign * turnAmount * 0.28,
    };
    formB = {
      ...formB,
      cx: COPILOT_CENTER_X + (formB.cx - COPILOT_CENTER_X) * turnCompression,
      scaleX: formB.scaleX * (0.86 + 0.14 * turnCompression),
      rotateRad: formB.rotateRad + dirSign * turnAmount * 0.28,
    };
  }

  // Language switch (한 <-> A) Copilot Spark Bloom: pop both squares radially outward + halo flash
  let startleAura = 0;
  let glyphScale = 1;
  if (!input.reducedMotion && input.startleActive) {
    const bloom = bell(input.startleProgress);
    const push = 1 + 0.38 * bloom;
    formA = {
      ...formA,
      cx: COPILOT_CENTER_X + (formA.cx - COPILOT_CENTER_X) * push,
      cy: COPILOT_CENTER_Y + (formA.cy - COPILOT_CENTER_Y) * push - 0.55 * bloom,
      scaleX: formA.scaleX * (1 + 0.08 * bloom),
      scaleY: formA.scaleY * (1 + 0.08 * bloom),
    };
    formB = {
      ...formB,
      cx: COPILOT_CENTER_X + (formB.cx - COPILOT_CENTER_X) * push,
      cy: COPILOT_CENTER_Y + (formB.cy - COPILOT_CENTER_Y) * push - 0.55 * bloom,
      scaleX: formB.scaleX * (1 + 0.08 * bloom),
      scaleY: formB.scaleY * (1 + 0.08 * bloom),
    };
    glyphScale = 1 + 0.1 * bloom;
    startleAura = 0.26 * bloom;
  }

  // Clipboard weight comedy: paw/ground-anchored squish + gentle parcel wobble
  const squish = clamp(input.clipboard.squish, 0, 1);
  const wobble = input.reducedMotion ? 0 : clamp(input.clipboard.wobble, -1, 1);
  if (squish > 0.001 || Math.abs(wobble) > 0.001) {
    const sqX = 1 + 0.13 * squish;
    const sqY = 1 - 0.17 * squish;
    const applyLoad = (pose: CopilotFormPose): CopilotFormPose => ({
      ...pose,
      cx: COPILOT_CENTER_X + (pose.cx - COPILOT_CENTER_X) * sqX + wobble * 0.45,
      cy: BASE_GROUND_Y - (BASE_GROUND_Y - pose.cy) * sqY,
      scaleX: pose.scaleX * sqX,
      scaleY: pose.scaleY * sqY,
      rotateRad: pose.rotateRad + wobble * 0.05,
    });
    formA = applyLoad(formA);
    formB = applyLoad(formB);
  }

  // Tips toward the way it is travelling; containment below keeps it in view.
  const pitch = input.reducedMotion ? 0 : headingPitch(input.bodyHeadingRadians);
  if (Math.abs(pitch) > 1e-4) {
    const angle = -pitch * dirSign;
    const tipped = (pose: CopilotFormPose): CopilotFormPose => {
      const dx = pose.cx - COPILOT_CENTER_X;
      const dy = pose.cy - COPILOT_CENTER_Y;
      return {
        ...pose,
        cx: COPILOT_CENTER_X + dx * Math.cos(angle) - dy * Math.sin(angle),
        cy: COPILOT_CENTER_Y + dx * Math.sin(angle) + dy * Math.cos(angle),
        rotateRad: pose.rotateRad + angle,
      };
    };
    formA = tipped(formA);
    formB = tipped(formB);
  }

  // Softly contain combined forms within the 30x28 overlay viewport (reserving headroom for dorsal parcels)
  const hasHeavyParcel =
    input.clipboard.weightTier === "heavy" && input.clipboard.envelope > 0.01;
  const hasMediumParcel =
    input.clipboard.weightTier === "medium" && input.clipboard.envelope > 0.01;
  const topReserveY = hasHeavyParcel ? 4.8 : hasMediumParcel ? 2.6 : 0.8;
  ({ formA, formB } = containFormsInViewport(formA, formB, topReserveY));

  // Optical center for 한/A inside the negative-space window (gently damped around center)
  const rawCenterX = (formA.cx + formB.cx) / 2;
  const rawCenterY = (formA.cy + formB.cy) / 2;
  const glyphCenterX = lerp(COPILOT_CENTER_X, rawCenterX, 0.65);
  const glyphCenterY = lerp(COPILOT_CENTER_Y, rawCenterY, 0.75);

  // Compute live prop anchors for clipboard trophy props & parcel towers
  const upperForm = formA.cy <= formB.cy ? formA : formB;
  const leadForm = input.facesRight
    ? formB.cx >= formA.cx
      ? formB
      : formA
    : formA.cx <= formB.cx
      ? formA
      : formB;
  const bA = copilotFormBounds(formA);
  const bB = copilotFormBounds(formB);
  const topY = Math.min(bA.minY, bB.minY);
  const saddle: Point = {
    x: clamp(glyphCenterX, 7.0, 23.0),
    y: Math.max(hasHeavyParcel ? 6.8 : hasMediumParcel ? 4.8 : 2.8, topY + 2.2),
  };
  const faceBridge: Point = {
    x: clamp(upperForm.cx + dirSign * 0.6, 5.5, 24.5),
    y: clamp(upperForm.cy - COPILOT_FORM_HALF_H * upperForm.scaleY * 0.28, 3.0, 22.0),
  };
  const mouth: Point = {
    x: clamp(
      leadForm.cx + dirSign * (COPILOT_FORM_HALF_W * leadForm.scaleX * 0.82),
      4.5,
      25.5,
    ),
    y: clamp(leadForm.cy + 0.8, 4.0, 24.0),
  };

  const auraAlpha = Math.min(
    0.28,
    idleStep.auraBoost * idleWeight + movAura * (1 - idleWeight) + startleAura,
  );

  return {
    gesture: idleWeight >= 0.5 ? idleStep.gesture : "rest",
    formA,
    formB,
    formAPath: copilotFormPathData(formA),
    formBPath: copilotFormPathData(formB),
    glyphCenterX,
    glyphCenterY,
    glyphScale,
    auraAlpha,
    auraScale: 1 + auraAlpha * 0.35,
    anchors: { mouth, faceBridge, saddle },
  };
}
