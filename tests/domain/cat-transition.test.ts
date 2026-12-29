import { describe, expect, it } from "vitest";
import {
  CAT_TRANSITION_REVIEW_PROGRESS,
  CAT_TRANSITION_DURATION_MS,
  advanceCatTransition,
  applyCatTransitionMicroOffset,
  applyCatTransitionPoint,
  catTransitionMicroFrameForProgress,
  initialCatTransitionState,
  type CatTransitionMicroFrame,
} from "../../src/domain/cat-transition";

const emptyMicro: CatTransitionMicroFrame = {
  canonicalProgress: 0,
  localProgress: 0,
  pawHaunch: 0,
  upperTurn: 0,
  headAlign: 0,
  quarter: 0,
  subphase: 0,
  active: false,
};

describe("Cat pose transition", () => {
  it("locks the exact 320 ms 14-sample review sequence", () => {
    expect(CAT_TRANSITION_DURATION_MS).toBe(320);
    expect(CAT_TRANSITION_REVIEW_PROGRESS).toEqual([
      0,
      6.25,
      12.5,
      18.75,
      25,
      31.25,
      37.5,
      43.75,
      50,
      56.25,
      62.5,
      68.75,
      75,
      100,
    ]);

    const boundaryIndices = [0, 4, 8, 13];
    const boundaryFrames = boundaryIndices.map((index) =>
      catTransitionMicroFrameForProgress(
        CAT_TRANSITION_REVIEW_PROGRESS[index] / 100,
        true,
        emptyMicro,
      ),
    );
    for (const frame of boundaryFrames) {
      expect(frame.pawHaunch).toBe(0);
      expect(frame.upperTurn).toBe(0);
      expect(frame.headAlign).toBe(0);
      expect(frame.active).toBe(false);
    }

    const firstThreeQuarters = CAT_TRANSITION_REVIEW_PROGRESS
      .filter((progress) => progress > 0 && progress < 75)
      .map((progress) =>
        catTransitionMicroFrameForProgress(
          progress / 100,
          true,
          emptyMicro,
        ),
      );
    expect(
      new Set(
        firstThreeQuarters
          .filter((frame) => frame.active)
          .map((frame) => frame.subphase),
      ),
    )
      .toEqual(new Set([1, 2, 3]));
    expect(firstThreeQuarters.filter((frame) => frame.active)).toHaveLength(9);
    for (const frame of [
      catTransitionMicroFrameForProgress(0.8, true, emptyMicro),
      catTransitionMicroFrameForProgress(1, true, emptyMicro),
    ]) {
      expect(frame.active).toBe(false);
      expect(frame.pawHaunch).toBe(0);
      expect(frame.upperTurn).toBe(0);
      expect(frame.headAlign).toBe(0);
    }
  });

  it("advances to exact endpoints and starts a reversal from the current micro frame", () => {
    const idle = advanceCatTransition(
      initialCatTransitionState(),
      "idle",
      0,
      0,
      false,
    ).state;
    const start = advanceCatTransition(idle, "walk", 0.2, 0, false);
    expect(start.frame).toMatchObject({
      active: true,
      progress: 0,
      idleWeight: 1,
      targetIdle: false,
      movingState: "walk",
    });

    const movingAt160 = advanceCatTransition(
      start.state,
      "walk",
      0.25,
      160,
      false,
    );
    expect(movingAt160.frame.progress).toBeCloseTo(0.5, 10);
    expect(movingAt160.frame.idleWeight).toBeCloseTo(0.5, 10);

    const reverse = advanceCatTransition(
      movingAt160.state,
      "idle",
      0.25,
      160,
      false,
    );
    expect(reverse.frame.progress).toBe(0);
    expect(reverse.frame.micro).toEqual(movingAt160.frame.micro);

    const settled = advanceCatTransition(
      start.state,
      "walk",
      0.5,
      320,
      false,
    );
    expect(settled.frame).toMatchObject({
      active: false,
      progress: 1,
      idleWeight: 0,
      targetIdle: false,
    });
  });

  it("keeps the gait turning while a walk stands up from a full sit", () => {
    const idle = advanceCatTransition(
      initialCatTransitionState(),
      "idle",
      0,
      0,
      false,
    ).state;
    const start = advanceCatTransition(idle, "walk", 0.2, 0, false);
    const standing = advanceCatTransition(start.state, "walk", 0.4, 100, false);

    expect(standing.frame).toMatchObject({ active: true, movingPhase: 0.4 });
  });

  it("preserves the outgoing moving gait pose through a reversal", () => {
    const moving = advanceCatTransition(
      initialCatTransitionState(),
      "walk",
      0.7467,
      0,
      false,
    ).state;
    const towardIdle = advanceCatTransition(
      moving,
      "idle",
      0.8,
      0,
      false,
    );
    const reverse = advanceCatTransition(
      towardIdle.state,
      "run",
      0.2,
      160,
      false,
    );

    expect(reverse.frame).toMatchObject({
      movingState: "walk",
      movingPhase: 0.7467,
      active: true,
      targetIdle: false,
    });
    const settled = advanceCatTransition(
      reverse.state,
      "run",
      0.2,
      480,
      false,
    );
    expect(settled.frame).toMatchObject({
      movingState: "walk",
      movingPhase: 0.7467,
      active: false,
    });
    const nextStable = advanceCatTransition(
      settled.state,
      "run",
      0.2,
      496,
      false,
    );
    expect(nextStable.frame).toMatchObject({
      movingState: "run",
      movingPhase: 0.2,
      active: false,
    });
  });

  it("forces exact endpoints and zero micro motion in reduced motion", () => {
    const reducedIdle = advanceCatTransition(
      initialCatTransitionState(),
      "idle",
      0,
      10,
      true,
    );
    expect(reducedIdle.frame).toMatchObject({
      active: false,
      idleWeight: 1,
      targetIdle: true,
    });
    expect(reducedIdle.frame.micro).toMatchObject({
      canonicalProgress: 1,
      pawHaunch: 0,
      upperTurn: 0,
      headAlign: 0,
      active: false,
    });

    const reducedMoving = advanceCatTransition(
      reducedIdle.state,
      "run",
      0.8,
      20,
      true,
    );
    expect(reducedMoving.frame).toMatchObject({
      active: false,
      idleWeight: 0,
      targetIdle: false,
      movingState: "run",
    });
    expect(reducedMoving.frame.micro).toEqual(emptyMicro);
  });

  it("applies bounded regional micro offsets and exact endpoint transforms", () => {
    const micro = catTransitionMicroFrameForProgress(
      0.375,
      true,
      emptyMicro,
    );
    const pose = {
      torsoBounds: { x: 9, y: 6, width: 12, height: 10 },
      headBounds: { x: 18, y: 7, width: 7, height: 10 },
      frontPawBounds: { x: 20, y: 4, width: 4, height: 3 },
      rearPawBounds: { x: 10, y: 4, width: 4, height: 3 },
      innerLanguageBounds: { x: 11, y: 8, width: 8, height: 7 },
    };
    for (const point of [
      { x: 10, y: 5 },
      { x: 15, y: 10 },
      { x: 21, y: 12 },
    ]) {
      const offset = applyCatTransitionMicroOffset(
        point,
        pose,
        micro,
        false,
      );
      expect(Math.abs(offset.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(offset.y)).toBeLessThanOrEqual(1);
    }

    const point = { x: 18, y: 14 };
    const endpoint = {
      active: false,
      progress: 1,
      idleWeight: 1,
      movingState: "walk" as const,
      movingPhase: 0,
      targetIdle: true,
      micro: emptyMicro,
      idleLookBack: {
        phase: "rearHold" as const,
        progress: 0,
        amount: 0,
        headTilt: 0,
        tailSway: 0,
        directionRight: true,
        active: false,
        tailActive: false,
      },
      idleTail: null,
    };
    expect(applyCatTransitionPoint(point, endpoint, false)).toEqual(point);
    expect(applyCatTransitionPoint(point, endpoint, true)).toEqual(point);
  });
});
