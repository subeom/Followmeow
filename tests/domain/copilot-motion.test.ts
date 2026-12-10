// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { describe, expect, it } from "vitest";
import { REST_CLIPBOARD_COMEDY_FRAME } from "../../src/domain/clipboard-comedy";
import {
  COPILOT_CENTER_X,
  COPILOT_CENTER_Y,
  COPILOT_GESTURE_START_MS,
  COPILOT_IDLE_ACT_MS,
  COPILOT_REST_DX,
  COPILOT_REST_DY,
  buildCopilotGeometryFrame,
  copilotFormPathData,
  copilotIdleGestureAt,
} from "../../src/domain/copilot-motion";

const REST_INPUT = {
  motion: "idle" as const,
  phaseMs: 0,
  observedAtMs: 0,
  facesRight: true,
  facingScaleX: 1,
  bodyHeadingRadians: 0,
  idleWeight: 1,
  startleProgress: 0,
  startleActive: false,
  reducedMotion: false,
  clipboard: REST_CLIPBOARD_COMEDY_FRAME,
};

describe("2026 Copilot companion motion engine", () => {
  it("keeps exact 180-degree symmetric rest silhouette with centered 한/A window under reducedMotion", () => {
    const frame = buildCopilotGeometryFrame({
      ...REST_INPUT,
      observedAtMs: COPILOT_GESTURE_START_MS + 1_300,
      reducedMotion: true,
    });
    expect(frame.gesture).toBe("rest");
    expect(frame.formA.cx).toBeCloseTo(COPILOT_CENTER_X - COPILOT_REST_DX, 4);
    expect(frame.formB.cx).toBeCloseTo(COPILOT_CENTER_X + COPILOT_REST_DX, 4);
    expect(frame.formA.cy).toBeCloseTo(COPILOT_CENTER_Y - COPILOT_REST_DY, 4);
    expect(frame.formB.cy).toBeCloseTo(COPILOT_CENTER_Y + COPILOT_REST_DY, 4);
    expect(frame.glyphCenterX).toBeCloseTo(COPILOT_CENTER_X, 4);
    expect(frame.glyphCenterY).toBeCloseTo(COPILOT_CENTER_Y, 4);
    expect(frame.formAPath).toMatch(/^M .+ Z$/);
    expect(frame.formBPath).toMatch(/^M .+ Z$/);
    expect(frame.auraAlpha).toBe(0);
  });

  it("cycles cleanly through official Thinking, Planning, and Retrieval idle gestures", () => {
    const midGesture = COPILOT_GESTURE_START_MS + 1_300;
    const thinking = copilotIdleGestureAt(midGesture, false);
    const planning = copilotIdleGestureAt(COPILOT_IDLE_ACT_MS + midGesture, false);
    const retrieval = copilotIdleGestureAt(
      COPILOT_IDLE_ACT_MS * 2 + midGesture,
      false,
    );

    expect(thinking.gesture).toBe("thinking");
    // In Thinking, Form B shrinks and nests inside enlarged Form A near center
    expect(thinking.formA.scaleX).toBeGreaterThan(1.08);
    expect(thinking.formB.scaleX).toBeLessThan(0.7);
    expect(Math.hypot(thinking.formB.cx - COPILOT_CENTER_X, thinking.formB.cy - COPILOT_CENTER_Y)).toBeLessThan(1.0);

    expect(planning.gesture).toBe("planning");
    // In Planning, forms orbit cleanly around center preserving separation
    const planAngle = Math.atan2(
      planning.formB.cy - COPILOT_CENTER_Y,
      planning.formB.cx - COPILOT_CENTER_X,
    );
    const restAngle = Math.atan2(COPILOT_REST_DY, COPILOT_REST_DX);
    expect(Math.abs(planAngle - restAngle)).toBeGreaterThan(0.8);

    expect(retrieval.gesture).toBe("retrieval");
    // In Retrieval, both forms compact and pull apart into separated tiles
    expect(retrieval.formA.scaleX).toBeLessThan(0.78);
    expect(retrieval.formB.scaleX).toBeLessThan(0.78);
    expect(Math.abs(retrieval.formB.cx - retrieval.formA.cx)).toBeGreaterThan(
      COPILOT_REST_DX * 2 + 3.5,
    );
  });

  it("animates playful Walk leapfrog hops, Run split-stream sprints, direction turns, 한/A spark bloom, and heavy clipboard squish", () => {
    const walkA = buildCopilotGeometryFrame({
      ...REST_INPUT,
      motion: "walk",
      idleWeight: 0,
      phaseMs: 165, // peak wave
    });
    const walkB = buildCopilotGeometryFrame({
      ...REST_INPUT,
      motion: "walk",
      idleWeight: 0,
      phaseMs: 495, // opposite wave
    });
    // Alternating leapfrog hops lift A then B
    expect(walkA.formA.cy).toBeLessThan(walkB.formA.cy - 0.8);
    expect(walkB.formB.cy).toBeLessThan(walkA.formB.cy - 0.8);

    const run = buildCopilotGeometryFrame({
      ...REST_INPUT,
      motion: "run",
      idleWeight: 0,
      phaseMs: 95,
    });
    // Run stretches horizontally and spreads the tandem pair wider than rest while staying inside the viewport
    expect(Math.abs(run.formB.cx - run.formA.cx)).toBeGreaterThan(
      COPILOT_REST_DX * 2 + 1.8,
    );
    expect(run.auraAlpha).toBeGreaterThan(0.1);

    const startle = buildCopilotGeometryFrame({
      ...REST_INPUT,
      startleActive: true,
      startleProgress: 0.5,
    });
    // Language switch triggers Copilot spark bloom burst + halo
    expect(Math.abs(startle.formB.cx - startle.formA.cx)).toBeGreaterThan(
      COPILOT_REST_DX * 2 + 2.0,
    );
    expect(startle.auraAlpha).toBeGreaterThan(0.2);

    const heavy = buildCopilotGeometryFrame({
      ...REST_INPUT,
      reducedMotion: true,
      clipboard: {
        prop: "scroll",
        weightTier: "heavy",
        envelope: 1,
        squish: 1,
        bounce: 0,
        wobble: 0,
      },
    });
    const plain = buildCopilotGeometryFrame({
      ...REST_INPUT,
      reducedMotion: true,
    });
    // Heavy overload squishes forms wider and flatter toward ground
    expect(heavy.formA.scaleX).toBeGreaterThan(plain.formA.scaleX + 0.1);
    expect(heavy.formA.scaleY).toBeLessThan(plain.formA.scaleY - 0.12);
    expect(heavy.anchors.saddle.y).toBeGreaterThan(plain.anchors.saddle.y + 1.0);

    // Path generator stays strictly finite for edge scales
    expect(
      copilotFormPathData({
        cx: 15,
        cy: 14,
        scaleX: 0.5,
        scaleY: 1.2,
        rotateRad: 0.3,
        skewK: -0.2,
      }),
    ).not.toContain("NaN");
  });

  it("keeps Copilot form geometry and heavy clipboard parcels strictly inside the 30x28 overlay viewport", () => {
    const motions = ["idle", "walk", "run"] as const;
    const weights = ["none", "medium", "heavy"] as const;
    const times = [
      0,
      COPILOT_GESTURE_START_MS + 1_300,
      COPILOT_IDLE_ACT_MS + COPILOT_GESTURE_START_MS + 1_300,
      COPILOT_IDLE_ACT_MS * 2 + COPILOT_GESTURE_START_MS + 1_200,
    ];
    for (const motion of motions) {
      for (const facesRight of [true, false]) {
        for (const startleActive of [false, true]) {
          for (const weight of weights) {
            for (const observedAtMs of times) {
              const frame = buildCopilotGeometryFrame({
                ...REST_INPUT,
                motion,
                idleWeight: motion === "idle" ? 1 : 0,
                phaseMs: motion === "run" ? 95 : 165,
                observedAtMs,
                facesRight,
                bodyHeadingRadians: facesRight ? 0.4 : Math.PI - 0.4,
                startleActive,
                startleProgress: startleActive ? 0.5 : 0,
                clipboard:
                  weight === "none"
                    ? REST_CLIPBOARD_COMEDY_FRAME
                    : {
                        prop: "scroll",
                        weightTier: weight,
                        envelope: 1,
                        squish: weight === "heavy" ? 1 : 0.45,
                        bounce: 0,
                        wobble: 0.6,
                      },
              });
              const coords = (
                `${frame.formAPath} ${frame.formBPath}`.match(
                  /-?\d+(?:\.\d+)?/g,
                ) ?? []
              ).map(Number);
              for (let i = 0; i < coords.length; i += 2) {
                expect(coords[i]).toBeGreaterThanOrEqual(0.2);
                expect(coords[i]).toBeLessThanOrEqual(29.8);
                expect(coords[i + 1]).toBeGreaterThanOrEqual(0.2);
                expect(coords[i + 1]).toBeLessThanOrEqual(27.8);
              }
            }
          }
        }
      }
    }
  });
});
