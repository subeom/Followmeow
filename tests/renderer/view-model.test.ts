import { describe, expect, it } from "vitest";
import { toViewModel } from "../../src/renderer/view-model";
import type { RenderFrame } from "../../src/domain/types";
import { REST_CAT_FRAME } from "../helpers/cat-frame";
import { catPose, catRenderPoint, catBodyPoint } from "../../src/domain/cat-render";
import { catPointToSvg } from "../../src/renderer/view-model";

describe("renderer view model", () => {
  it.each(["idle", "walk", "run", "turn"] as const)(
    "maps %s to inline Cat SVG paths",
    (motion) => {
    const model = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 1,
      bounds: { x: 2, y: 3, width: 144, height: 96 },
      catSizePercent: 100,
      opacityPercent: 100,
      tiltDegrees: 4.5,
      motion,
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    });
    expect(model.movingNearPath || model.idleNearPath).toMatch(/^M /);
    expect(model.movingFarPath || model.idleFarPath).toMatch(/^M /);
    expect(model.bodyTransform).toContain("rotate(4.5");
    expect(model.bodyColor).toBe("#F2F3F5");
    expect(model.farBodyColor).toBe("#D3D6DA");
    expect(model.haloColor).toBe("#884E62");
    expect(model.glyph).toBe("A");
    expect(model.width).toBe(144);
    expect(model.height).toBe(96);
    expect(model.opacity).toBe(1);
    expect(model.tiltDegrees).toBe(4.5);
  });

  it("mirrors source paths and clears hidden frames without mirroring glyph", () => {
    const base: RenderFrame = {
      kind: "show",
      sequence: 2,
      observedAtMs: 2,
      bounds: { x: 2, y: 3, width: 144, height: 96 },
      catSizePercent: 100,
      opacityPercent: 75,
      tiltDegrees: 0,
      motion: "walk",
      facesRight: false,
      glyph: "hidden",
      phaseMs: 400,
      cat: REST_CAT_FRAME,
    };
    const left = toViewModel(base);
    expect(left).toMatchObject({
      glyph: "",
      width: 144,
      height: 96,
      opacity: 0.75,
      tiltDegrees: 0,
    });
    const right = toViewModel({
      ...base,
      facesRight: true,
    });
    expect(left.movingNearPath).not.toBe(right.movingNearPath);
    expect(left.glyphLeftPercent).toBeGreaterThan(0);
    expect(right.glyphLeftPercent).toBeGreaterThan(0);
    expect(
      toViewModel({
        kind: "hide",
        sequence: 3,
        observedAtMs: 3,
        reason: "stale-cursor",
      }),
    ).toEqual({
      visible: false,
      movingFarPath: "",
      movingNearPath: "",
      idleFarPath: "",
      idleNearPath: "",
      movingOpacity: 0,
      idleOpacity: 0,
      bridgePath: "",
      transitionEdgePath: "",
      haloPath: "",
      bodyColor: "#F2F3F5",
      farBodyColor: "#D3D6DA",
      haloColor: "#884E62",
      bodyTransform: "rotate(0 15 10)",
      haloTransform: "translate(15 10) scale(1) translate(-15 -10)",
      haloAlpha: 0,
      glyph: "",
      glyphLeftPercent: 50,
      glyphTopPercent: 50,
      glyphScale: 1,
      glyphs: {
        previous: "",
        current: "",
        previousOpacity: 0,
        currentOpacity: 0,
        previousColor: "#30425A",
        currentColor: "#884E62",
        previousFontSize: 0,
        currentFontSize: 0,
        previousMinimumFontSize: 0,
        currentMinimumFontSize: 0,
        centerX: 15,
        centerY: 14,
        width: 8,
        height: 7,
        clipPath: "",
      },
      width: 144,
      height: 96,
      opacity: 1,
      tiltDegrees: 0,
    });
  });

  it.each([
    [0, 1, 0],
    [0.5, 0.5, 0.5],
    [1, 0, 1],
  ] as const)(
    "crossfades four transition endpoint layers at idle weight %s",
    (idleWeight, movingOpacity, idleOpacity) => {
      const model = toViewModel({
        kind: "show",
        sequence: 1,
        observedAtMs: 100,
        bounds: { x: 0, y: 0, width: 144, height: 96 },
        catSizePercent: 100,
        opacityPercent: 100,
        tiltDegrees: 0,
        motion: "walk",
        facesRight: true,
        glyph: "A",
        phaseMs: 100,
        cat: {
          ...REST_CAT_FRAME,
          transition: {
            ...REST_CAT_FRAME.transition,
            active: true,
            progress: idleWeight,
            idleWeight,
            targetIdle: true,
            movingState: "walk",
          },
        },
      });

      expect(model.movingOpacity).toBe(movingOpacity);
      expect(model.idleOpacity).toBe(idleOpacity);
      expect(model.movingNearPath).toMatch(/^M /);
      expect(model.movingFarPath).toMatch(/^M /);
      expect(model.idleNearPath).toMatch(/^M /);
      expect(model.idleFarPath).toMatch(/^M /);
      if (idleWeight === 0 || idleWeight === 1) {
        expect(model.bridgePath).toBe("");
      } else {
        expect(model.bridgePath).toMatch(/^M /);
      }
    },
  );

  it("renders turn with a moving path and applies Cat body heading", () => {
    const base: RenderFrame = {
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 144, height: 96 },
      catSizePercent: 100,
      opacityPercent: 100,
      tiltDegrees: 3,
      motion: "turn",
      facesRight: true,
      glyph: "A",
      phaseMs: 100,
      cat: {
        ...REST_CAT_FRAME,
        bodyHeadingRadians: 0.4,
      },
    };
    const turn = toViewModel(base);
    const idle = toViewModel({ ...base, motion: "idle" });
    const noHeading = toViewModel({
      ...base,
      cat: { ...base.cat, bodyHeadingRadians: 0 },
    });

    expect(turn.movingNearPath).toMatch(/^M /);
    expect(turn.movingNearPath).not.toBe(idle.idleNearPath);
    expect(turn.movingNearPath).not.toBe(noHeading.movingNearPath);
  });

  it("applies Deskflow facingScaleX only to the body path", () => {
    const base: RenderFrame = {
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 144, height: 96 },
      catSizePercent: 100,
      opacityPercent: 100,
      tiltDegrees: 0,
      motion: "walk",
      facesRight: true,
      glyph: "A",
      phaseMs: 100,
      cat: REST_CAT_FRAME,
    };
    const full = toViewModel(base);
    const compressed = toViewModel({
      ...base,
      cat: { ...base.cat, facingScaleX: 0.8 },
    });

    expect(compressed.movingNearPath).not.toBe(full.movingNearPath);
    expect(compressed.glyphTopPercent).toBe(full.glyphTopPercent);
  });

  it("models clipped previous/current SVG glyphs without a timer", () => {
    const model = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 100,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      tiltDegrees: 0,
      motion: "walk",
      facesRight: true,
      glyph: "한",
      phaseMs: 100,
      cat: {
        ...REST_CAT_FRAME,
        previousGlyph: "A",
        sourceTransitionProgress: 0.25,
        transition: {
          ...REST_CAT_FRAME.transition,
          active: false,
          targetIdle: false,
          movingState: "walk",
        },
      },
    });

    expect(model.glyphs).toMatchObject({
      previous: "A",
      current: "한",
      previousOpacity: 0.75,
      currentOpacity: 0.25,
      previousFontSize: 8,
      currentFontSize: 6.4,
      width: 8,
      height: 7,
    });
    expect(model.glyphs.clipPath).toMatch(/^M /);
    expect(model.glyphs.centerX).toBeGreaterThan(0);
    expect(model.glyphs.centerY).toBeGreaterThan(0);
  });

  it("preserves the exact outgoing idle lookback and tail at transition start", () => {
    const lookBack = {
      phase: "glanceHold" as const,
      progress: 0.4,
      amount: 1,
      headTilt: 0,
      tailSway: 0.7,
      directionRight: true,
      active: true,
      tailActive: true,
    };
    const tail = {
      motion: "questionLift" as const,
      progress: 0.5,
      active: true,
    };
    const base: RenderFrame = {
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 144, height: 96 },
      catSizePercent: 100,
      opacityPercent: 100,
      tiltDegrees: 0,
      motion: "idle",
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: {
        ...REST_CAT_FRAME,
        lookBack,
        tail,
      },
    };
    const settled = toViewModel(base);
    const transition = toViewModel({
      ...base,
      motion: "walk",
      cat: {
        ...base.cat,
        transition: {
          ...base.cat.transition,
          active: true,
          progress: 0,
          idleWeight: 1,
          targetIdle: false,
          idleLookBack: lookBack,
          idleTail: tail,
        },
      },
    });

    expect(transition.idleNearPath).toBe(settled.idleNearPath);
    expect(transition.idleFarPath).toBe(settled.idleFarPath);
    expect(transition.idleOpacity).toBe(1);
  });

  it("maps Deskflow Y-up idle artwork to an upright SVG head and torso glyph", () => {
    const pose = catPose("idle", 0, false);
    const options = {
      part: "near" as const,
      facingRight: true,
      facingScaleX: 1,
      headingRadians: 0,
      lookBack: REST_CAT_FRAME.lookBack,
      tail: REST_CAT_FRAME.tail,
      startle: REST_CAT_FRAME.startle,
    };
    const sourceHead = catRenderPoint({ x: 15, y: 18 }, pose, options);
    const sourceTail = catRenderPoint({ x: 5, y: 6 }, pose, options);
    const head = catPointToSvg(sourceHead);
    const tail = catPointToSvg(sourceTail);
    const languageCenter = catPointToSvg(
      catBodyPoint(
        {
          x:
            pose.innerLanguageBounds.x +
            pose.innerLanguageBounds.width / 2,
          y:
            pose.innerLanguageBounds.y +
            pose.innerLanguageBounds.height / 2,
        },
        true,
        1,
        0,
      ),
    );

    expect(head.y).toBeLessThan(tail.y);
    expect(languageCenter.y).toBeGreaterThan(head.y);
    expect(languageCenter.y).toBeLessThan(tail.y);
  });

  it("uses the mapped source pivot for outer tilt and halo scaling", () => {
    const model = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 144, height: 96 },
      catSizePercent: 100,
      opacityPercent: 100,
      tiltDegrees: 4,
      motion: "idle",
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    });

    expect(model.bodyTransform).toContain("rotate(4 15 10)");
    expect(model.haloTransform).toContain("translate(15 10)");
  });
});
