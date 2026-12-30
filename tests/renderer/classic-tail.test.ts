import { describe, expect, it } from "vitest";

import type { RenderFrame } from "../../src/domain/types";
import { ClassicTail } from "../../src/renderer/classic-tail";
import { toViewModel } from "../../src/renderer/view-model";
import { REST_CAT_FRAME } from "../helpers/cat-frame";

// Walking frames every 16 ms, moving at the given speed in px per second.
function walk(i: number, speed: number): RenderFrame {
  return {
    kind: "show",
    sequence: i + 1,
    observedAtMs: i * 16,
    bounds: { x: 200 + (speed * i * 16) / 1000, y: 300, width: 66, height: 62 },
    catSizePercent: 100,
    opacityPercent: 100,
    motion: "walk",
    facesRight: true,
    glyph: "A",
    phaseMs: 0,
    cat: REST_CAT_FRAME,
  };
}

describe("classic Cat tail", () => {
  it("trails behind a start and draws a live curve", () => {
    const tail = new ClassicTail();
    for (let i = 0; i < 40; i += 1) tail.update(walk(i, 0), i * 16);
    let pose = tail.update(walk(40, 0), 40 * 16)!;
    for (let i = 41; i < 52; i += 1) pose = tail.update(walk(i, i < 41 ? 0 : 300), i * 16)!;
    // Speeding up, the tip lags back.
    expect(pose.tail.lift.at(-1)!).toBeLessThan(-0.05);
    const live = toViewModel(walk(51, 300), pose);
    expect(live.movingNearPath).not.toBe(toViewModel(walk(51, 300)).movingNearPath);
  });

  it("is only for the classic Cat in motion", () => {
    const tail = new ClassicTail();
    expect(tail.update({ ...walk(0, 0), artStyle: "photo" } as RenderFrame, 0)).toBeUndefined();
    expect(tail.update({ kind: "hide", sequence: 2, observedAtMs: 16, reason: "disabled" }, 16)).toBeUndefined();
    expect(
      tail.update({ ...walk(2, 0), cat: { ...REST_CAT_FRAME, reducedMotion: true } } as RenderFrame, 32),
    ).toBeUndefined();
  });
});
