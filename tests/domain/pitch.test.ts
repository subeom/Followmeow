import { describe, expect, it } from "vitest";
import {
  PITCH_LIMIT_DEGREES,
  pitchTransform,
  travelPitch,
} from "../../src/domain/pitch";
import { COMPANION_STYLES } from "../../src/domain/types";

const degrees = (radians: number) => (radians * 180) / Math.PI;

describe("body pitch", () => {
  it.each(COMPANION_STYLES)("keeps %s within its limit and level when slow", (style) => {
    for (const velocity of [
      { x: 0, y: -720 },
      { x: 0, y: 720 },
      { x: 500, y: -500 },
      { x: -500, y: 500 },
      { x: 720, y: 0 },
    ]) {
      const pitch = degrees(travelPitch(velocity, style, 1));
      expect(Math.abs(pitch)).toBeLessThanOrEqual(PITCH_LIMIT_DEGREES[style] + 1e-9);
      expect(PITCH_LIMIT_DEGREES[style]).toBeLessThanOrEqual(45);
    }
    expect(travelPitch({ x: 14, y: -14 }, style, 1)).toBeCloseTo(0, 9);
  });

  it("points a walker along its climb or dive, whichever way it goes", () => {
    expect(degrees(travelPitch({ x: 300, y: -100 }, "cat", 1))).toBeCloseTo(degrees(Math.atan2(1, 3)), 6);
    expect(degrees(travelPitch({ x: -300, y: 100 }, "cat", 1))).toBeCloseTo(-degrees(Math.atan2(1, 3)), 6);
    expect(degrees(travelPitch({ x: 0, y: -400 }, "cat", 1))).toBeCloseTo(32, 6);
  });

  it("mirrors the tip with the facing and levels it seen from the front", () => {
    const tip = (30 * Math.PI) / 180;
    // A point ahead of the pivot goes up when facing that way, on either side.
    const rise = (facing: number) => {
      const [, b, , d, , f] = pitchTransform("cat", "cat", tip, facing);
      const ahead = { x: 15 + 10 * Math.sign(facing || 1), y: 17 };
      return ahead.y - (b * ahead.x + d * ahead.y + f);
    };
    expect(rise(1)).toBeGreaterThan(3);
    expect(rise(-1)).toBeGreaterThan(3);
    expect(Math.abs(rise(0))).toBeLessThan(1e-9);
    const level = pitchTransform("cat", "cat", 0, 1).map((value) => value + 0);
    expect(level).toEqual([1, 0, 0, 1, 0, 0]);
  });
});
