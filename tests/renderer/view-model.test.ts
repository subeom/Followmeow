import { describe, expect, it } from "vitest";
import { toViewModel } from "../../src/renderer/view-model";
import type { RenderFrame } from "../../src/domain/types";
import { REST_CAT_FRAME } from "../helpers/cat-frame";
import { catPose, catRenderPoint, catBodyPoint } from "../../src/domain/cat-render";
import { catPointToSvg } from "../../src/renderer/view-model";
import { ALTERNATE_COMPANIONS, LONG_WHITE } from "../../src/domain/companion-art";
import { CAT_BODY_COLORS } from "../../src/domain/cat-artwork";
import type { CatColorPreset } from "../../src/domain/types";
import { headingPitch, pitchTransform } from "../../src/domain/pitch";

describe("renderer view model", () => {
  it.each(["photo", "model"] as const)("shows the input language on the %s Cat's auto coat", (artStyle) => {
    const coat = (bodyColor: string, catColor: CatColorPreset = "auto") =>
      toViewModel({
        kind: "show",
        sequence: 1,
        observedAtMs: 1,
        bounds: { x: 0, y: 0, width: 66, height: 62 },
        catSizePercent: 100,
        opacityPercent: 100,
        motion: "walk",
        facesRight: true,
        glyph: "A",
        phaseMs: 0,
        artStyle,
        catColor,
        cat: { ...REST_CAT_FRAME, bodyColor },
      }).alternate;
    expect(coat(CAT_BODY_COLORS.korean)).toMatchObject({ coat: LONG_WHITE, solidCoat: true });
    expect(coat(CAT_BODY_COLORS.latin)).toMatchObject({ coat: CAT_BODY_COLORS.latin, solidCoat: true });
    // Halfway through a switch the coat is halfway too.
    expect(coat("#CDD7DE").coat).toBe("#D0D8DD");
    expect(coat("#F6C177", "ginger")).toMatchObject({ coat: "#F6C177", solidCoat: false });
  });

  it.each(["idle", "walk", "run"] as const)(
    "maps %s to inline Cat SVG paths",
    (motion) => {
    const model = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 1,
      bounds: { x: 2, y: 3, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion,
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    });
    expect(model.movingNearPath || model.idleNearPath).toMatch(/^M /);
    expect(model.movingFarPath || model.idleFarPath).toMatch(/^M /);
    expect(model.bodyColor).toBe("#F2F3F5");
    expect(model.farBodyColor).toBe("#D3D6DA");
    expect(model.haloColor).toBe("#884E62");
    expect(model.glyphs.current).toBe("A");
    expect(model.width).toBe(66);
    expect(model.height).toBe(62);
    expect(model.opacity).toBe(1);
  });

  it("mirrors source paths and clears hidden frames without mirroring glyph", () => {
    const base: RenderFrame = {
      kind: "show",
      sequence: 2,
      observedAtMs: 2,
      bounds: { x: 2, y: 3, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 75,
      motion: "walk",
      facesRight: false,
      glyph: "hidden",
      phaseMs: 400,
      cat: REST_CAT_FRAME,
    };
    const left = toViewModel(base);
    expect(left).toMatchObject({
      width: 66,
      height: 62,
      opacity: 0.75,
    });

    const right = toViewModel({
      ...base,
      facesRight: true,
    });
    expect(left.movingNearPath).not.toBe(right.movingNearPath);
    expect(left.glyphs.centerX).toBeGreaterThan(0);
    expect(right.glyphs.centerX).toBeGreaterThan(0);
    expect(
      toViewModel({
        kind: "hide",
        sequence: 3,
        observedAtMs: 3,
        reason: "stale-cursor",
      }),
    ).toEqual({
      visible: false,
      companionStyle: "cat",
      movingFarPath: "",
      movingNearPath: "",
      movingDetailPath: "",
      idleFarPath: "",
      idleNearPath: "",
      movingOpacity: 0,
      idleOpacity: 0,
      edgeColor: "#44505f",
      haloPath: "",
      bodyColor: "#F2F3F5",
      farBodyColor: "#D3D6DA",
      haloColor: "#884E62",
      haloTransform: "translate(15 14) scale(1) translate(-15 -14)",
      haloAlpha: 0,
      copilot: {
        active: false,
        formAPath: "",
        formBPath: "",
        auraAlpha: 0,
        auraScale: 1,
      },
      alternate: {
        active: false,
        species: null,
        artStyle: "anime",
        motion: "idle",
        facesRight: true,
        coat: null,
        solidCoat: false,
        clipboard: null,
        startled: false,
        reducedMotion: false,
        pitch: 0,
      },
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
        previousBaselineY: 14,
        currentBaselineY: 14,
        centerX: 15,
        centerY: 14,
        width: 8,
        height: 7,
        clipPath: "",
      },
      props: {
        parcelPath: "",
        parcelFill: "#D9A066",
        parcelDetailPath: "",
        parcelDetailFill: "#F4F1DE",
        primaryPath: "",
        primaryFill: "#5DA9E9",
        detailPath: "",
        detailFill: "#F8FAFC",
        sweatPath: "",
        opacity: 0,
      },
      width: 66,
      height: 62,
      opacity: 1,
    });
  });

  it.each([
    [0, "side"],
    [0.5, "side"],
    [0.6, "rear"],
    [1, "rear"],
  ] as const)(
    "shows one solid drawing during a pose transition at idle weight %s",
    (idleWeight, view) => {
      const model = toViewModel({
        kind: "show",
        sequence: 1,
        observedAtMs: 100,
        bounds: { x: 0, y: 0, width: 66, height: 62 },
        catSizePercent: 100,
        opacityPercent: 100,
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
      const side = view === "side";

      expect(model.movingOpacity).toBe(side ? 1 : 0);
      expect(model.idleOpacity).toBe(side ? 0 : 1);
      expect(side ? model.movingNearPath : model.idleNearPath).toMatch(/^M /);
      expect(side ? model.movingFarPath : model.idleFarPath).toMatch(/^M /);
      expect(side ? model.idleNearPath : model.movingNearPath).toBe("");
      expect(model.haloPath).toContain(
        side ? model.movingNearPath : model.idleNearPath,
      );
    },
  );

  it("sits the drawn walking Cat down before turning to the rear view", () => {
    const at = (idleWeight: number) =>
      toViewModel({
        kind: "show",
        sequence: 1,
        observedAtMs: 100,
        bounds: { x: 0, y: 0, width: 66, height: 62 },
        catSizePercent: 100,
        opacityPercent: 100,
        motion: "walk",
        facesRight: true,
        glyph: "A",
        phaseMs: 0,
        cat: {
          ...REST_CAT_FRAME,
          transition: {
            ...REST_CAT_FRAME.transition,
            active: true,
            progress: idleWeight,
            idleWeight,
            targetIdle: true,
          },
        },
      });
    const top = (path: string): number =>
      Math.min(
        ...[...path.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((match) =>
          Number(match[1]),
        ),
      );
    const idle = toViewModel({
      kind: "show",
      sequence: 2,
      observedAtMs: 100,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "idle",
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    });

    // Sinking into the sit lowers the head (SVG y grows downward).
    expect(top(at(0.5).movingNearPath)).toBeGreaterThan(
      top(at(0).movingNearPath) + 1,
    );
    expect(at(1).idleNearPath).toBe(idle.idleNearPath);
  });

  it("renders a moving path and applies Cat body heading", () => {
    const base: RenderFrame = {
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "walk",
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
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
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
    // The letter is not squashed; it only settles into the narrower trunk.
    expect(compressed.glyphs.currentFontSize).toBe(full.glyphs.currentFontSize);
    expect(Math.abs(compressed.glyphs.centerY - full.glyphs.centerY)).toBeLessThan(0.5);
  });

  it("models clipped previous/current SVG glyphs without a timer", () => {
    const model = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 100,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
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
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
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
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "idle",
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    });

    expect(model.haloTransform).toContain("translate(15 14)");
  });

  it(
    "keeps glyph ink strictly inside the opaque torso across all poses, leans, turns, startles, and transitions",
    { timeout: 20_000 },
    () => {
    const parsePolys = (d: string): Array<Float64Array> => {
      const length = d.length;
      let cursor = 0;
      const skip = () => {
        while (cursor < length && d.charCodeAt(cursor) <= 44 && d.charCodeAt(cursor) !== 43) {
          cursor += 1;
        }
      };
      const num = (): number => {
        skip();
        const start = cursor;
        if (cursor < length && (d.charCodeAt(cursor) === 45 || d.charCodeAt(cursor) === 43)) cursor += 1;
        while (cursor < length) {
          const c = d.charCodeAt(cursor);
          if ((c >= 48 && c <= 57) || c === 46) cursor += 1;
          else break;
        }
        return Number(d.slice(start, cursor));
      };
      let cx = 0;
      let cy = 0;
      let sx = 0;
      let sy = 0;
      const polys: Array<Float64Array> = [];
      let current: number[] = [];
      while (true) {
        skip();
        if (cursor >= length) break;
        const command = d[cursor++]!;
        if (command === "M") {
          if (current.length > 0) polys.push(Float64Array.from(current));
          cx = sx = num();
          cy = sy = num();
          current = [cx, cy];
        } else if (command === "L") {
          cx = num();
          cy = num();
          current.push(cx, cy);
        } else if (command === "H") {
          cx = num();
          current.push(cx, cy);
        } else if (command === "V") {
          cy = num();
          current.push(cx, cy);
        } else if (command === "Q") {
          const x1 = num();
          const y1 = num();
          const x = num();
          const y = num();
          for (let step = 1; step <= 8; step += 1) {
            const t = step / 8;
            const mt = 1 - t;
            current.push(
              mt * mt * cx + 2 * mt * t * x1 + t * t * x,
              mt * mt * cy + 2 * mt * t * y1 + t * t * y,
            );
          }
          cx = x;
          cy = y;
        } else if (command === "C") {
          const x1 = num();
          const y1 = num();
          const x2 = num();
          const y2 = num();
          const x = num();
          const y = num();
          for (let step = 1; step <= 8; step += 1) {
            const t = step / 8;
            const mt = 1 - t;
            current.push(
              mt * mt * mt * cx +
                3 * mt * mt * t * x1 +
                3 * mt * t * t * x2 +
                t * t * t * x,
              mt * mt * mt * cy +
                3 * mt * mt * t * y1 +
                3 * mt * t * t * y2 +
                t * t * t * y,
            );
          }
          cx = x;
          cy = y;
        } else if (command === "Z") {
          current.push(sx, sy);
          polys.push(Float64Array.from(current));
          current = [];
        }
      }
      if (current.length > 0) polys.push(Float64Array.from(current));
      return polys;
    };

    const pointInPoly = (
      px: number,
      py: number,
      poly: Float64Array,
    ): number => {
      let winding = 0;
      const n = poly.length;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const xi = poly[i]!;
        const yi = poly[i + 1]!;
        const xj = poly[j]!;
        const yj = poly[j + 1]!;
        if (
          yi > py !== yj > py &&
          px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi
        ) {
          winding += yi > yj ? 1 : -1;
        }
      }
      return winding;
    };

    // Nonzero winding, matching how the SVG fills each path.
    const pointInOpaqueUnion = (
      px: number,
      py: number,
      polyGroups: ReadonlyArray<ReadonlyArray<Float64Array>>,
    ): boolean =>
      polyGroups.some(
        (polys) =>
          polys.reduce((winding, poly) => winding + pointInPoly(px, py, poly), 0) !== 0,
      );

    const assertGlyphContained = (frame: RenderFrame, context: string) => {
      const model = toViewModel(frame);
      const glyph = model.glyphs.current;
      if (glyph === "") return;
      const fontSize = model.glyphs.currentFontSize;
      // Fitted to the trunk alone, it gives up some size where the trunk is
      // narrow, as halfway through sitting down, and with the body where a tipped
      // Cat shrinks to stay in view.
      const facing = frame.kind === "show" && !frame.facesRight ? -1 : 1;
      const pitch = frame.kind === "show" ? headingPitch(frame.cat.bodyHeadingRadians) : 0;
      const [a, b] = pitchTransform("classic", "cat", pitch, facing);
      expect(fontSize, `${context} label shrank`).toBeGreaterThan(4.4 * Math.min(1, Math.hypot(a, b)) - 0.01);
      const inkWidth = fontSize * (glyph === "한" ? 0.831 : 0.646);
      const inkHeight = fontSize * (glyph === "한" ? 0.867 : 0.705);
      const opaqueShapes = [
        model.movingOpacity >= 0.99 ? model.movingNearPath : "",
        model.idleOpacity >= 0.99 ? model.idleNearPath : "",
      ]
        .filter(Boolean)
        .map(parsePolys);
      const clipPolys = parsePolys(model.glyphs.clipPath);
      const margin = 0.32;
      for (const ox of [-inkWidth / 2 - margin, 0, inkWidth / 2 + margin]) {
        for (const oy of [-inkHeight / 2 - margin, 0, inkHeight / 2 + margin]) {
          const px = model.glyphs.centerX + ox;
          const py = model.glyphs.centerY + oy;
          expect(
            pointInOpaqueUnion(px, py, opaqueShapes),
            `${context} point (${px.toFixed(2)}, ${py.toFixed(2)}) escaped opaque torso`,
          ).toBe(true);
        }
      }
      for (const ox of [-inkWidth / 2, 0, inkWidth / 2]) {
        for (const oy of [-inkHeight / 2, 0, inkHeight / 2]) {
          const px = model.glyphs.centerX + ox;
          const py = model.glyphs.centerY + oy;
          expect(
            pointInOpaqueUnion(px, py, [clipPolys]),
            `${context} point (${px.toFixed(2)}, ${py.toFixed(2)}) escaped clipPath`,
          ).toBe(true);
        }
      }
    };

    for (const glyph of ["A", "한"] as const) {
      for (const motion of ["idle", "walk", "run"] as const) {
        // The walk and gallop read their gait phase from the transition frame.
        for (const movingPhase of [0, 0.17, 0.34, 0.5, 0.67, 0.83]) {
          for (const facesRight of [true, false]) {
            for (const facingScaleX of [1, 0.8]) {
              for (const bodyHeadingRadians of [-0.56, -0.35, 0, 0.35, 0.56]) {
                assertGlyphContained(
                  {
                    kind: "show",
                    sequence: 1,
                    observedAtMs: 0,
                    bounds: { x: 0, y: 0, width: 33, height: 31 },
                    catSizePercent: 50,
                    opacityPercent: 100,
                    motion,
                    facesRight,
                    glyph,
                    phaseMs: 0,
                    cat: {
                      ...REST_CAT_FRAME,
                      previousGlyph: glyph,
                      facingScaleX,
                      bodyHeadingRadians,
                      transition: {
                        ...REST_CAT_FRAME.transition,
                        movingState: motion === "run" ? "run" : "walk",
                        movingPhase,
                      },
                      startle: {
                        active: true,
                        progress: 0.25,
                        recoilOffsetX: -0.9,
                        horizontalScale: 0.92,
                        dorsalLift: 0.85,
                        haloScale: 1.1,
                        haloAlpha: 0.2,
                      },
                    },
                  },
                  `steady ${glyph} ${motion}@${movingPhase} right=${facesRight} sc=${facingScaleX} hd=${bodyHeadingRadians}`,
                );
              }
            }
          }
        }
      }

      for (const movingState of ["walk", "run"] as const) {
        for (const movingPhase of [0, 0.34, 0.67]) {
          for (const idleWeight of [0, 0.16, 0.32, 0.5, 0.68, 0.84, 1]) {
            for (const facingScaleX of [1, 0.8]) {
              assertGlyphContained(
                {
                  kind: "show",
                  sequence: 1,
                  observedAtMs: 0,
                  bounds: { x: 0, y: 0, width: 33, height: 31 },
                  catSizePercent: 50,
                  opacityPercent: 100,
                  motion: "idle",
                  facesRight: true,
                  glyph,
                  phaseMs: 0,
                  cat: {
                    ...REST_CAT_FRAME,
                    previousGlyph: glyph,
                    facingScaleX,
                    bodyHeadingRadians: 0.35,
                    transition: {
                      ...REST_CAT_FRAME.transition,
                      active: true,
                      progress: idleWeight,
                      idleWeight,
                      movingState,
                      movingPhase,
                      targetIdle: true,
                    },
                  },
                },
                `transition ${glyph} ${movingState}(${movingPhase}) w=${idleWeight} sc=${facingScaleX}`,
              );
            }
          }
        }
      }
    }
    },
  );

  it("keeps glyph center continuous at transition endpoints even during startle", () => {
    const startle = {
      active: true,
      progress: 0.3,
      recoilOffsetX: -0.85,
      horizontalScale: 0.93,
      dorsalLift: 0.75,
      haloScale: 1.12,
      haloAlpha: 0.18,
    };
    const steadyWalk = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "walk",
      facesRight: true,
      glyph: "한",
      phaseMs: 0,
      cat: {
        ...REST_CAT_FRAME,
        startle,
      },
    });
    const transitionZero = toViewModel({
      kind: "show",
      sequence: 2,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "walk",
      facesRight: true,
      glyph: "한",
      phaseMs: 0,
      cat: {
        ...REST_CAT_FRAME,
        startle,
        transition: {
          ...REST_CAT_FRAME.transition,
          active: true,
          progress: 0,
          idleWeight: 0,
          movingState: "walk",
          movingPhase: 0,
          targetIdle: true,
        },
      },
    });

    expect(steadyWalk.glyphs.centerX).toBeCloseTo(
      transitionZero.glyphs.centerX,
      3,
    );
    expect(steadyWalk.glyphs.centerY).toBeCloseTo(
      transitionZero.glyphs.centerY,
      3,
    );
  });

  it("renders all 5 clipboard trophy props, dorsal parcels, pancake squish, and contains A/한 under maximum heavy load", () => {
    for (const prop of ["secret", "fish", "link", "code", "scroll"] as const) {
      const model = toViewModel({
        kind: "show",
        sequence: 1,
        observedAtMs: 0,
        bounds: { x: 0, y: 0, width: 66, height: 62 },
        catSizePercent: 100,
        opacityPercent: 100,
        motion: "walk",
        facesRight: true,
        glyph: "한",
        phaseMs: 0,
        cat: {
          ...REST_CAT_FRAME,
          clipboard: {
            prop,
            weightTier: "heavy",
            envelope: 1,
            squish: 1,
            bounce: 0,
            wobble: 0.5,
          },
        },
      });

      expect(model.props.primaryPath).toMatch(/^M /);
      expect(model.props.parcelPath).toMatch(/^M /);
      expect(model.props.sweatPath).toMatch(/^M /);
      expect(model.glyphs.currentFontSize).toBeGreaterThan(3.5);

      for (const facesRight of [true, false]) {
        for (const motion of ["idle", "walk", "run"] as const) {
          const checkModel = toViewModel({
            kind: "show",
            sequence: 2,
            observedAtMs: 0,
            bounds: { x: 0, y: 0, width: 66, height: 62 },
            catSizePercent: 100,
            opacityPercent: 100,
            motion,
            facesRight,
            glyph: "A",
            phaseMs: 250,
            cat: {
              ...REST_CAT_FRAME,
              clipboard: {
                prop,
                weightTier: "heavy",
                envelope: 1,
                squish: 1,
                bounce: 0,
                wobble: 0.5,
              },
            },
          });
          const coords = (
            `${checkModel.props.primaryPath} ${checkModel.props.parcelPath}`
              .match(/-?\d+(?:\.\d+)?/g) ?? []
          ).map(Number);
          for (let idx = 0; idx < coords.length; idx += 2) {
            expect(coords[idx]).toBeGreaterThanOrEqual(0.2);
            expect(coords[idx]).toBeLessThanOrEqual(29.8);
            expect(coords[idx + 1]).toBeGreaterThanOrEqual(0.1);
            expect(coords[idx + 1]).toBeLessThanOrEqual(27.8);
          }
        }
      }
    }
  });

  it.each(ALTERNATE_COMPANIONS)(
    "hands the %s companion to the rigged stage",
    (companionStyle) => {
      const base = {
        kind: "show" as const,
        sequence: 1,
        observedAtMs: 1_000,
        bounds: { x: 2, y: 3, width: 66, height: 62 },
        companionStyle,
        catSizePercent: 100 as const,
        opacityPercent: 75 as const,
        motion: "walk" as const,
        facesRight: false,
        glyph: "한" as const,
        phaseMs: 123,
        cat: { ...REST_CAT_FRAME, reducedMotion: false },
      };
      const model = toViewModel(base);

      expect(model.companionStyle).toBe(companionStyle);
      expect(model.alternate).toMatchObject({
        active: true,
        species: companionStyle,
        artStyle: "anime",
        motion: "walk",
        facesRight: false,
        coat: null,
      });
      expect(model.copilot.active).toBe(false);
      expect(model.movingNearPath).toBe("");
      expect(model.glyphs.current).toBe("한");
      expect(model.opacity).toBe(0.75);
    },
  );

  it("switches the rigged art style, coat and reduced motion per frame", () => {
    const base = {
      kind: "show" as const,
      sequence: 1,
      observedAtMs: 1_000,
      bounds: { x: 2, y: 3, width: 66, height: 62 },
      companionStyle: "fox" as const,
      artStyle: "clay" as const,
      catColor: "auto" as const,
      catSizePercent: 100 as const,
      opacityPercent: 100 as const,
      motion: "idle" as const,
      facesRight: true,
      glyph: "A" as const,
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    };

    expect(toViewModel(base).alternate.artStyle).toBe("clay");
    expect(toViewModel({ ...base, artStyle: "scifi" }).alternate.artStyle)
      .toBe("scifi");
    expect(toViewModel({ ...base, catColor: "mint" }).alternate.coat)
      .toBe(REST_CAT_FRAME.bodyColor);
    expect(
      toViewModel({
        ...base,
        cat: { ...REST_CAT_FRAME, reducedMotion: true },
      }).alternate.reducedMotion,
    ).toBe(true);
  });

  it("hands a styled Cat to the rigged stage with its coat and props", () => {
    const base = {
      kind: "show" as const,
      sequence: 1,
      observedAtMs: 1_000,
      bounds: { x: 2, y: 3, width: 66, height: 62 },
      catSizePercent: 100 as const,
      opacityPercent: 100 as const,
      motion: "idle" as const,
      facesRight: true,
      glyph: "A" as const,
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    };
    const styled = toViewModel({
      ...base,
      companionStyle: "cat",
      artStyle: "scifi",
      catColor: "auto",
    });

    expect(styled.alternate).toMatchObject({
      active: true,
      species: "cat",
      artStyle: "scifi",
      // The auto coat still shows the input language.
      coat: REST_CAT_FRAME.bodyColor,
      clipboard: REST_CAT_FRAME.clipboard,
    });
    expect(styled.movingNearPath).toBe("");
    // Without a style the classic SVG Cat is drawn, as before.
    expect(toViewModel(base).alternate.active).toBe(false);
    expect(toViewModel(base).idleNearPath).not.toBe("");
  });

  it("maps Copilot companion mode to two-form XOR geometry, centered 한/A label, and clipboard props", () => {
    const rest = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 10, y: 10, width: 66, height: 62 },
      companionStyle: "copilot",
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "idle",
      facesRight: true,
      glyph: "한",
      phaseMs: 0,
      cat: {
        ...REST_CAT_FRAME,
        previousGlyph: "한",
        reducedMotion: true,
      },
    });
    expect(rest.companionStyle).toBe("copilot");
    expect(rest.copilot.active).toBe(true);
    expect(rest.copilot.formAPath).toMatch(/^M .+ Z$/);
    expect(rest.copilot.formBPath).toMatch(/^M .+ Z$/);
    expect(rest.movingOpacity).toBe(0);
    expect(rest.idleOpacity).toBe(0);
    expect(rest.glyphs.current).toBe("한");
    expect(rest.glyphs.centerX).toBeCloseTo(15, 2);
    expect(rest.glyphs.centerY).toBeCloseTo(14, 2);
    expect(rest.glyphs.currentFontSize).toBeGreaterThan(5.8);

    const sprintWithFish = toViewModel({
      kind: "show",
      sequence: 2,
      observedAtMs: 2_800,
      bounds: { x: 10, y: 10, width: 66, height: 62 },
      companionStyle: "copilot",
      catSizePercent: 100,
      opacityPercent: 100,
      motion: "run",
      facesRight: false,
      glyph: "A",
      phaseMs: 120,
      cat: {
        ...REST_CAT_FRAME,
        previousGlyph: "A",
        clipboard: {
          prop: "fish",
          weightTier: "heavy",
          envelope: 1,
          squish: 1,
          bounce: 0,
          wobble: 0.3,
        },
      },
    });
    expect(sprintWithFish.copilot.active).toBe(true);
    expect(sprintWithFish.copilot.formAPath).not.toBe(rest.copilot.formAPath);
    expect(sprintWithFish.props.primaryPath).toMatch(/^M /);
    expect(sprintWithFish.props.parcelPath).toMatch(/^M /);
    expect(sprintWithFish.props.sweatPath).toMatch(/^M /);
  });
});
