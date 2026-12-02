import { describe, expect, it } from "vitest";
import {
  catBodyColor,
  catFarBodyColor,
  catGlyphColor,
  catGlyphLayout,
  catPose,
  catRenderPoint,
} from "../../src/domain/cat-render";
import { CAT_TRANSITION_REVIEW_PROGRESS } from "../../src/domain/cat-transition";
import { initialCatIdleLookBackState } from "../../src/domain/cat-idle";
import { advanceCatIdleLookBack } from "../../src/domain/cat-idle";
import { initialCatStartleState } from "../../src/domain/cat-startle";
import { advanceCatStartle, triggerCatStartle } from "../../src/domain/cat-startle";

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
});
