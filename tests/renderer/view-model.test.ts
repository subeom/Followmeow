import { describe, expect, it } from "vitest";
import { toViewModel } from "../../src/renderer/view-model";
import type { RenderFrame } from "../../src/domain/types";
import { REST_CAT_FRAME } from "../helpers/cat-frame";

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
    expect(model.nearPath).toMatch(/^M /);
    expect(model.farPath).toMatch(/^M /);
    expect(model.bodyTransform).toContain("rotate(4.5");
    expect(model.bodyColor).toBe("#F2F3F5");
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
    expect(left.nearPath).not.toBe(right.nearPath);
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
      farPath: "",
      nearPath: "",
      bridgePath: "",
      haloPath: "",
      bodyColor: "#F2F3F5",
      bodyTransform: "rotate(0 15 14)",
      haloTransform: "translate(15 14) scale(1) translate(-15 -14)",
      haloAlpha: 0,
      glyph: "",
      glyphLeftPercent: 50,
      glyphTopPercent: 50,
      glyphScale: 1,
      width: 144,
      height: 96,
      opacity: 1,
      tiltDegrees: 0,
    });
  });
});
