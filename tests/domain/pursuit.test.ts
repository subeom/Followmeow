import { describe, expect, it } from "vitest";
import {
  advancePursuit,
  initialPursuitState,
  type PursuitState,
} from "../../src/domain/pursuit";

describe("Deskflow pursuit parity", () => {
  it.each([
    [0.5, 0.48, 2.88],
    [1, 0.96, 5.76],
    [2, 1.92, 11.52],
  ] as const)(
    "moves exactly at the %s speed multiplier",
    (speedMultiplier, walkDistance, runDistance) => {
      const origin = initialPursuitState({ x: 0, y: 0 });
      const walk = advancePursuit(origin, {
        target: { x: 20, y: 0 },
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier,
      });
      const run = advancePursuit(origin, {
        target: { x: 100, y: 0 },
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier,
      });

      expect(walk?.distanceMoved).toBeCloseTo(walkDistance, 9);
      expect(walk?.state.motionState).toBe("walk");
      expect(run?.distanceMoved).toBeCloseTo(runDistance, 9);
      expect(run?.state.motionState).toBe("run");
    },
  );

  it("uses exact distance, target speed, and run hysteresis gates", () => {
    const origin = initialPursuitState({ x: 0, y: 0 });
    expect(
      advancePursuit(origin, {
        target: { x: 47, y: 0 },
        targetSpeed: 259.999,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      })?.state.motionState,
    ).toBe("walk");
    expect(
      advancePursuit(origin, {
        target: { x: 47, y: 0 },
        targetSpeed: 260,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      })?.state.motionState,
    ).toBe("run");
    expect(
      advancePursuit(origin, {
        target: { x: 48, y: 0 },
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      })?.state.motionState,
    ).toBe("run");

    const running: PursuitState = {
      ...origin,
      motionState: "run",
    };
    expect(
      advancePursuit(running, {
        target: { x: 13, y: 0 },
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      })?.state.motionState,
    ).toBe("run");
    expect(
      advancePursuit(running, {
        target: { x: 12, y: 0 },
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      })?.state.motionState,
    ).toBe("walk");
  });

  it("initializes and reduces motion directly at the target", () => {
    const state = initialPursuitState({ x: 0, y: 0 });
    const initialized = advancePursuit(state, {
      target: { x: 1_000, y: -200 },
      targetSpeed: 125_000,
      elapsedMs: 8,
      initialize: true,
      reducedMotion: false,
      speedMultiplier: 1,
    });
    expect(initialized?.state).toMatchObject({
      position: { x: 1_000, y: -200 },
      velocity: { x: 0, y: 0 },
      motionState: "idle",
      initialized: true,
    });
    expect(initialized?.reached).toBe(true);

    const reduced = advancePursuit(initialized!.state, {
      target: { x: -100, y: 50 },
      targetSpeed: 10_000,
      elapsedMs: 16,
      initialize: false,
      reducedMotion: true,
      speedMultiplier: 2,
    });
    expect(reduced?.state.position).toEqual({ x: -100, y: 50 });
    expect(reduced?.state.motionState).toBe("idle");
  });

  it("snaps only the reached sub-distance and settles to idle after 180 ms", () => {
    let state = initialPursuitState({ x: 0, y: 0 });
    for (let index = 0; index < 100; index += 1) {
      const step = advancePursuit(state, {
        target: { x: 10, y: 0 },
        targetSpeed: 40,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      });
      expect(step).not.toBeNull();
      state = step!.state;
      if (step!.reached) {
        break;
      }
      expect(state.position.x).toBeLessThan(10);
    }
    expect(state.position).toEqual({ x: 10, y: 0 });

    state = { ...state, stoppedMs: 0, motionState: "walk" };
    const at179 = advancePursuit(state, {
      target: { x: 10, y: 0 },
      targetSpeed: 0,
      elapsedMs: 179,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
    })!;
    expect(at179.state.motionState).toBe("walk");
    const at180 = advancePursuit(at179.state, {
      target: { x: 10, y: 0 },
      targetSpeed: 0,
      elapsedMs: 1,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
    })!;
    expect(at180.state.motionState).toBe("idle");
  });

  it("caps active elapsed at 8 ms and heading turn at 0.08 rad", () => {
    const turning = initialPursuitState({ x: 0, y: 0 });
    turning.headingRadians = Math.PI;
    const step = advancePursuit(turning, {
      target: { x: 0, y: -100 },
      targetSpeed: 800,
      elapsedMs: 16,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
    });
    expect(step?.distanceMoved).toBeLessThanOrEqual(5.7600001);
    expect(
      Math.abs(
        normalizeAngle(step!.state.headingRadians - Math.PI),
      ),
    ).toBeLessThanOrEqual(0.0800001);
  });

  it("rejects invalid state and elapsed values", () => {
    expect(
      advancePursuit(initialPursuitState({ x: 0, y: 0 }), {
        target: { x: Number.NaN, y: 0 },
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      }),
    ).toBeNull();
    expect(
      advancePursuit(initialPursuitState({ x: 0, y: 0 }), {
        target: { x: 10, y: 0 },
        targetSpeed: -1,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      }),
    ).toBeNull();
  });

  it.each([
    0,
    Math.PI / 4,
    Math.PI / 2,
    (3 * Math.PI) / 4,
    Math.PI,
    (5 * Math.PI) / 4,
    (3 * Math.PI) / 2,
    (7 * Math.PI) / 4,
  ])("preserves deterministic heading at angle %s", (angle) => {
    const state = {
      ...initialPursuitState({ x: 0, y: 0 }),
      headingRadians: angle,
    };
    const step = advancePursuit(state, {
      target: {
        x: Math.cos(angle) * 100,
        y: Math.sin(angle) * 100,
      },
      targetSpeed: 800,
      elapsedMs: 8,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
    });
    expect(
      Math.abs(
        normalizeAngle(step!.state.headingRadians - angle),
      ),
    ).toBeLessThan(1e-9);
  });

  it.each([
    { x: 10, y: 0 },
    { x: -10, y: 0 },
    { x: 0, y: 10 },
    { x: 0, y: -10 },
    { x: 7, y: 7 },
    { x: -7, y: -7 },
  ])("approaches $x,$y monotonically without overshoot", (target) => {
    let state = initialPursuitState({ x: 0, y: 0 });
    let previousDistance = Math.hypot(target.x, target.y);
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const step = advancePursuit(state, {
        target,
        targetSpeed: 20,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      });
      expect(step).not.toBeNull();
      const distance = Math.hypot(
        target.x - step!.state.position.x,
        target.y - step!.state.position.y,
      );
      expect(distance).toBeLessThanOrEqual(previousDistance + 1e-9);
      previousDistance = distance;
      state = step!.state;
      if (step!.reached) {
        break;
      }
    }
    expect(state.position).toEqual(target);
  });
});

function normalizeAngle(value: number): number {
  const full = Math.PI * 2;
  return ((value + Math.PI) % full + full) % full - Math.PI;
}
