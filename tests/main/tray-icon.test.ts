// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { REST_CAT_FRAME } from "../helpers/cat-frame";
import {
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

  it("keeps menu bar pose calmly seated across walk, run, flips, lookback, and transient hides while syncing glyph, color, and clipboard props", () => {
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
      artworkName: "idleNeutral",
      facesRight: true,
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
      artworkName: "idleNeutral",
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
      facesRight: true,
      glyph: "A",
      lookBackDirection: "none",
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
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
      clipboardProp: "fish",
      clipboardWeight: "heavy",
    });
  });

  it("keeps seated cat paw baseline stable when props or parcels appear so the icon never jumps in scale", () => {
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

    const plain = rasterizeTrayCatRgba(44, 40, {
      enabled: true,
      artworkName: "idleNeutral",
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
        bottomOpaqueRow(plain, 44, 40) - bottomOpaqueRow(heavyParcel, 44, 40),
      ),
    ).toBeLessThanOrEqual(1);

    for (const prop of ["secret", "fish", "link", "code", "scroll"] as const) {
      for (const [w, h] of [
        [44, 40],
        [32, 32],
      ] as const) {
        const heavy = rasterizeTrayCatRgba(w, h, {
          enabled: true,
          artworkName: "idleNeutral",
          facesRight: true,
          glyph: "한",
          lookBackDirection: "none",
          clipboardProp: prop,
          clipboardWeight: "heavy",
        });
        for (let y = 0; y < h; y += 1) {
          expect(heavy[(y * w + 0) * 4 + 3], `${prop} ${w}x${h} left edge`).toBeLessThan(200);
          expect(heavy[(y * w + (w - 1)) * 4 + 3], `${prop} ${w}x${h} right edge`).toBeLessThan(200);
        }
      }
    }
  });

  it("crossfades menu bar icon transitions smoothly over 220 ms and snaps immediately under reduced motion", () => {
    const applied: Array<{ png1x: Buffer; png2x: Buffer }> = [];
    const buildImage = vi.fn((pair: { png1x: Buffer; png2x: Buffer }) => pair);
    const cache = new TrayIconCache("darwin", buildImage);
    const korean = {
      enabled: true,
      artworkName: "idleNeutral" as const,
      facesRight: true,
      glyph: "한" as const,
      lookBackDirection: "none" as const,
    };
    const latin = {
      ...korean,
      glyph: "A" as const,
    };

    const transitioner = new TrayIconTransitioner(
      "darwin",
      cache,
      buildImage,
      (image) => applied.push(image),
      korean,
    );

    transitioner.transitionTo(latin, false);
    expect(applied.length).toBe(0);
    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS / 2);
    const midCount = applied.length;
    expect(midCount).toBeGreaterThanOrEqual(2);
    expect(sha256(applied[0]!.png2x)).not.toBe(sha256(cache.get(korean).png2x));
    expect(sha256(applied[0]!.png2x)).not.toBe(sha256(cache.get(latin).png2x));

    vi.advanceTimersByTime(TRAY_TRANSITION_DURATION_MS);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(latin).png2x));

    const beforeReduced = applied.length;
    transitioner.transitionTo(korean, true);
    expect(applied.length).toBe(beforeReduced + 1);
    expect(sha256(applied.at(-1)!.png2x)).toBe(sha256(cache.get(korean).png2x));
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
