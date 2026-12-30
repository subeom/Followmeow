import { describe, expect, it } from "vitest";

import {
  tailCarriage,
  TailMotion,
  tailPoints,
  TAIL_NODES,
  type TailDrive,
  type TailSway,
} from "../../src/domain/tail-motion";

const STILL: TailDrive = {
  forward: 0,
  rise: 0,
  pitch: 0,
  facing: 1,
  phase: 0,
  moveWeight: 0,
  runWeight: 0,
  timeSec: 0,
  sit: 0,
};

// Runs the drive at 60 Hz and returns every sway.
function run(motion: TailMotion, seconds: number, drive: (t: number) => Partial<TailDrive>): TailSway[] {
  const out: TailSway[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i += 1) {
    const t = i / 60;
    out.push(motion.step({ ...STILL, ...drive(t) }, 1 / 60));
  }
  return out;
}

const tip = (sway: TailSway): number => sway.lift[TAIL_NODES - 1]!;

describe("tail motion", () => {
  it("is carried relaxed and curved: low at the rump, up, the tip curled over", () => {
    for (const weights of [
      { moveWeight: 0, runWeight: 0 },
      { moveWeight: 1, runWeight: 0 },
    ]) {
      const lifts = [0.05, 0.25, 0.45, 0.65, 0.85, 0.95].map(
        (s) => tailCarriage({ ...weights, startledAgo: 99 }, s).lift,
      );
      expect(lifts[0]).toBeLessThan(0.2);
      lifts.slice(1).forEach((lift, i) => expect(lift).toBeGreaterThan(lifts[i]!));
      expect(lifts.at(-1)).toBeGreaterThan(Math.PI / 2);
    }
    // Running, it streams out behind instead of curling over.
    const run = tailCarriage({ moveWeight: 1, runWeight: 1, startledAgo: 99 }, 0.95).lift;
    expect(run).toBeLessThan(Math.PI / 2 - 0.2);
  });

  it("lags back as the body speeds up, swings forward as it brakes, and settles", () => {
    const motion = new TailMotion();
    run(motion, 1, () => ({}));
    const speeding = run(motion, 0.2, (t) => ({ forward: 300 * t }));
    expect(tip(speeding.at(-1)!)).toBeLessThan(-0.15);
    // The tip lags further than the base.
    const last = speeding.at(-1)!;
    expect(Math.abs(last.lift[TAIL_NODES - 1]!)).toBeGreaterThan(Math.abs(last.lift[0]!) + 0.05);
    run(motion, 1, () => ({ forward: 45 }));
    const braking = run(motion, 0.3, (t) => ({ forward: Math.max(0, 45 - 300 * t) }));
    expect(Math.max(...braking.map(tip))).toBeGreaterThan(0.15);
    const settled = run(motion, 2.5, () => ({}));
    expect(Math.abs(tip(settled.at(-1)!))).toBeLessThan(0.1);
  });

  it("swings sideways behind a turn and keeps its direction as the body tips", () => {
    const turning = new TailMotion();
    run(turning, 1, () => ({}));
    const turn = run(turning, 0.35, (t) => ({ facing: Math.max(-1, 1 - t * 8) }));
    expect(Math.max(...turn.map((s) => Math.abs(s.swing[TAIL_NODES - 1]!)))).toBeGreaterThan(0.25);

    const tipping = new TailMotion();
    run(tipping, 1, () => ({}));
    const up = run(tipping, 0.2, (t) => ({ pitch: Math.min(0.5, t * 4) }));
    expect(tip(up.at(-1)!)).toBeGreaterThan(0.1);
  });

  it("stays bounded under jolting input and ignores the first sample's speed", () => {
    const motion = new TailMotion();
    const first = motion.step({ ...STILL, forward: 500 }, 1 / 60);
    expect(Math.abs(tip(first))).toBeLessThan(0.05);
    for (const sway of run(motion, 3, (t) => ({
      forward: Math.sin(t * 23) * 900,
      rise: Math.cos(t * 17) * 900,
      facing: Math.sign(Math.sin(t * 9)),
      pitch: Math.sin(t * 31),
    }))) {
      for (const angle of [...sway.lift, ...sway.swing]) {
        expect(Number.isFinite(angle)).toBe(true);
        expect(Math.abs(angle)).toBeLessThanOrEqual(1.2);
      }
    }
  });

  it("lays the tail out from its base as a chain of the given segments", () => {
    const points = tailPoints([10, 18, 1], [2, 2, 2], () => ({ lift: 0, swing: 0 }));
    expect(points.at(-1)).toEqual([4, 18, 1]);
    const up = tailPoints([10, 18, 0], [2, 2, 2], () => ({ lift: Math.PI / 2, swing: 0 }));
    expect(up.at(-1)![1]).toBeCloseTo(12);
    const side = tailPoints([10, 18, 0], [2], () => ({ lift: 0, swing: Math.PI / 2 }));
    expect(side.at(-1)![2]).toBeCloseTo(2);
  });
});
