import { describe, expect, it } from "vitest";
import {
  isAppSettings,
  isCursorSample,
  isRenderFrame,
} from "../../src/domain/contracts";
import { defaultSettings } from "../../src/domain/settings";
import { ALTERNATE_COMPANIONS } from "../../src/domain/companion-art";
import type {
  CatRenderFrame,
  CursorSample,
  RenderFrame,
} from "../../src/domain/types";

const sample: CursorSample = {
  cursor: { x: -120.5, y: 40 },
  displays: [{ id: 7, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } }],
  displayGeneration: 3,
  observedAtMs: 10_000,
  sequence: 5,
};

const cat: CatRenderFrame = {
  bodyColor: "#F2F3F5",
  farBodyColor: "#D3D6DA",
  haloColor: "#884E62",
  previousGlyph: "한",
  startleGlyph: "hidden",
  sourceTransitionProgress: 1,
  bodyHeadingRadians: 0,
  facingScaleX: 1,
  reducedMotion: false,
  lookBack: {
    phase: "rearHold",
    progress: 0,
    amount: 0,
    headTilt: 0,
    tailSway: 0,
    directionRight: true,
    active: false,
    tailActive: false,
  },
  tail: null,
  transition: {
    active: false,
    progress: 1,
    idleWeight: 1,
    movingState: "walk",
    movingPhase: 0,
    targetIdle: true,
    micro: {
      canonicalProgress: 1,
      localProgress: 0,
      pawHaunch: 0,
      upperTurn: 0,
      headAlign: 0,
      quarter: 0,
      subphase: 0,
      active: false,
    },
    idleLookBack: {
      phase: "rearHold",
      progress: 0,
      amount: 0,
      headTilt: 0,
      tailSway: 0,
      directionRight: true,
      active: false,
      tailActive: false,
    },
    idleTail: null,
  },
  startle: {
    active: false,
    progress: 0,
    recoilOffsetX: 0,
    horizontalScale: 1,
    dorsalLift: 0,
    haloScale: 1,
    haloAlpha: 0,
  },
  clipboard: {
    prop: "none",
    weightTier: "none",
    envelope: 0,
    squish: 0,
    bounce: 0,
    wobble: 0,
  },
};

describe("runtime contracts", () => {
  it("accepts a finite negative-origin cursor sample", () => {
    expect(isCursorSample(sample)).toBe(true);
  });

  it("rejects non-finite coordinates and invalid display bounds", () => {
    expect(isCursorSample({ ...sample, cursor: { x: Number.NaN, y: 40 } })).toBe(false);
    expect(
      isCursorSample({
        ...sample,
        displays: [{ id: 7, bounds: { x: 0, y: 0, width: 0, height: 1080 } }],
      }),
    ).toBe(false);
  });

  it("accepts show and hide frames but rejects invalid shape data", () => {
    const show: RenderFrame = {
      kind: "show",
      sequence: 9,
      observedAtMs: 10_016,
      bounds: { x: 10, y: 20, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "walk",
      facesRight: true,
      glyph: "한",
      phaseMs: 32,
      cat,
    };
    const hide: RenderFrame = {
      kind: "hide",
      sequence: 10,
      observedAtMs: 10_032,
      reason: "stale-cursor",
    };

    expect(isRenderFrame(show)).toBe(true);
    expect(isRenderFrame({ ...show, companionStyle: "copilot" })).toBe(true);
    expect(isRenderFrame({ ...show, companionStyle: "cat" })).toBe(true);
    expect(isRenderFrame({ ...show, companionStyle: "dog" })).toBe(false);
    expect(isRenderFrame(hide)).toBe(true);
    expect(isRenderFrame({ ...show, bounds: { ...show.bounds, width: -1 } })).toBe(false);
    expect(isRenderFrame({ ...show, opacityPercent: 40 })).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        catSizePercent: 50,
        bounds: { ...show.bounds, width: 33, height: 31 },
      }),
    ).toBe(true);
    expect(isRenderFrame({ ...show, tiltDegrees: 0 })).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        catSizePercent: 150,
        bounds: { ...show.bounds, width: 66, height: 62 },
      }),
    ).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        cat: { ...cat, bodyHeadingRadians: Math.PI + 0.1 },
      }),
    ).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        catSizePercent: 150,
        bounds: { ...show.bounds, width: 99, height: 93 },
      }),
    ).toBe(true);
    expect(isRenderFrame({ ...show, sequence: -1 })).toBe(false);
  });

  it.each(ALTERNATE_COMPANIONS)(
    "validates the %s companion style in settings and render frames",
    (companionStyle) => {
      const show: RenderFrame = {
        kind: "show",
        sequence: 1,
        observedAtMs: 1,
        bounds: { x: 10, y: 20, width: 66, height: 62 },
        companionStyle,
        catSizePercent: 100,
        opacityPercent: 100,
        motion: "walk",
        facesRight: true,
        glyph: "A",
        phaseMs: 0,
        cat,
      };

      expect(isRenderFrame(show)).toBe(true);
      expect(
        isAppSettings({
          ...defaultSettings("darwin"),
          companionStyle,
        }),
      ).toBe(true);
    },
  );

  it("accepts an animation style only as part of a rigged companion frame", () => {
    const show = {
      kind: "show",
      sequence: 1,
      observedAtMs: 1,
      bounds: { x: 10, y: 20, width: 66, height: 62 },
      companionStyle: "fox",
      artStyle: "clay",
      catColor: "auto",
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "walk",
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat,
    } as const satisfies RenderFrame;

    expect(isRenderFrame(show)).toBe(true);
    expect(isRenderFrame({ ...show, artStyle: "mosaic" })).toBe(false);
    expect(isRenderFrame({ ...show, catColor: "neon" })).toBe(false);
    const { catColor: _catColor, ...withoutCoat } = show;
    expect(isRenderFrame(withoutCoat)).toBe(false);
    const { companionStyle: _style, ...withoutCompanion } = show;
    expect(isRenderFrame(withoutCompanion)).toBe(false);
  });

  it("strictly validates Cat animation frames", () => {
    const show = {
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 10, y: 20, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "idle",
      facesRight: true,
      glyph: "한",
      phaseMs: 0,
      cat,
    } as const satisfies RenderFrame;

    expect(isRenderFrame(show)).toBe(true);
    expect(
      isRenderFrame({
        ...show,
        cat: { ...cat, extra: 1 },
      }),
    ).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        cat: {
          ...cat,
          sourceTransitionProgress: Number.NaN,
        },
      }),
    ).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        cat: {
          ...cat,
          transition: {
            ...cat.transition,
            micro: { ...cat.transition.micro, quarter: 3 },
          },
        },
      }),
    ).toBe(false);
    expect(
      isRenderFrame({
        ...show,
        cat: {
          ...cat,
          startle: { ...cat.startle, haloAlpha: 0.17 },
        },
      }),
    ).toBe(false);
  });

  it("validates AppSettings including companionStyle", () => {
    expect(isAppSettings(defaultSettings("darwin"))).toBe(true);
    expect(
      isAppSettings({
        ...defaultSettings("win32"),
        companionStyle: "copilot",
      }),
    ).toBe(true);
    expect(
      isAppSettings({
        ...defaultSettings("darwin"),
        companionStyle: "dog",
      }),
    ).toBe(false);
  });
});
