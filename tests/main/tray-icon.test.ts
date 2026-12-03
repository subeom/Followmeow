// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { REST_CAT_FRAME } from "../helpers/cat-frame";
import {
  TrayIconCache,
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
  it("derives deterministic tray icon state from settings and live render frames", () => {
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
      artworkName: "walkPass",
      facesRight: false,
      glyph: "A",
      lookBackDirection: "none",
    });

    const runRightKorean = trayIconStateFromFrame(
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
        cat: REST_CAT_FRAME,
      },
      defaultSettings("darwin"),
    );
    expect(runRightKorean).toEqual({
      enabled: true,
      artworkName: "runLand",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });

    const idleLeftAutomatic = trayIconStateFromFrame(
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
        cat: REST_CAT_FRAME,
      },
      defaultSettings("darwin"),
    );
    expect(idleLeftAutomatic).toEqual({
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: false,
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
      runRightKorean,
    );
    expect(afterTransientHide).toEqual({
      enabled: true,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "한",
      lookBackDirection: "none",
    });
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
