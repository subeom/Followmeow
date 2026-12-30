import { describe, expect, it } from "vitest";

import { FUR_SAMPLES, FurMotion, sampleFur, type FurDrive, type FurSway } from "../../src/domain/fur-motion";
import { STILL_TAIL } from "../../src/domain/tail-motion";

const STILL: FurDrive = {
  velocity: 0,
  rise: 0,
  pitch: 0,
  facing: 1,
  phase: 0,
  moveWeight: 0,
  runWeight: 0,
  timeSec: 0,
  sit: 0,
  tail: STILL_TAIL,
};

function run(motion: FurMotion, seconds: number, drive: (t: number) => Partial<FurDrive>): FurSway[] {
  const out: FurSway[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i += 1) {
    const t = i / 60;
    out.push(motion.step({ ...STILL, timeSec: t, ...drive(t) }, 1 / 60));
  }
  return out;
}

const lean = (sway: FurSway): number => sway.trail[0]![0];

describe("fur motion", () => {
  it("streams back at a run, swings on past as it stops, and settles", () => {
    const motion = new FurMotion();
    run(motion, 1, () => ({}));
    const running = run(motion, 1.2, (t) => ({ velocity: Math.min(300, 1500 * t), moveWeight: 1, runWeight: 1 }));
    expect(lean(running.at(-1)!)).toBeLessThan(-0.6);
    // The follow controller brakes about this gently.
    const stopping = run(motion, 0.8, (t) => ({ velocity: Math.max(0, 300 - 500 * t) }));
    expect(Math.max(...stopping.map(lean))).toBeGreaterThan(0.25);
    const settled = run(motion, 2, () => ({}));
    expect(Math.abs(lean(settled.at(-1)!))).toBeLessThan(0.15);
  });

  it("runs as a wave from head to tail: older motion further back", () => {
    const motion = new FurMotion();
    run(motion, 1, () => ({}));
    const sway = run(motion, 0.15, () => ({ velocity: 300 })).at(-1)!;
    expect(sway.trail).toHaveLength(FUR_SAMPLES);
    // The head has answered more than the tail so far.
    expect(sampleFur(sway, 0)[0]).toBeLessThan(sampleFur(sway, 1)[0] - 0.2);
  });

  it("stirs smoothly at rest without jitter", () => {
    const motion = new FurMotion();
    const frames = run(motion, 4, () => ({}));
    for (let i = 61; i < frames.length; i += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const step = frames[i]!.trail[0]![axis]! - frames[i - 1]!.trail[0]![axis]!;
        expect(Math.abs(step)).toBeLessThan(0.03);
      }
    }
    const sideways = frames.slice(60).map((sway) => sway.trail[0]![2]);
    expect(Math.max(...sideways) - Math.min(...sideways)).toBeGreaterThan(0.2);
  });

  it("stays put in the world as the body turns round, without a jump", () => {
    const motion = new FurMotion();
    run(motion, 1, () => ({ velocity: 300, moveWeight: 1, runWeight: 1 }));
    // Still moving right as the body swings round to face left.
    const turning = run(motion, 0.3, (t) => ({ velocity: 300, moveWeight: 1, runWeight: 1, facing: 1 - (t / 0.3) * 2 }));
    for (let i = 1; i < turning.length; i += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        expect(Math.abs(turning[i]!.trail[0]![axis]! - turning[i - 1]!.trail[0]![axis]!)).toBeLessThan(0.45);
      }
    }
    // Facing away from its travel, the coat now trails toward the head.
    expect(lean(turning.at(-1)!)).toBeGreaterThan(0.6);
  });

  it("trails turns and a swinging tail, stays bounded, and ignores the first speed", () => {
    const motion = new FurMotion();
    const first = motion.step({ ...STILL, velocity: 600 }, 1 / 60);
    expect(Math.abs(lean(first))).toBeLessThan(0.1);
    const turning = run(motion, 0.3, (t) => ({ facing: Math.max(-1, 1 - t * 8) }));
    expect(Math.max(...turning.map((s) => Math.abs(s.trail[0]![2])))).toBeGreaterThan(0.2);
    const lifting = run(motion, 0.2, (t) => ({ tail: { lift: new Array(6).fill(t * 4), swing: STILL_TAIL.swing } }));
    expect(lifting.at(-1)!.tail[1]).toBeLessThan(-0.2);
    for (const sway of run(motion, 3, (t) => ({
      velocity: Math.sin(t * 31) * 2000,
      rise: Math.cos(t * 13) * 2000,
      facing: Math.sign(Math.sin(t * 7)),
      pitch: Math.sin(t * 29),
    }))) {
      for (const value of [...sway.trail.flat(), ...sway.tail]) {
        expect(Math.abs(value)).toBeLessThanOrEqual(1.4);
      }
    }
  });
});
