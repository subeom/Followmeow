// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import {
  ALTERNATE_COMPANIONS,
  ART_STYLES,
  CAT_ONLY_STYLES,
} from "../../src/domain/companion-art";
import { REST_CAT_FRAME } from "../helpers/cat-frame";
import {
  TRAY_MOTION_DWELL_MS,
  TRAY_POSE_MORPH_DURATION_MS,
  TRAY_TRANSITION_DURATION_MS,
  TRAY_TURN_DURATION_MS,
  TrayIconCache,
  TrayIconTransitioner,
  blendTrayRgba,
  classifyTrayTransition,
  rasterizeTrayCatRgba,
  rasterizeTrayTransitionRgba,
  renderTrayCatPngPair,
  renderTrayCatRgbaPair,
  trayIconKey,
  trayIconStateFromFrame,
  trayIconStateFromSettings,
  type TrayProbe,
} from "../../src/main/tray-icon";

function pngDimensions(buffer: Buffer): { width: number; height: number } {
  expect(buffer.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

describe("live tray cat icon", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("mirrors live pose, direction, lookback, glyph, color, and clipboard props while preserving state across transient hides", () => {
    // These are the classic Cat's icons.
    const classic = {
      ...defaultSettings("darwin"),
      artStyle: "classic" as const,
    };
    const disabled = trayIconStateFromSettings({
      ...classic,
      enabled: false,
      languageMode: "한",
    });

    expect(disabled).toEqual({
      enabled: false,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "hidden",
      lookBackDirection: "none",
    });

    const walkLeftLatin = trayIconStateFromFrame(
      {
        kind: "show",
        sequence: 5,
        observedAtMs: 250,
        bounds: { x: 100, y: 100, width: 33, height: 31 },
        catSizePercent: 50,
        opacityPercent: 100,
        motion: "walk",
        facesRight: false,
        glyph: "A",
        phaseMs: 260,
        cat: REST_CAT_FRAME,
      },
      classic,
    );
    expect(walkLeftLatin).toEqual({
      enabled: true,
      artworkName: "walkReach",
      facesRight: false,
      glyph: "A",
      lookBackDirection: "none",
    });

    const runRightKoreanWithFish = trayIconStateFromFrame(
      {
        kind: "show",
        sequence: 6,
        observedAtMs: 520,
        bounds: { x: 120, y: 100, width: 33, height: 31 },
        catSizePercent: 50,
        opacityPercent: 100,
        motion: "run",
        facesRight: true,
        glyph: "한",
        phaseMs: 510,
        cat: {
          ...REST_CAT_FRAME,
          clipboard: {
            prop: "fish",
            weightTier: "heavy",
            envelope: 1,
            squish: 1,
            bounce: 0,
            wobble: 0.4,
          },
        },
      },
      classic,
    );
    expect(runRightKoreanWithFish).toEqual({
      enabled: true,
      artworkName: "runAir",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
      clipboardProp: "fish",
      clipboardWeight: "heavy",
    });

    const idleLookBack = trayIconStateFromFrame(
      {
        kind: "show",
        sequence: 7,
        observedAtMs: 600,
        bounds: { x: 120, y: 100, width: 33, height: 31 },
        catSizePercent: 50,
        opacityPercent: 100,
        motion: "idle",
        facesRight: false,
        glyph: "A",
        phaseMs: 0,
        cat: {
          ...REST_CAT_FRAME,
          lookBack: {
            phase: "glanceHold",
            progress: 0.5,
            amount: 1,
            headTilt: 0.6,
            tailSway: 0.3,
            directionRight: true,
            active: true,
            tailActive: true,
          },
        },
      },
      classic,
    );
    expect(idleLookBack).toEqual({
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: false,
      glyph: "A",
      lookBackDirection: "right",
    });

    const afterTransientHide = trayIconStateFromFrame(
      {
        kind: "hide",
        sequence: 8,
        observedAtMs: 616,
        reason: "overlay-unavailable",
      },
      classic,
      runRightKoreanWithFish,
    );
    expect(afterTransientHide).toEqual({
      enabled: true,
      artworkName: "runAir",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
      clipboardProp: "fish",
      clipboardWeight: "heavy",
    });
  });

  it("keeps a unified paw baseline and zero edge clipping across idle, walk, run, flips, and heavy props", () => {
    const bottomOpaqueRow = (rgba: Buffer, width: number, height: number) => {
      for (let y = height - 1; y >= 0; y -= 1) {
        for (let x = 0; x < width; x += 1) {
          if ((rgba[(y * width + x) * 4 + 3] ?? 0) >= 128) {
            return y;
          }
        }
      }
      return -1;
    };

    const plainIdle = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });
    const walkRight = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      artworkName: "walkReach",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });
    const heavyParcel = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
      clipboardProp: "scroll",
      clipboardWeight: "heavy",
    });
    expect(
      Math.abs(
        bottomOpaqueRow(plainIdle, 44, 40) -
          bottomOpaqueRow(heavyParcel, 44, 40),
      ),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        bottomOpaqueRow(plainIdle, 44, 40) - bottomOpaqueRow(walkRight, 44, 40),
      ),
    ).toBeLessThanOrEqual(2);

    const topOpaqueRow = (rgba: Buffer, width: number, height: number) => {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if ((rgba[(y * width + x) * 4 + 3] ?? 0) >= 128) {
            return y;
          }
        }
      }
      return -1;
    };
    const walkLeft = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      artworkName: "walkReach",
      facesRight: false,
      glyph: "한",
      lookBackDirection: "none",
    });
    expect(
      Math.abs(
        bottomOpaqueRow(walkRight, 44, 40) - bottomOpaqueRow(walkLeft, 44, 40),
      ),
    ).toBe(0);
    expect(
      Math.abs(
        topOpaqueRow(walkRight, 44, 40) - topOpaqueRow(walkLeft, 44, 40),
      ),
    ).toBe(0);

    const reducedSettingsState = trayIconStateFromSettings(
      { ...defaultSettings("darwin"), motionPolicy: "reduced" },
      {
        enabled: true,
        artworkName: "runAir",
        facesRight: false,
        glyph: "A",
        lookBackDirection: "right",
      },
    );
    expect(reducedSettingsState.artworkName).toBe("idleNeutral");
    expect(reducedSettingsState.lookBackDirection).toBe("none");

    for (const artworkName of ["idleNeutral", "walkReach", "runAir"] as const) {
      for (const facesRight of [true, false]) {
        for (const prop of ["secret", "fish", "link", "code", "scroll"] as const) {
          for (const [w, h] of [
            [44, 40],
            [32, 32],
          ] as const) {
            const heavy = rasterizeTrayCatRgba(w, h, {
              enabled: true,
              artworkName,
              facesRight,
              glyph: "한",
              lookBackDirection: "none",
              clipboardProp: prop,
              clipboardWeight: "heavy",
            });
            for (let y = 0; y < h; y += 1) {
              expect(
                heavy[(y * w + 0) * 4 + 3],
                `${artworkName} right=${facesRight} ${prop} ${w}x${h} left`,
              ).toBeLessThan(210);
              expect(
                heavy[(y * w + (w - 1)) * 4 + 3],
                `${artworkName} right=${facesRight} ${prop} ${w}x${h} right`,
              ).toBeLessThan(210);
            }
          }
        }
      }
    }
  });

  it("debounces fleeting pose blips via motion dwell while smoothly crossfading sustained pose and immediate glyph changes", () => {
    const applied: Array<{ png1x: Buffer; png2x: Buffer }> = [];
    const buildImage = vi.fn((pair: { png1x: Buffer; png2x: Buffer }) => pair);
    const cache = new TrayIconCache("darwin", buildImage);
    const idleKorean = {
      enabled: true,
      artworkName: "idleNeutral" as const,
      facesRight: true,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };
    const walkLeftKorean = {
      ...idleKorean,
      artworkName: "walkReach" as const,
      facesRight: false,
    };
    const idleLatin = {
      ...idleKorean,
      glyph: "A" as const,
    };

    const transitioner = new TrayIconTransitioner(
      "darwin",
      cache,
      buildImage,
      (image) => applied.push(image),
      idleKorean,
    );

    // 1. Brief pose blip (< TRAY_MOTION_DWELL_MS) then back to idle causes ZERO menu bar flicker!
    transitioner.transitionTo(walkLeftKorean, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS - 40);
    transitioner.transitionTo(idleKorean, false);
    vi.advanceTimersByTime(500);
    expect(applied.length).toBe(0);

    // 2. Sustained pose change waits dwell, then smoothly crossfades over TRAY_TRANSITION_DURATION_MS!
    transitioner.transitionTo(walkLeftKorean, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS - 10);
    expect(applied.length).toBe(0);
    vi.advanceTimersByTime(10 + TRAY_TRANSITION_DURATION_MS / 2);
    expect(applied.length).toBeGreaterThanOrEqual(3);
    expect(sha256(applied[0]!.png2x)).not.toBe(
      sha256(cache.get(idleKorean).png2x),
    );
    expect(sha256(applied[0]!.png2x)).not.toBe(
      sha256(cache.get(walkLeftKorean).png2x),
    );
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS);
    expect(sha256(applied.at(-1)!.png2x)).toBe(
      sha256(cache.get(walkLeftKorean).png2x),
    );

    // 3. Intentional glyph change (한 -> A) starts crossfading immediately with no dwell delay!
    const beforeGlyph = applied.length;
    transitioner.transitionTo(idleLatin, false);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS / 2);
    expect(applied.length).toBeGreaterThan(beforeGlyph + 1);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS);
    expect(sha256(applied.at(-1)!.png2x)).toBe(
      sha256(cache.get(idleLatin).png2x),
    );

    // 4. Reduced motion snaps immediately even mid-crossfade to the same target key
    transitioner.transitionTo(idleKorean, false);
    expect(vi.getTimerCount()).toBe(1);
    const beforeMidReduced = applied.length;
    transitioner.transitionTo(idleKorean, true);
    expect(applied.length).toBe(beforeMidReduced + 1);
    expect(sha256(applied.at(-1)!.png2x)).toBe(
      sha256(cache.get(idleKorean).png2x),
    );
    expect(vi.getTimerCount()).toBe(0);

    const a = Buffer.from([200, 100, 50, 255]);
    const b = Buffer.from([100, 200, 150, 255]);
    const mid = blendTrayRgba(a, b, 0.5);
    expect([...mid]).toEqual([150, 150, 100, 255]);

    transitioner.destroy();
  });

  it("renders crisp @1x and @2x PNG pairs matching pose, direction, and glyph", () => {
    const idleKorean = renderTrayCatPngPair("darwin", {
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });
    const idleLatin = renderTrayCatPngPair("darwin", {
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "A",
      lookBackDirection: "none",
    });
    const walkRight = renderTrayCatPngPair("darwin", {
      enabled: true,
      artworkName: "walkReach",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });
    const walkLeft = renderTrayCatPngPair("darwin", {
      enabled: true,
      artworkName: "walkReach",
      facesRight: false,
      glyph: "한",
      lookBackDirection: "none",
    });
    const disabled = renderTrayCatPngPair("darwin", {
      enabled: false,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "hidden",
      lookBackDirection: "none",
    });
    const winPair = renderTrayCatPngPair("win32", {
      enabled: true,
      artworkName: "runAir",
      facesRight: true,
      glyph: "A",
      lookBackDirection: "none",
    });

    expect(pngDimensions(idleKorean.png1x)).toEqual({
      width: 22,
      height: 20,
    });
    expect(pngDimensions(idleKorean.png2x)).toEqual({
      width: 44,
      height: 40,
    });
    expect(pngDimensions(winPair.png1x)).toEqual({
      width: 16,
      height: 16,
    });
    expect(pngDimensions(winPair.png2x)).toEqual({
      width: 32,
      height: 32,
    });

    const hashes = new Set([
      sha256(idleKorean.png2x),
      sha256(idleLatin.png2x),
      sha256(walkRight.png2x),
      sha256(walkLeft.png2x),
      sha256(disabled.png2x),
    ]);
    expect(hashes.size).toBe(5);
  });

  it("caches built images by discrete icon key so steady idle frames do zero rebuilds", () => {
    const buildImage = vi.fn((pair: { png1x: Buffer; png2x: Buffer }) => ({
      pair,
    }));
    const cache = new TrayIconCache("darwin", buildImage);
    const state = {
      enabled: true,
      artworkName: "idleNeutral" as const,
      facesRight: true,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };

    const first = cache.get(state);
    const second = cache.get({ ...state });
    expect(first).toBe(second);
    expect(buildImage).toHaveBeenCalledTimes(1);
    expect(trayIconKey("darwin", state)).toBe(
      "darwin:1:idleNeutral:none:R:한",
    );
  });

  it("renders solid geometric intermediate turn frames (no ghost crossfade, no winding holes, no clipping) and caches repeated turns", () => {
    const walkLeft = {
      enabled: true,
      artworkName: "walkReach" as const,
      facesRight: false,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };
    const walkRight = { ...walkLeft, facesRight: true };
    const idleLeft = { ...walkLeft, artworkName: "idleNeutral" as const };
    const idleRight = { ...idleLeft, facesRight: true };
    const idleLookLeft = { ...idleRight, lookBackDirection: "left" as const };
    const walkRightLatin = { ...walkRight, glyph: "A" as const };

    // Transition classification
    expect(classifyTrayTransition(walkLeft, walkRight)).toBe("turn");
    expect(classifyTrayTransition(idleLeft, idleRight)).toBe("turn");
    expect(classifyTrayTransition(idleLeft, walkRight)).toBe("turn");
    expect(classifyTrayTransition(idleRight, walkRight)).toBe("morph");
    expect(classifyTrayTransition(idleRight, idleLookLeft)).toBe("morph");
    expect(classifyTrayTransition(walkRight, walkRightLatin)).toBe("fade");

    // 1. Mid-turn geometric frame (walk L -> walk R at 50%) is a crisp, centered upright turn silhouette,
    // NOT a ghosted double-exposure blend of walkLeft + walkRight!
    const midTurn = rasterizeTrayTransitionRgba(44, 40, walkLeft, walkRight, 0.5);
    const rawCrossfade = blendTrayRgba(
      rasterizeTrayCatRgba(44, 40, walkLeft),
      rasterizeTrayCatRgba(44, 40, walkRight),
      0.5,
    );
    expect(sha256(midTurn)).not.toBe(sha256(rawCrossfade));

    const opaqueBounds = (rgba: Buffer, w: number, h: number) => {
      let minX = w;
      let maxX = -1;
      let minY = h;
      let maxY = -1;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          if ((rgba[(y * w + x) * 4 + 3] ?? 0) >= 200) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      }
      return { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 };
    };
    const walkBounds = opaqueBounds(rasterizeTrayCatRgba(44, 40, walkLeft), 44, 40);
    const idleBounds = opaqueBounds(rasterizeTrayCatRgba(44, 40, idleRight), 44, 40);
    const midBounds = opaqueBounds(midTurn, 44, 40);
    // Turning cat pulls horizontally inward through the upright seated rear silhouette!
    expect(midBounds.width).toBeLessThan(walkBounds.width - 6);
    expect(Math.abs(midBounds.height - idleBounds.height)).toBeLessThanOrEqual(2);
    // Midpoint is horizontally symmetric around x = 22 (no sticking-out side tail)
    expect(Math.abs((midBounds.minX + midBounds.maxX) / 2 - 21.5)).toBeLessThanOrEqual(1.5);

    // 2. Opposite-direction idle L -> walk R morph must stay solid inside the torso (no opposite-winding transparent hole!)
    const midOpposite = rasterizeTrayTransitionRgba(44, 40, idleLeft, walkRight, 0.45);
    let solidTorsoPixels = 0;
    for (let y = 20; y <= 28; y += 1) {
      for (let x = 19; x <= 24; x += 1) {
        if ((midOpposite[(y * 44 + x) * 4 + 3] ?? 0) >= 240) {
          solidTorsoPixels += 1;
        }
      }
    }
    expect(solidTorsoPixels).toBeGreaterThanOrEqual(48);

    // 3. Heavy clipboard prop during direction turn stays completely unclipped across all intermediate frames
    const heavyLeft = {
      ...walkLeft,
      clipboardProp: "scroll" as const,
      clipboardWeight: "heavy" as const,
    };
    const heavyRight = { ...heavyLeft, facesRight: true };
    for (const p of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      const frame = rasterizeTrayTransitionRgba(44, 40, heavyLeft, heavyRight, p);
      for (let y = 0; y < 40; y += 1) {
        expect(frame[(y * 44 + 0) * 4 + 3]).toBeLessThan(210);
        expect(frame[(y * 44 + 43) * 4 + 3]).toBeLessThan(210);
      }
    }

    // 4. TrayIconTransitioner plays >= 10 distinct intermediate geometric frames on a L -> R turn
    // and reuses cached turn frames on repeated L -> R turns!
    const applied: Array<{ png1x: Buffer; png2x: Buffer }> = [];
    const buildImage = vi.fn((pair: { png1x: Buffer; png2x: Buffer }) => pair);
    const cache = new TrayIconCache("darwin", buildImage);
    const transitioner = new TrayIconTransitioner(
      "darwin",
      cache,
      buildImage,
      (image) => applied.push(image),
      walkLeft,
    );

    transitioner.transitionTo(walkRight, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + TRAY_TURN_DURATION_MS + 60);
    expect(applied.length).toBeGreaterThanOrEqual(11);
    const uniqueHashes = new Set(applied.map((img) => sha256(img.png2x)));
    expect(uniqueHashes.size).toBeGreaterThanOrEqual(10);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(walkRight).png2x));

    // Turn back R -> L, then repeat L -> R: second L -> R turn should hit cache with ZERO new buildImage calls!
    transitioner.transitionTo(walkLeft, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + TRAY_TURN_DURATION_MS + 60);
    const buildsAfterBothWays = buildImage.mock.calls.length;
    transitioner.transitionTo(walkRight, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + TRAY_TURN_DURATION_MS + 60);
    expect(buildImage.mock.calls.length).toBe(buildsAfterBothWays);

    // 5. Same-direction pose morph (idle R -> walk R) runs over TRAY_POSE_MORPH_DURATION_MS
    transitioner.transitionTo(idleRight, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + TRAY_POSE_MORPH_DURATION_MS + 60);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(idleRight).png2x));

    // 6. Mid-turn reversal smoothly unwinds back to origin without throwing or leaking timers
    transitioner.transitionTo(walkLeft, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + TRAY_TURN_DURATION_MS / 2);
    const midCount = applied.length;
    transitioner.transitionTo(idleRight, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + TRAY_TURN_DURATION_MS + 60);
    expect(applied.length).toBeGreaterThan(midCount);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(idleRight).png2x));
    expect(vi.getTimerCount()).toBe(0);

    transitioner.destroy();
  });

  it("keeps screen-space head turns symmetric, front paws solid, disabled alpha uniform, heavy squish continuous, and early interruptions clean", () => {
    const headCentroidX = (rgba: Buffer, w: number, h: number) => {
      let sumX = 0;
      let count = 0;
      for (let y = 0; y < Math.floor(h * 0.45); y += 1) {
        for (let x = 0; x < w; x += 1) {
          if ((rgba[(y * w + x) * 4 + 3] ?? 0) >= 160) {
            sumX += x;
            count += 1;
          }
        }
      }
      return sumX / Math.max(1, count);
    };

    const walkLeft = {
      enabled: true,
      artworkName: "walkReach" as const,
      facesRight: false,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };
    const walkRight = { ...walkLeft, facesRight: true };
    // 1. Walk L -> R head centroid passes smoothly from LEFT (< 21.5) -> center (~21.5) -> RIGHT (> 21.5)
    const lrEarly = headCentroidX(rasterizeTrayTransitionRgba(44, 40, walkLeft, walkRight, 4 / 12), 44, 40);
    const lrMid = headCentroidX(rasterizeTrayTransitionRgba(44, 40, walkLeft, walkRight, 6 / 12), 44, 40);
    const lrLate = headCentroidX(rasterizeTrayTransitionRgba(44, 40, walkLeft, walkRight, 8 / 12), 44, 40);
    expect(lrEarly).toBeLessThan(lrMid);
    expect(lrLate).toBeGreaterThan(lrMid);

    // Idle L -> R has no midpoint head-teleport jump (<= 1.2 px between step 5 and step 6)
    const idleLeft = { ...walkLeft, artworkName: "idleNeutral" as const };
    const idleRight = { ...idleLeft, facesRight: true };
    const idleStep5 = headCentroidX(rasterizeTrayTransitionRgba(44, 40, idleLeft, idleRight, 5 / 12), 44, 40);
    const idleStep6 = headCentroidX(rasterizeTrayTransitionRgba(44, 40, idleLeft, idleRight, 6 / 12), 44, 40);
    expect(Math.abs(idleStep6 - idleStep5)).toBeLessThan(1.2);

    // 2. Front paws of idleNeutral (snow coat) stay solid near-body white (no opposite-winding gray bleed)
    const snowIdle = rasterizeTrayCatRgba(44, 40, {
      ...idleRight,
      catColor: "snow",
      glyph: "hidden",
    });
    for (const x of [17, 27]) {
      const idx = (32 * 44 + x) * 4;
      expect(snowIdle[idx]).toBeGreaterThanOrEqual(240);
      expect(snowIdle[idx + 1]).toBeGreaterThanOrEqual(240);
      expect(snowIdle[idx + 2]).toBeGreaterThanOrEqual(242);
    }

    // 3. Disabled tray icon applies uniform 0.45 alpha (no dark compounded internal blobs > 125/255)
    const disabled = rasterizeTrayCatRgba(44, 40, {
      enabled: false,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "hidden",
      lookBackDirection: "none",
    });
    let maxDisabledAlpha = 0;
    for (let i = 3; i < disabled.length; i += 4) {
      maxDisabledAlpha = Math.max(maxDisabledAlpha, disabled[i]!);
    }
    expect(maxDisabledAlpha).toBeLessThanOrEqual(120);

    // 4. Heavy prop -> no prop transition smoothly relieves squish across ALL 12 steps (including 0->1 and 11->12)
    const snowBodyTopRow = (rgba: Buffer) => {
      for (let y = 0; y < 40; y += 1) {
        for (let x = 0; x < 44; x += 1) {
          const idx = (y * 44 + x) * 4;
          if (
            rgba[idx + 3]! >= 220 &&
            rgba[idx]! >= 235 &&
            rgba[idx + 1]! >= 235 &&
            rgba[idx + 2]! >= 238
          ) {
            return y;
          }
        }
      }
      return 40;
    };
    const heavyIdleLeft = {
      ...idleLeft,
      catColor: "snow" as const,
      glyph: "hidden" as const,
      clipboardProp: "fish" as const,
      clipboardWeight: "heavy" as const,
    };
    const plainIdleRight = {
      ...idleRight,
      catColor: "snow" as const,
      glyph: "hidden" as const,
    };
    let prevTop = snowBodyTopRow(rasterizeTrayTransitionRgba(44, 40, heavyIdleLeft, plainIdleRight, 0));
    for (let step = 1; step <= 12; step += 1) {
      const nextTop = snowBodyTopRow(
        rasterizeTrayTransitionRgba(44, 40, heavyIdleLeft, plainIdleRight, step / 12),
      );
      expect(Math.abs(nextTop - prevTop), `step ${step - 1} -> ${step}`).toBeLessThanOrEqual(2);
      prevTop = nextTop;
    }

    // 5. Early interruption at progress === 0 cancels cleanly when settled,
    //    early glyph switch stays a fade, AND double interruption mid-turn never freezes on a stale frame!
    const applied: Array<{ png1x: Buffer; png2x: Buffer }> = [];
    const buildImage = vi.fn((pair: { png1x: Buffer; png2x: Buffer }) => pair);
    const cache = new TrayIconCache("darwin", buildImage);
    const idleRightLatin = { ...idleRight, glyph: "A" as const };
    const transitioner = new TrayIconTransitioner(
      "darwin",
      cache,
      buildImage,
      (image) => applied.push(image),
      idleRight,
    );

    transitioner.transitionTo({ ...walkLeft, glyph: "A" }, false);
    vi.advanceTimersByTime(10); // progress is still 0 (first tick is at 30ms)
    transitioner.transitionTo(idleRight, false);
    vi.advanceTimersByTime(500);
    expect(applied.length).toBe(0);

    // Start turn idleRight (한) -> walkLeft (한), interrupt at progress=0 with immediate idleRight (A) -> 8-step fade, not 12-step turn!
    transitioner.transitionTo(walkLeft, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + 10);
    transitioner.transitionTo(idleRightLatin, false);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS + 60);
    expect(applied.length).toBe(8);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(idleRightLatin).png2x));

    // Double interruption mid-turn: settle at idleRight, turn partway to walkLeft (4 ticks),
    // interrupt with immediate idleRightLatin, then 10ms later revert to idleRight -> must converge back to settled idleRight!
    transitioner.transitionTo(idleRight, true);
    transitioner.transitionTo(walkLeft, false);
    vi.advanceTimersByTime(TRAY_MOTION_DWELL_MS + 120);
    transitioner.transitionTo(idleRightLatin, false);
    vi.advanceTimersByTime(10);
    transitioner.transitionTo(idleRight, false);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS + 120);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(idleRight).png2x));
    expect(vi.getTimerCount()).toBe(0);

    transitioner.destroy();
  });

  it("renders full-color 2026 Copilot XOR menu bar icons with centered 한/A, smooth turns, immediate style switching, and uniform disabled alpha", () => {
    const copilotSettings = {
      ...defaultSettings("darwin"),
      companionStyle: "copilot" as const,
      languageMode: "한" as const,
    };
    const fromSettings = trayIconStateFromSettings(copilotSettings);
    expect(fromSettings.companionStyle).toBe("copilot");
    expect(trayIconKey("darwin", fromSettings)).toContain(":copilot");

    const fromFrame = trayIconStateFromFrame(
      {
        kind: "show",
        sequence: 1,
        observedAtMs: 0,
        bounds: { x: 0, y: 0, width: 33, height: 31 },
        companionStyle: "copilot",
        catSizePercent: 50,
        opacityPercent: 100,
        motion: "walk",
        facesRight: true,
        glyph: "한",
        phaseMs: 100,
        cat: REST_CAT_FRAME,
      },
      copilotSettings,
    );
    expect(fromFrame.companionStyle).toBe("copilot");

    // 1. Center window is transparent when glyph is hidden (true XOR knockout!)
    const hiddenCenter = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      companionStyle: "copilot",
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "hidden",
      lookBackDirection: "none",
    });
    expect(hiddenCenter[(20 * 44 + 22) * 4 + 3]).toBe(0);

    // 2. Full-color blue-green upper-left and purple-pink-orange lower-right forms exist
    let hasCoolBlue = false;
    let hasWarmMagenta = false;
    for (let i = 0; i < hiddenCenter.length; i += 4) {
      const r = hiddenCenter[i]!;
      const g = hiddenCenter[i + 1]!;
      const b = hiddenCenter[i + 2]!;
      const a = hiddenCenter[i + 3]!;
      if (a > 200 && b > 180 && r < 100) hasCoolBlue = true;
      if (a > 200 && r > 180 && b > 120) hasWarmMagenta = true;
    }
    expect(hasCoolBlue).toBe(true);
    expect(hasWarmMagenta).toBe(true);

    // 3. Center 한/A glyph renders inside the center window (differs from hidden)
    const copilotHan = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      companionStyle: "copilot",
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });
    const copilotLatin = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      companionStyle: "copilot",
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "A",
      lookBackDirection: "none",
    });
    expect(sha256(copilotHan)).not.toBe(sha256(hiddenCenter));
    expect(sha256(copilotLatin)).not.toBe(sha256(copilotHan));

    // 4. Disabled Copilot icon has uniform <= 0.45 alpha (<= 120/255)
    const disabledCopilot = rasterizeTrayCatRgba(44, 40, {
      enabled: false,
      companionStyle: "copilot",
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "hidden",
      lookBackDirection: "none",
    });
    let maxAlpha = 0;
    for (let i = 3; i < disabledCopilot.length; i += 4) {
      maxAlpha = Math.max(maxAlpha, disabledCopilot[i]!);
    }
    expect(maxAlpha).toBeLessThanOrEqual(120);

    // 5. Copilot walk L -> R turn uses geometric orbital transition (not flat RGBA crossfade)
    const walkL = {
      enabled: true,
      companionStyle: "copilot" as const,
      artworkName: "walkReach" as const,
      facesRight: false,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };
    const walkR = { ...walkL, facesRight: true };
    expect(classifyTrayTransition(walkL, walkR)).toBe("turn");
    const midGeom = rasterizeTrayTransitionRgba(44, 40, walkL, walkR, 0.5);
    const midFade = blendTrayRgba(
      rasterizeTrayCatRgba(44, 40, walkL),
      rasterizeTrayCatRgba(44, 40, walkR),
      0.5,
    );
    expect(sha256(midGeom)).not.toBe(sha256(midFade));

    // 6. Switching Cat -> Copilot classifies as immediate fade (no dwell delay)
    const catIdle = {
      enabled: true,
      artworkName: "idleNeutral" as const,
      facesRight: true,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };
    const copilotIdle = { ...catIdle, companionStyle: "copilot" as const };
    expect(classifyTrayTransition(catIdle, copilotIdle)).toBe("fade");

    const applied: Array<{ png1x: Buffer; png2x: Buffer }> = [];
    const buildImage = vi.fn((pair: { png1x: Buffer; png2x: Buffer }) => pair);
    const cache = new TrayIconCache("darwin", buildImage);
    const transitioner = new TrayIconTransitioner(
      "darwin",
      cache,
      buildImage,
      (image) => applied.push(image),
      catIdle,
    );
    transitioner.transitionTo(copilotIdle, false);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS / 2);
    expect(applied.length).toBeGreaterThanOrEqual(2);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS);
    expect(sha256(applied.at(-1)!.png2x)).toBe(
      sha256(cache.get(copilotIdle).png2x),
    );
    transitioner.destroy();
  });

  it("renders distinct colored 1x and 2x tray icons for all ten alternate companions", () => {
    const signatures = ALTERNATE_COMPANIONS.map((companionStyle) => {
      const state = trayIconStateFromSettings({
        ...defaultSettings("darwin"),
        companionStyle,
        languageMode: "A",
      });
      const pair = renderTrayCatRgbaPair("darwin", state);

      expect(state.companionStyle).toBe(companionStyle);
      expect(pair.rgba1x).toHaveLength(pair.width1x * pair.height1x * 4);
      expect(pair.rgba2x).toHaveLength(pair.width2x * pair.height2x * 4);
      expect(
        pair.rgba1x.some((_channel, index) => index % 4 === 3 && pair.rgba1x[index]! > 0),
      ).toBe(true);
      return sha256(pair.rgba1x);
    });

    expect(new Set(signatures).size).toBe(ALTERNATE_COMPANIONS.length);
  });

  it("draws the 한 label on alternate companion tray icons", () => {
    const base = {
      enabled: true,
      companionStyle: "fox" as const,
      artworkName: "idleNeutral" as const,
      facesRight: true,
      lookBackDirection: "none" as const,
      catColor: "snow" as const,
    };

    expect(sha256(rasterizeTrayCatRgba(44, 40, { ...base, glyph: "한" })))
      .not.toBe(
        sha256(rasterizeTrayCatRgba(44, 40, { ...base, glyph: "hidden" })),
      );
  });

  it("keeps every icon's 한/A on its companion", () => {
    type Polys = ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
    const covered = (polys: Polys, x: number, y: number): boolean =>
      polys.some((poly) => {
        let hit = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
          const [ax, ay] = poly[i]!;
          const [bx, by] = poly[j]!;
          if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) hit = !hit;
        }
        return hit;
      });
    const share = (torso: Polys, cover: Polys, px: number, py: number): number => {
      let count = 0;
      for (let i = 0; i < 16; i += 1) {
        const x = px + ((i % 4) + 0.5) / 4;
        const y = py + (Math.floor(i / 4) + 0.5) / 4;
        if (covered(torso, x, y) && !covered(cover, x, y)) count += 1;
      }
      return count / 16;
    };
    const base = { enabled: true, lookBackDirection: "none" as const, catColor: "snow" as const };
    const states = [
      ...(["idleNeutral", "walkReach", "walkPass", "runAir"] as const).map((artworkName) => ({ companionStyle: "cat" as const, artworkName })),
      { companionStyle: "copilot" as const, artworkName: "idleNeutral" as const },
      ...(["fox", "owl", "dragon", "hummingbird"] as const).map((companionStyle) => ({ companionStyle, artworkName: "idleNeutral" as const })),
      ...(["photo", "model"] as const).map((artStyle) => ({ companionStyle: "cat" as const, artStyle, artworkName: "walkReach" as const })),
    ];
    const spills: string[] = [];
    for (const state of states) {
      for (const facesRight of [true, false]) {
        for (const [width, height] of [[22, 20], [44, 40]] as const) {
          let probe: Parameters<TrayProbe>[0] | undefined;
          const at = { ...base, ...state, facesRight };
          const hidden = rasterizeTrayCatRgba(width, height, { ...at, glyph: "hidden" }, (info) => (probe = info));
          for (const glyph of ["한", "A"] as const) {
            const lit = rasterizeTrayCatRgba(width, height, { ...at, glyph });
            let changed = 0;
            let off = 0;
            for (let i = 0; i < lit.length; i += 4) {
              if ([0, 1, 2, 3].every((c) => Math.abs(lit[i + c]! - hidden[i + c]!) < 24)) continue;
              changed += 1;
              const onBody =
                probe!.torso.length > 0
                  ? share(probe!.torso, probe!.cover ?? [], (i / 4) % width, Math.floor(i / 4 / width)) >= 0.25
                  : hidden[i + 3]! >= 64;
              if (!onBody) off += 1;
            }
            if (changed === 0 || off > 0) spills.push(`${JSON.stringify(at)} ${glyph} ${width}: ${off}/${changed}`);
          }
        }
      }
    }
    expect(spills).toEqual([]);
  });

  it("preserves an alternate style when deriving tray state from a render frame", () => {
    const state = trayIconStateFromFrame(
      {
        kind: "show",
        sequence: 1,
        observedAtMs: 1,
        bounds: { x: 0, y: 0, width: 33, height: 31 },
        companionStyle: "fox",
        catSizePercent: 50,
        opacityPercent: 100,
        motion: "walk",
        facesRight: true,
        glyph: "A",
        phaseMs: 100,
        cat: REST_CAT_FRAME,
      },
      defaultSettings("darwin"),
    );

    expect(state.companionStyle).toBe("fox");
    expect(state.artStyle).toBe("anime");
  });

  it("redraws the tray icon when the animation style changes", () => {
    // Styles the owl offers (the 3D model is the Cat's alone).
    const styles = ART_STYLES.filter((artStyle) => !CAT_ONLY_STYLES.includes(artStyle));
    const states = styles.map((artStyle) =>
      trayIconStateFromSettings({
        ...defaultSettings("darwin"),
        companionStyle: "owl",
        artStyle,
      }),
    );

    expect(new Set(states.map((state) => trayIconKey("darwin", state))).size)
      .toBe(styles.length);
    expect(
      new Set(
        states.map((state) => sha256(rasterizeTrayCatRgba(44, 40, state))),
      ).size,
    ).toBe(styles.length);
    expect(classifyTrayTransition(states[0]!, states[1]!)).toBe("fade");
  });

  it("rims the white long-haired Cats so they show on a light menu bar", () => {
    // Share of the silhouette's edge pixels that stand out from a #ececec bar.
    const darkEdgeShare = (rgba: Buffer, width: number, height: number): number => {
      const alpha = (x: number, y: number): number =>
        x < 0 || y < 0 || x >= width || y >= height ? 0 : rgba[(y * width + x) * 4 + 3]!;
      let edge = 0;
      let dark = 0;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const cover = alpha(x, y) / 255;
          const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          if (cover < 0.5 || beside.every(([dx, dy]) => alpha(x + dx!, y + dy!) >= 32)) {
            continue;
          }
          const i = (y * width + x) * 4;
          const tone = 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
          edge += 1;
          if (236 - (tone * cover + 236 * (1 - cover)) > 40) dark += 1;
        }
      }
      return dark / edge;
    };

    for (const artStyle of ["photo", "model"] as const) {
      const state = trayIconStateFromSettings({ ...defaultSettings("darwin"), artStyle });
      const pair = renderTrayCatRgbaPair("darwin", state);
      expect(darkEdgeShare(pair.rgba1x, pair.width1x, pair.height1x)).toBeGreaterThan(0.7);
      expect(darkEdgeShare(pair.rgba2x, pair.width2x, pair.height2x)).toBeGreaterThan(0.7);
    }
  });

  it("draws the Cat with the rig unless the classic art is chosen", () => {
    const [styled, classic] = (["anime", "classic"] as const).map((artStyle) =>
      trayIconStateFromSettings({
        ...defaultSettings("darwin"),
        artStyle,
        languageMode: "A",
      }),
    );

    expect(styled).toMatchObject({ companionStyle: "cat", artStyle: "anime" });
    expect(classic).not.toHaveProperty("artStyle");
    expect(trayIconKey("darwin", styled!))
      .not.toBe(trayIconKey("darwin", classic!));
    expect(sha256(rasterizeTrayCatRgba(44, 40, styled!)))
      .not.toBe(sha256(rasterizeTrayCatRgba(44, 40, classic!)));
    expect(classifyTrayTransition(classic!, styled!)).toBe("fade");
    // A heavy parcel shows on the rigged Cat too.
    expect(
      sha256(
        rasterizeTrayCatRgba(44, 40, {
          ...styled!,
          clipboardProp: "fish",
          clipboardWeight: "heavy",
        }),
      ),
    ).not.toBe(sha256(rasterizeTrayCatRgba(44, 40, styled!)));
  });
});
