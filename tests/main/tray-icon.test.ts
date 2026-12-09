// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { REST_CAT_FRAME } from "../helpers/cat-frame";
import {
  TRAY_MOTION_DWELL_MS,
  TRAY_TRANSITION_DURATION_MS,
  TrayIconCache,
  TrayIconTransitioner,
  blendTrayRgba,
  rasterizeTrayCatRgba,
  renderTrayCatPngPair,
  trayIconKey,
  trayIconStateFromFrame,
  trayIconStateFromSettings,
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
    const disabled = trayIconStateFromSettings({
      ...defaultSettings("darwin"),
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
      defaultSettings("darwin"),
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
      defaultSettings("darwin"),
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
      defaultSettings("darwin"),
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
      defaultSettings("darwin"),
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
});
