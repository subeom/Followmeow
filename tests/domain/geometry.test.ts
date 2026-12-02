import { describe, expect, it } from "vitest";
import {
  clampOverlayOrigin,
  clampOverlayOriginClearOfCursor,
  desiredOverlayOrigin,
  desiredOverlayOriginForPlacement,
  findContainingDisplay,
  selectTurnArcCorridor,
} from "../../src/domain/geometry";
import {
  OVERLAY_SIZE,
  overlaySizeForPercent,
  type DisplaySnapshot,
} from "../../src/domain/types";

const left: DisplaySnapshot = {
  id: 2,
  bounds: { x: -1920, y: 0, width: 1920, height: 1080 },
};
const primary: DisplaySnapshot = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
};

describe("display geometry", () => {
  it("finds a negative-origin display and preserves snapshot order at an edge", () => {
    expect(findContainingDisplay([left, primary], { x: -100, y: 500 })?.id).toBe(2);
    expect(findContainingDisplay([left, primary], { x: 0, y: 500 })?.id).toBe(2);
    expect(findContainingDisplay([primary], { x: 2000, y: 500 })).toBeNull();
  });

  it("places the leading edge 7 DIP behind a right-facing cursor", () => {
    expect(desiredOverlayOrigin({ x: 1000, y: 500 }, { x: 1, y: 0 })).toEqual({
      x: 927,
      y: 469,
    });
  });

  it("derives preset overlay sizes and uses the selected cursor gap", () => {
    expect(OVERLAY_SIZE).toEqual({ width: 66, height: 62 });
    expect(overlaySizeForPercent(50)).toEqual({ width: 33, height: 31 });
    expect(overlaySizeForPercent(75)).toEqual({ width: 50, height: 47 });
    expect(overlaySizeForPercent(100)).toEqual({ width: 66, height: 62 });
    expect(overlaySizeForPercent(150)).toEqual({ width: 99, height: 93 });
    expect(
      desiredOverlayOrigin(
        { x: 1000, y: 500 },
        { x: 1, y: 0 },
        { width: 216, height: 144 },
        48,
      ),
    ).toEqual({
      x: 736,
      y: 428,
    });

  });

  it.each([
    ["topLeft", { x: 822, y: 370 }],
    ["topRight", { x: 1034, y: 370 }],
    ["bottomLeft", { x: 822, y: 534 }],
    ["bottomRight", { x: 1034, y: 534 }],
  ] as const)("places the cat in the %s cursor quadrant", (placement, expected) => {
    expect(
      desiredOverlayOriginForPlacement(
        { x: 1000, y: 500 },
        { x: 1, y: 0 },
        { width: 144, height: 96 },
        34,
        placement,
      ),
    ).toEqual(expected);
  });

  it("mirrors the follower position for a left-facing cursor", () => {
    expect(desiredOverlayOrigin({ x: 1000, y: 500 }, { x: -1, y: 0 })).toEqual({
      x: 1007,
      y: 469,
    });
  });

  it("clamps every edge within the display plus 7 DIP", () => {
    expect(clampOverlayOrigin({ x: -2000, y: -10 }, left)).toEqual({
      x: -1913,
      y: 7,
    });
    expect(clampOverlayOrigin({ x: 1900, y: 1100 }, primary)).toEqual({
      x: 1847,
      y: 1011,
    });
  });

  it("clamps every selected Cat size inside the display and clear of the cursor", () => {
    for (const percent of [50, 75, 100, 125, 150] as const) {
      const size = overlaySizeForPercent(percent);
      const clamped = clampOverlayOrigin(
        { x: 2_000, y: 1_200 },
        primary,
        size,
      );
      expect(clamped).toEqual({
        x: primary.bounds.width - 7 - size.width,
        y: primary.bounds.height - 7 - size.height,
      });

      const clear = clampOverlayOriginClearOfCursor(
        clamped!,
        { x: 1_900, y: 900 },
        primary,
        size,
        48,
      );
      expect(clear).not.toBeNull();
      expect(
        clear!.x >= 1_948 || clear!.x + size.width <= 1_852,
      ).toBe(true);
    }
  });

  it("keeps fixed bottom placement on a separate vertical side at top edge", () => {
    const placed = clampOverlayOriginClearOfCursor(
      { x: 20, y: 8 },
      { x: 20, y: 8 },
      primary,
      { width: 144, height: 96 },
      34,
      "bottomLeft",
    );
    expect(placed).toEqual({ x: 7, y: 42 });
  });

  it("rejects a non-finite origin or a display smaller than the overlay", () => {
    expect(() =>
      desiredOverlayOrigin({ x: Number.POSITIVE_INFINITY, y: 0 }, { x: 1, y: 0 }),
    ).toThrow(RangeError);
    expect(clampOverlayOrigin({ x: Number.NaN, y: 0 }, primary)).toBeNull();
    expect(
      clampOverlayOrigin(
        { x: 0, y: 0 },
        { id: 3, bounds: { x: 0, y: 0, width: 70, height: 70 } },
      ),
    ).toBeNull();
  });

  it("chooses the opposite clamped side rather than containing the cursor", () => {
    expect(
      clampOverlayOriginClearOfCursor(
        { x: 8, y: 352 },
        { x: 20, y: 400 },
        primary,
      ),
    ).toEqual({ x: 27, y: 352 });
  });

  it("keeps a requested vertical turn corridor when 2D clearance is allowed", () => {
    expect(
      clampOverlayOriginClearOfCursor(
        { x: 950, y: 270 },
        { x: 1_000, y: 400 },
        primary,
        { width: 144, height: 96 },
        34,
        "auto",
        true,
      ),
    ).toEqual({ x: 950, y: 270 });
  });

  it("chooses the display side with more safe vertical turn room", () => {
    const size = { width: 144, height: 96 };
    expect(
      selectTurnArcCorridor({ x: 1_000, y: 400 }, primary, size, 34),
    ).toBe("below");
    expect(
      selectTurnArcCorridor({ x: 1_000, y: 900 }, primary, size, 34),
    ).toBe("above");
    expect(
      selectTurnArcCorridor(
        { x: 80, y: 48 },
        { id: 4, bounds: { x: 0, y: 0, width: 160, height: 112 } },
        size,
        34,
      ),
    ).toBeNull();
  });

  it("hides when the display has no collision-free side", () => {
    expect(
      clampOverlayOriginClearOfCursor(
        { x: 8, y: 8 },
        { x: 80, y: 48 },
        {
          id: 4,
          bounds: { x: 0, y: 0, width: 90, height: 70 },
        },
      ),
    ).toBeNull();
  });
});
