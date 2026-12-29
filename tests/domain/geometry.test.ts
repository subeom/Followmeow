import { describe, expect, it } from "vitest";
import {
  clampOverlayOrigin,
  clampOverlayOriginClearOfCursor,
  desiredOverlayOrigin,
  desiredOverlayOriginForPlacement,
  findContainingDisplay,
  planCursorAvoidanceRoute,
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

  it("treats a target that rounds onto the cursor gap edge as clear", () => {
    const plan = planCursorAvoidanceRoute(
      { x: 188, y: 778.5 },
      { x: 189.00000000000003, y: 778.5 },
      { x: 295, y: 825 },
      primary,
      overlaySizeForPercent(150),
      7,
    );
    expect(plan.kind).toBe("direct");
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

  it("routes a side reversal through a collision-free lower waypoint", () => {
    const cursor = { x: 480, y: 400 };
    const size = { width: 33, height: 31 };
    const start = { x: 460, y: 384.5 };
    const target = { x: 487, y: 384.5 };
    const route = planCursorAvoidanceRoute(
      start,
      target,
      cursor,
      primary,
      size,
      7,
    );

    expect(route.kind).toBe("waypoint");
    if (route.kind !== "waypoint") {
      throw new Error("expected waypoint route");
    }
    expect(route.side).toBe("below");
    expect(route.waypoint.y).toBeGreaterThanOrEqual(cursor.y + 7);
    for (let segment = 0; segment < 2; segment += 1) {
      let clearedStart = segment === 1;
      for (let index = 0; index <= 100; index += 1) {
        const progress = index / 100;
        const point =
          segment === 0
            ? {
                x:
                  start.x +
                  (route.waypoint.x - start.x) * progress,
                y:
                  start.y +
                  (route.waypoint.y - start.y) * progress,
              }
            : {
                x:
                  route.waypoint.x +
                  (target.x - route.waypoint.x) * progress,
                y:
                  route.waypoint.y +
                  (target.y - route.waypoint.y) * progress,
              };
        const clears =
          point.x >= cursor.x + 7 ||
          point.x + size.width <= cursor.x - 7 ||
          point.y >= cursor.y + 7 ||
          point.y + size.height <= cursor.y - 7;
        clearedStart ||= clears;
        if (clearedStart) {
          expect(clears).toBe(true);
        }
      }
    }
  });

  it("rejects a crossing route when no cursor corridor fits", () => {
    const tiny = {
      id: 5,
      bounds: { x: 0, y: 0, width: 50, height: 50 },
    };
    expect(
      planCursorAvoidanceRoute(
        { x: 7, y: 7 },
        { x: 10, y: 7 },
        { x: 25, y: 25 },
        tiny,
        { width: 33, height: 31 },
        7,
      ),
    ).toEqual({ kind: "unavailable" });
  });

  it("keeps both waypoint segments clear for an initially safe follower", () => {
    const cursor = { x: 500, y: 500 };
    const size = { width: 33, height: 31 };
    const start = { x: 450, y: 500 };
    const target = { x: 507, y: 508 };
    const route = planCursorAvoidanceRoute(
      start,
      target,
      cursor,
      primary,
      size,
      7,
    );

    expect(route.kind).not.toBe("unavailable");
    if (route.kind === "unavailable") {
      throw new Error("expected safe route");
    }
    for (let index = 0; index <= 100; index += 1) {
      const progress = index / 100;
      const points =
        route.kind === "direct"
          ? [
              {
                x: start.x + (target.x - start.x) * progress,
                y: start.y + (target.y - start.y) * progress,
              },
            ]
          : [
              {
                x:
                  start.x +
                  (route.waypoint.x - start.x) * progress,
                y:
                  start.y +
                  (route.waypoint.y - start.y) * progress,
              },
              {
                x:
                  route.waypoint.x +
                  (target.x - route.waypoint.x) * progress,
                y:
                  route.waypoint.y +
                  (target.y - route.waypoint.y) * progress,
              },
            ];
      for (const point of points) {
        expect(
          point.x >= cursor.x + 7 ||
            point.x + size.width <= cursor.x - 7 ||
            point.y >= cursor.y + 7 ||
            point.y + size.height <= cursor.y - 7,
        ).toBe(true);
      }
    }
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

  it("never detours to the monitor edge or spikes vertically around the cursor", () => {
    const size = { width: 33, height: 31 };
    const gap = 7;
    const scenarios = [
      {
        cursor: { x: 194.4, y: 299.9 },
        start: { x: 199.9, y: 255.7 },
        target: { x: 201.4, y: 284.4 },
      },
      {
        cursor: { x: 1171.6, y: 785.6 },
        start: { x: 1178.8, y: 749.0 },
        target: { x: 1131.6, y: 770.1 },
      },
      {
        cursor: { x: 960, y: 500 },
        start: { x: 910, y: 450 },
        target: { x: 975, y: 465 },
      },
      {
        cursor: { x: 200, y: 200 },
        start: { x: 159, y: 217 },
        target: { x: 183.5, y: 161 },
      },
    ];

    for (const { cursor, start, target } of scenarios) {
      const route = planCursorAvoidanceRoute(
        start,
        target,
        cursor,
        primary,
        size,
        gap,
      );
      expect(route.kind).not.toBe("unavailable");
      if (route.kind === "waypoint") {
        const direct = Math.hypot(target.x - start.x, target.y - start.y);
        const chain = [start, ...route.waypoints, target];
        let total = 0;
        for (let i = 0; i < chain.length - 1; i += 1) {
          total += Math.hypot(
            chain[i + 1]!.x - chain[i]!.x,
            chain[i + 1]!.y - chain[i]!.y,
          );
        }
        expect(total).toBeLessThanOrEqual(direct + 110);
        for (const wp of route.waypoints) {
          expect(Math.abs(wp.x - cursor.x)).toBeLessThanOrEqual(80);
          expect(Math.abs(wp.y - cursor.y)).toBeLessThanOrEqual(80);
        }
      }
    }
  });

  it("routes cleanly across a multi-monitor seam when cursor stops near the new display edge", () => {
    const size = { width: 33, height: 31 };
    const route = planCursorAvoidanceRoute(
      { x: -100, y: 484.5 },
      { x: 27, y: 484.5 },
      { x: 20, y: 500 },
      primary,
      size,
      7,
    );
    expect(route.kind).toBe("waypoint");
    if (route.kind === "waypoint") {
      for (const wp of route.waypoints) {
        expect(Math.abs(wp.x - 20)).toBeLessThanOrEqual(80);
        expect(Math.abs(wp.y - 500)).toBeLessThanOrEqual(80);
      }
    }
  });
});
