import { describe, expect, it } from "vitest";
import {
  advanceCatLean,
  advanceFacing,
  facingDirection,
  initialFacingState,
} from "../../src/domain/facing";

describe("Deskflow Cat facing parity", () => {
  it("switches at 50% and compresses to 0.8 through 280 ms", () => {
    const start = advanceFacing(
      initialFacingState(true),
      false,
      0,
      false,
    );
    expect(start.frame).toEqual({
      facesRight: true,
      turning: true,
      horizontalScale: 1,
      progress: 0,
    });

    const middle = advanceFacing(start.state, false, 140, false);
    expect(middle.frame.facesRight).toBe(false);
    expect(middle.frame.turning).toBe(true);
    expect(middle.frame.horizontalScale).toBeCloseTo(0.8, 12);
    expect(middle.frame.progress).toBeCloseTo(0.5, 12);

    const end = advanceFacing(middle.state, false, 280, false);
    expect(end.frame).toEqual({
      facesRight: false,
      turning: false,
      horizontalScale: 1,
      progress: 1,
    });
  });

  it.each([
    [true, -0.25, true],
    [false, 0.25, false],
    [false, 0.250001, true],
    [true, -0.250001, false],
  ] as const)(
    "maps facing %s with movement %s to %s",
    (previous, movement, expected) => {
      expect(facingDirection(previous, movement)).toBe(expected);
    },
  );

  it("finishes immediately in Reduced Motion", () => {
    const step = advanceFacing(
      initialFacingState(true),
      false,
      140,
      true,
    );
    expect(step.state.turning).toBe(false);
    expect(step.frame).toEqual({
      facesRight: false,
      turning: false,
      horizontalScale: 1,
      progress: 1,
    });
  });
});

describe("Deskflow Cat lean parity", () => {
  it("turns toward the AppKit/Y-up cursor at 10 rad/s and caps 8 ms", () => {
    const heading = advanceCatLean(
      0,
      { x: 0, y: 0 },
      { x: 20, y: -100 },
      16,
      true,
      false,
      true,
    );
    expect(Math.abs(heading)).toBeLessThanOrEqual(0.0800001);
  });

  it("uses facing-neutral heading when idle or reduced", () => {
    expect(
      advanceCatLean(
        0.3,
        { x: 0, y: 0 },
        { x: 20, y: 20 },
        8,
        false,
        false,
        true,
      ),
    ).toBeCloseTo(0.22, 9);
    expect(
      advanceCatLean(
        0.3,
        { x: 0, y: 0 },
        { x: 20, y: 20 },
        8,
        true,
        true,
        false,
      ),
    ).toBeCloseTo(-Math.PI, 9);
  });
});
