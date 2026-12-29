import { describe, expect, it } from "vitest";
import {
  CAT_ARTWORK,
  CAT_BODY_COLORS,
  catPathData,
  type CatPathCommand,
} from "../../src/domain/cat-artwork";
import { catGaitSkeleton } from "../../src/domain/cat-gait";

describe("Deskflow Cat artwork", () => {
  it("preserves the v2.0.32 rear idle path contracts", () => {
    expect(CAT_ARTWORK.idleNeutral.near).toHaveLength(29);
    expect(CAT_ARTWORK.idleNeutral.far).toHaveLength(8);
    expect(CAT_ARTWORK.idleNeutral.silhouetteBounds).toEqual({
      x: 2.7,
      y: 3.8,
      width: 19.8,
      height: 17.4,
    });
    expect(CAT_ARTWORK.idleNeutral.languageBounds).toEqual({
      x: 10.5,
      y: 7,
      width: 9,
      height: 8,
    });
    expect(CAT_ARTWORK.idleRise.near).toBe(CAT_ARTWORK.idleNeutral.near);
    expect(CAT_ARTWORK.idleFall.far).toBe(CAT_ARTWORK.idleNeutral.far);
  });

  it("walks in a lateral sequence with two or more paws always planted", () => {
    const planted = (phase: number) =>
      catGaitSkeleton("walk", phase).feet.map((foot) => foot.paw[1] < 5.1);
    for (let step = 0; step < 48; step += 1) {
      expect(planted(step / 48).filter(Boolean).length).toBeGreaterThanOrEqual(2);
    }
    // Feet in order near hind, near front, far hind, far front touch down a
    // quarter cycle apart.
    for (const [index, phase] of [0, 0.25, 0.5, 0.75].entries()) {
      expect(planted(phase - 0.01)[index]).toBe(false);
      expect(planted(phase + 0.01)[index]).toBe(true);
    }
    // A planted paw only moves backwards under the body.
    for (let step = 1; step < 30; step += 1) {
      expect(catGaitSkeleton("walk", step / 48).feet[0].paw[0]).toBeLessThan(
        catGaitSkeleton("walk", (step - 1) / 48).feet[0].paw[0],
      );
    }
  });

  it("gallops with a suspended stretch and a suspended gather", () => {
    const airborne = Array.from({ length: 48 }, (_unused, step) =>
      catGaitSkeleton("run", step / 48),
    ).filter((skeleton) => skeleton.feet.every((foot) => foot.paw[1] > 5.1));
    const hindAheadOfFront = airborne.map(
      (skeleton) => skeleton.feet[0].paw[0] - skeleton.feet[1].paw[0],
    );
    expect(Math.max(...hindAheadOfFront)).toBeGreaterThan(0);
    expect(Math.min(...hindAheadOfFront)).toBeLessThan(-15);
  });

  it("contains only finite topology commands and exact source colors", () => {
    for (const artwork of Object.values(CAT_ARTWORK)) {
      for (const command of [...artwork.near, ...artwork.far]) {
        for (const [key, value] of Object.entries(command)) {
          if (key !== "type") {
            expect(Number.isFinite(value), `${key}: ${value}`).toBe(true);
          }
        }
      }
    }
    expect(CAT_BODY_COLORS).toEqual({
      korean: "#F2F3F5",
      latin: "#A8BAC7",
      edge: "#44505F",
    });
  });

  it("serializes exact source commands as SVG path data", () => {
    const commands = [
      { type: "move", x: 1, y: 2 },
      { type: "line", x: 3, y: 4 },
      {
        type: "cubic",
        x1: 5,
        y1: 6,
        x2: 7,
        y2: 8,
        x: 9,
        y: 10,
      },
      { type: "close" },
    ] satisfies CatPathCommand[];

    expect(catPathData(commands)).toBe(
      "M 1 2 L 3 4 C 5 6 7 8 9 10 Z",
    );
  });
});
