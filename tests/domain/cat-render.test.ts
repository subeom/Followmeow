import { describe, expect, it } from "vitest";
import {
  catBodyColor,
  catBodyColorBlend,
  catFarBodyColor,
  catGlyphColor,
  catLabelPreference,
  catTransitionLabelPreference,
  catGlyphLayout,
  catPose,
  catRenderPoint,
} from "../../src/domain/cat-render";
import { CAT_TRANSITION_REVIEW_PROGRESS } from "../../src/domain/cat-transition";
import { initialCatIdleLookBackState } from "../../src/domain/cat-idle";
import { advanceCatIdleLookBack } from "../../src/domain/cat-idle";
import { initialCatStartleState } from "../../src/domain/cat-startle";
import { advanceCatStartle, triggerCatStartle } from "../../src/domain/cat-startle";
import type { CatIdleTailFrame } from "../../src/domain/cat-idle";

describe("Cat source render geometry", () => {
  it("uses exact Deskflow source body colors and finite 200 ms blending", () => {
    expect(catBodyColor("한", 0, "A")).toBe("#A8BAC7");
    expect(catBodyColor("한", 1, "A")).toBe("#F2F3F5");
    expect(catBodyColor("A", 1, "한")).toBe("#A8BAC7");
    expect(catBodyColor("hidden", 0.5, "한")).toBe("#F2F3F5");
    expect(catBodyColor("A", 0.5, "한")).toMatch(/^#[0-9A-F]{6}$/);
    expect(catGlyphColor("A")).toBe("#30425A");
    expect(catGlyphColor("한")).toBe("#884E62");
    expect(catFarBodyColor("#A8BAC7")).toBe("#96A7B4");
    expect(catBodyColorBlend("#A8BAC7", "#F2F3F5", 0.5)).toBe(
      "#CDD7DE",
    );
  });

  it("uses exact Deskflow label preferences", () => {
    expect(catLabelPreference("A", "idle")).toEqual({
      pointSize: 8,
      minimumPointSize: 7.2,
    });
    expect(catLabelPreference("A", "run")).toEqual({
      pointSize: 7.6,
      minimumPointSize: 7,
    });
    expect(catLabelPreference("한", "idle")).toEqual({
      pointSize: 6.8,
      minimumPointSize: 6.3,
    });
    expect(catLabelPreference("한", "walk")).toEqual({
      pointSize: 6.4,
      minimumPointSize: 6,
    });
    expect(catLabelPreference("한", "run")).toEqual({
      pointSize: 6.1,
      minimumPointSize: 5.8,
    });

    const transition = {
      active: true,
      idleWeight: 0.5,
      movingState: "walk" as const,
      targetIdle: true,
    };
    expect(catTransitionLabelPreference("한", transition)).toEqual({
      pointSize: 6.6,
      minimumPointSize: 6.15,
    });
  });

  it("keeps the language target within every pose for all sizes", () => {
    for (const motion of ["idle", "walk", "run"] as const) {
      const pose = catPose(motion, 0, false);
      expect(
        pose.innerLanguageBounds.x,
      ).toBeGreaterThanOrEqual(pose.silhouetteBounds.x);
      expect(
        pose.innerLanguageBounds.y,
      ).toBeGreaterThanOrEqual(pose.silhouetteBounds.y);
      for (const size of [50, 75, 100, 125, 150]) {
        const glyph = catGlyphLayout(pose, size);
        expect(glyph.x).toBeGreaterThanOrEqual(
          pose.silhouetteBounds.x * (size / 100),
        );
        expect(glyph.y).toBeGreaterThanOrEqual(
          pose.silhouetteBounds.y * (size / 100),
        );
        expect(glyph.x + glyph.width).toBeLessThanOrEqual(
          (pose.silhouetteBounds.x + pose.silhouetteBounds.width) *
            (size / 100),
        );
        expect(glyph.y + glyph.height).toBeLessThanOrEqual(
          (pose.silhouetteBounds.y + pose.silhouetteBounds.height) *
            (size / 100),
        );
      }
    }
  });

  it("keeps render points finite through every transition sample and startle extreme", () => {
    const lookBack = advanceCatIdleLookBack(
      advanceCatIdleLookBack(
        initialCatIdleLookBackState(),
        "idle",
        0,
        false,
      ).state,
      "idle",
      5300,
      false,
    ).frame;
    const triggered = triggerCatStartle(
      initialCatStartleState(),
      "A",
      "한",
      0,
      false,
    );
    for (const progress of CAT_TRANSITION_REVIEW_PROGRESS) {
      const startle = advanceCatStartle(
        triggered,
        progress === 0 ? 70 : 160,
        false,
      ).frame;
      const point = catRenderPoint(
        { x: 15, y: 14 },
        catPose("idle", progress, false),
        {
          part: "near",
          facingRight: progress % 2 === 0,
          facingScaleX: 0.8,
          headingRadians: 0.1,
          lookBack,
          tail: null,
          startle,
        },
      );
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }
  });

  it("composes scheduled tail motion with the rear lookback tail sway", () => {
    const pose = catPose("idle", 0, false);
    const lookBack = {
      phase: "rearHold" as const,
      progress: 0,
      amount: 0,
      headTilt: 0,
      tailSway: 0,
      directionRight: true,
      active: false,
      tailActive: true,
    };
    const tail: CatIdleTailFrame = {
      motion: "questionLift",
      progress: 0.5,
      active: true,
    };
    const options = {
      part: "near" as const,
      facingRight: true,
      facingScaleX: 1,
      headingRadians: 0,
      lookBack,
      startle: {
        active: false,
        progress: 0,
        recoilOffsetX: 0,
        horizontalScale: 1,
        dorsalLift: 0,
        haloScale: 1,
        haloAlpha: 0,
      },
    };
    const withoutScheduledTail = catRenderPoint(
      { x: 5, y: 6 },
      pose,
      { ...options, tail: null },
    );
    const withScheduledTail = catRenderPoint(
      { x: 5, y: 6 },
      pose,
      { ...options, tail },
    );

    expect(withScheduledTail).not.toEqual(withoutScheduledTail);
  });
});
