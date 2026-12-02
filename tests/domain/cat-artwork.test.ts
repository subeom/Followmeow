import { describe, expect, it } from "vitest";
import {
  CAT_ARTWORK,
  CAT_BODY_COLORS,
  catPathData,
  type CatPathCommand,
} from "../../src/domain/cat-artwork";

describe("Deskflow Cat artwork", () => {
  it("preserves the v2.0.32 rear idle and moving path contracts", () => {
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
    expect(CAT_ARTWORK.walkReach.near).toHaveLength(48);
    expect(CAT_ARTWORK.walkReach.far).toHaveLength(21);
    expect(CAT_ARTWORK.runCoil.near).toHaveLength(45);
    expect(CAT_ARTWORK.runAir.near).toHaveLength(46);
    expect(CAT_ARTWORK.runLand.near).toHaveLength(45);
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
