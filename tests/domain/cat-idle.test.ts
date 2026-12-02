import { describe, expect, it } from "vitest";
import {
  IDLE_LOOKBACK_CYCLE_MS,
  advanceCatIdleLookBack,
  advanceCatIdleTail,
  applyCatIdleLookBackPoint,
  applyCatIdleRearTailPoint,
  applyCatIdleTailPoint,
  catIdleTailOffset,
  initialCatIdleLookBackState,
  initialCatIdleTailState,
  type CatIdleTailMotion,
} from "../../src/domain/cat-idle";

describe("Cat idle lookback", () => {
  it("uses the exact v2.0.32 6.2-second phase timeline", () => {
    expect(IDLE_LOOKBACK_CYCLE_MS).toBe(6200);
    const initial = advanceCatIdleLookBack(
      initialCatIdleLookBackState(),
      "idle",
      0,
      false,
    ).state;
    const phaseAt = (nowMs: number) =>
      advanceCatIdleLookBack(initial, "idle", nowMs, false).frame;

    expect(phaseAt(0).phase).toBe("rearHold");
    expect(phaseAt(3999).phase).toBe("rearHold");
    expect(phaseAt(4000).phase).toBe("headTiltLeft");
    expect(phaseAt(4200).phase).toBe("rearHold");
    expect(phaseAt(4350).phase).toBe("headTiltRight");
    expect(phaseAt(4550).phase).toBe("rearHold");
    expect(phaseAt(4750).phase).toBe("turning");
    expect(phaseAt(5200).phase).toBe("glanceHold");
    expect(phaseAt(5700).phase).toBe("returning");
    expect(phaseAt(6199).phase).toBe("returning");
    const wrap = phaseAt(6200);
    expect(wrap.phase).toBe("rearHold");
    expect(wrap.directionRight).toBe(false);
  });

  it("deforms only the rear upper body and tail region", () => {
    const started = advanceCatIdleLookBack(
      initialCatIdleLookBackState(),
      "idle",
      0,
      false,
    ).state;
    const glance = advanceCatIdleLookBack(started, "idle", 5300, false).frame;
    const tail = applyCatIdleLookBackPoint({ x: 5, y: 7 }, glance);
    const head = applyCatIdleLookBackPoint({ x: 15, y: 18 }, glance);
    const paw = applyCatIdleLookBackPoint({ x: 14, y: 6 }, glance);

    expect(tail).toEqual({ x: 5, y: 7 });
    expect(head).not.toEqual({ x: 15, y: 18 });
    expect(paw).toEqual({ x: 14, y: 6 });

    const rearTail = applyCatIdleRearTailPoint(
      { x: 4, y: 5 },
      { ...glance, tailSway: 1 },
    );
    expect(rearTail).not.toEqual({ x: 4, y: 5 });
    expect(
      applyCatIdleRearTailPoint(
        { x: 14, y: 18 },
        { ...glance, tailSway: 1 },
      ),
    ).toEqual({ x: 14, y: 18 });
  });

  it("stops without advancing while moving or reduced", () => {
    const advanced = advanceCatIdleLookBack(
      initialCatIdleLookBackState(),
      "idle",
      5000,
      false,
    ).state;
    const moving = advanceCatIdleLookBack(advanced, "walk", 5100, false);
    const reduced = advanceCatIdleLookBack(advanced, "idle", 5100, true);

    expect(moving.state.running).toBe(false);
    expect(moving.frame.active).toBe(false);
    expect(reduced.state.running).toBe(false);
    expect(reduced.frame.tailActive).toBe(false);
  });
});

describe("Cat idle tail scheduler", () => {
  it("selects all five motions once per deterministic bag", () => {
    let state = initialCatIdleTailState(123456789);
    let nowMs = 0;
    const motions: CatIdleTailMotion[] = [];
    let step = advanceCatIdleTail(state, "idle", nowMs, false);
    for (let index = 0; index < 5; index += 1) {
      motions.push(step.frame.motion);
      state = step.state;
      nowMs = state.startedAtMs + catIdleTailDuration(step.frame.motion);
      step = advanceCatIdleTail(state, "idle", nowMs, false);
    }

    expect(new Set(motions)).toEqual(
      new Set([
        "relaxedSway",
        "tipFlick",
        "curlUnfurl",
        "lazySweep",
        "questionLift",
      ]),
    );
    expect(motions.slice(1).every((motion, index) => motion !== motions[index]))
      .toBe(true);
  });

  it("returns exact rest at endpoints and distinct finite middle offsets", () => {
    for (const motion of [
      "relaxedSway",
      "tipFlick",
      "curlUnfurl",
      "lazySweep",
      "questionLift",
    ] as const) {
      expect(catIdleTailOffset(motion, 0)).toEqual({ x: 0, y: 0 });
      expect(catIdleTailOffset(motion, 1)).toEqual({ x: 0, y: 0 });
      const middle = catIdleTailOffset(motion, 0.5);
      expect(Number.isFinite(middle.x)).toBe(true);
      expect(Number.isFinite(middle.y)).toBe(true);
      expect(Math.abs(middle.x)).toBeLessThanOrEqual(1.6);
      expect(Math.abs(middle.y)).toBeLessThanOrEqual(2.6);
    }

    const values = new Set(
      ([
        "relaxedSway",
        "tipFlick",
        "curlUnfurl",
        "lazySweep",
        "questionLift",
      ] as const).map((motion) => JSON.stringify(catIdleTailOffset(motion, 0.5))),
    );
    expect(values.size).toBe(5);
  });

  it("preserves scheduler state through movement and reduced motion", () => {
    const state = advanceCatIdleTail(
      initialCatIdleTailState(9),
      "idle",
      100,
      false,
    ).state;
    const moving = advanceCatIdleTail(state, "run", 500, false);
    const reduced = advanceCatIdleTail(state, "idle", 500, true);

    expect(moving.frame.active).toBe(false);
    expect(reduced.frame.active).toBe(false);
    expect(moving.state.seed).toBe(state.seed);
    expect(reduced.state.remainingMask).toBe(state.remainingMask);
  });

  it("warps only distal tail points", () => {
    const frame = {
      motion: "questionLift" as const,
      progress: 0.5,
      active: true,
    };
    expect(applyCatIdleTailPoint({ x: 12.4, y: 6 }, frame)).toEqual({
      x: 12.4,
      y: 6,
    });
    expect(applyCatIdleTailPoint({ x: 5, y: 6 }, frame)).not.toEqual({
      x: 5,
      y: 6,
    });
  });
});

function catIdleTailDuration(motion: CatIdleTailMotion): number {
  return {
    relaxedSway: 2400,
    tipFlick: 1800,
    curlUnfurl: 2800,
    lazySweep: 3200,
    questionLift: 2400,
  }[motion];
}
