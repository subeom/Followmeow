import { describe, expect, it } from "vitest";
import {
  advancePursuit,
  initialPursuitState,
  PURSUIT_BRAKING,
  type PursuitOptions,
  type PursuitState,
} from "../../src/domain/pursuit";

// Drives toward a fixed target in 8 ms steps until at rest, recording speed.
function drive(
  target: { x: number; y: number },
  options: Partial<PursuitOptions> = {},
  from: PursuitState = initialPursuitState({ x: 0, y: 0 }),
) {
  let state = from;
  const track: { ms: number; speed: number; x: number; motion: string }[] = [];
  for (let step = 1; step <= 500; step += 1) {
    const next = advancePursuit(state, {
      target,
      targetSpeed: 0,
      elapsedMs: 8,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
      ...options,
    })!;
    state = next.state;
    track.push({ ms: step * 8, speed: next.speed, x: state.position.x, motion: state.motionState });
    if (state.motionState === "idle") break;
  }
  return { state, track };
}

describe("pursuit momentum", () => {
  it.each([0.25, 1, 2])(
    "gets up to speed over the same short time at %s follow speed",
    (speedMultiplier) => {
      const run = drive({ x: 100_000, y: 0 }, { speedMultiplier }).track;
      const top = 720 * speedMultiplier;
      const at = (share: number) => run.find((s) => s.speed >= share * top)!.ms;
      // Half speed in about 0.2 s, full speed in about 0.3 s.
      expect(at(0.5)).toBeGreaterThan(150);
      expect(at(0.5)).toBeLessThan(230);
      expect(at(0.99)).toBeGreaterThan(260);
      expect(at(0.99)).toBeLessThan(340);
      // It sets off walking and breaks into a run.
      expect(run[0]!.motion).toBe("walk");
      expect(run.find((s) => s.motion === "run")!.speed).toBeGreaterThanOrEqual(200 * speedMultiplier);
      expect(run.find((s) => s.ms === 400)!.motion).toBe("run");
    },
  );

  it("brakes smoothly into an exact stop without overshooting", () => {
    const { state, track } = drive({ x: 600, y: 0 });
    expect(state.position).toEqual({ x: 600, y: 0 });
    expect(state.motionState).toBe("idle");
    for (let i = 1; i < track.length; i += 1) {
      expect(track[i]!.x).toBeGreaterThanOrEqual(track[i - 1]!.x);
      expect(track[i]!.x).toBeLessThanOrEqual(600);
      // Once braking, never harder than the braking rate (a step is 8 ms).
      if (track[i]!.speed > 0) {
        expect(track[i - 1]!.speed - track[i]!.speed).toBeLessThanOrEqual(PURSUIT_BRAKING * 0.008 + 1e-9);
      }
    }
    const peak = Math.max(...track.map((s) => s.speed));
    const lastFast = track.findLast((s) => s.speed >= 0.9 * peak)!.ms;
    const still = track.findLast((s) => s.speed > 8)!.ms;
    expect(still - lastFast).toBeGreaterThan(350);
    expect(still - lastFast).toBeLessThan(700);
    // The gait walks out before it stops.
    expect(track.findLast((s) => s.motion === "run")!.speed).toBeGreaterThanOrEqual(150);
    expect(track.at(-2)!.motion).toBe("walk");
  });

  it("slows for a route corner and keeps going through it", () => {
    const corner = { x: 300, y: 0 };
    let state = initialPursuitState({ x: 0, y: 0 });
    let speedAtCorner = 0;
    for (let step = 0; step < 200; step += 1) {
      const next = advancePursuit(state, {
        target: corner,
        targetSpeed: 0,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
        onward: 300,
      })!;
      state = next.state;
      if (next.reached) {
        speedAtCorner = next.speed;
        break;
      }
    }
    expect(speedAtCorner).toBeGreaterThan(200);
    expect(speedAtCorner).toBeLessThan(400);
  });

  it("bolts clear at full speed when the cursor is on it, keeping no momentum it cannot brake", () => {
    const step = advancePursuit(initialPursuitState({ x: 0, y: 0 }), {
      target: { x: 20, y: 0 },
      targetSpeed: 0,
      elapsedMs: 8,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
      flee: true,
    })!;
    expect(step.distanceMoved).toBeCloseTo(5.76, 9);
    expect(step.speed).toBeLessThan(200);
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

  it("uses exact distance, target speed, and hysteresis to engage the run speed", () => {
    const origin = initialPursuitState({ x: 0, y: 0 });
    const sprints = (state: PursuitState, x: number, targetSpeed: number) =>
      advancePursuit(state, {
        target: { x, y: 0 },
        targetSpeed,
        elapsedMs: 8,
        initialize: false,
        reducedMotion: false,
        speedMultiplier: 1,
      })?.state.sprinting;
    expect(sprints(origin, 47, 259.999)).toBe(false);
    expect(sprints(origin, 47, 260)).toBe(true);
    expect(sprints(origin, 48, 0)).toBe(true);
    const running: PursuitState = { ...origin, sprinting: true };
    expect(sprints(running, 13, 0)).toBe(true);
    expect(sprints(running, 12, 0)).toBe(false);
  });

  it("snaps only the reached sub-distance and settles to idle after 100 ms", () => {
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
    const at99 = advancePursuit(state, {
      target: { x: 10, y: 0 },
      targetSpeed: 0,
      elapsedMs: 99,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
    })!;
    expect(at99.state.motionState).toBe("walk");
    const at100 = advancePursuit(at99.state, {
      target: { x: 10, y: 0 },
      targetSpeed: 0,
      elapsedMs: 1,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: 1,
    })!;
    expect(at100.state.motionState).toBe("idle");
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
