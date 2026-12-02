import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { SpringFollower } from "../../src/domain/motion";
import type { CursorSample, RenderFrame } from "../../src/domain/types";
import { FollowController } from "../../src/main/follow-controller";

const sample = (
  sequence: number,
  x: number,
  now: number,
): CursorSample => ({
  cursor: { x, y: 400 },
  displays: [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }],
  displayGeneration: 0,
  observedAtMs: now,
  sequence,
});

function excludesCursor(
  frame: Extract<RenderFrame, { kind: "show" }>,
  cursor: Readonly<{ x: number; y: number }>,
): boolean {
  return (
    frame.bounds.x >= cursor.x ||
    frame.bounds.x + frame.bounds.width <= cursor.x ||
    frame.bounds.y >= cursor.y ||
    frame.bounds.y + frame.bounds.height <= cursor.y
  );
}

describe("follow controller", () => {
  it("emits ordered show frames and a manual torso glyph", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "한" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 505, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      tiltDegrees: 0,
      sequence: 2,
      glyph: "한",
      motion: "walk",
    });
  });

  it("emits selected appearance and responds to live size changes", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      {
        ...defaultSettings("darwin"),
        catSizePercent: 150,
        opacityPercent: 75,
        cursorGapDip: 48,
      },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      bounds: {
        width: 216,
        height: 144,
      },
      catSizePercent: 150,
      opacityPercent: 75,
    });
    if (frames.at(-1)?.kind === "show") {
      expect(excludesCursor(frames.at(-1), { x: 500, y: 400 })).toBe(true);
    }

    controller.setSettings({
      ...defaultSettings("darwin"),
      catSizePercent: 75,
      opacityPercent: 50,
      cursorGapDip: 24,
    });
    controller.tick(sample(2, 500, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      bounds: {
        width: 108,
        height: 72,
      },
      catSizePercent: 75,
      opacityPercent: 50,
    });
    expect(frames).toHaveLength(2);

    controller.setSettings({
      ...defaultSettings("darwin"),
      catSizePercent: 50,
      opacityPercent: 90,
      cursorGapDip: 24,
    });
    controller.tick(sample(3, 500, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      bounds: {
        width: 72,
        height: 48,
      },
      catSizePercent: 50,
      opacityPercent: 90,
    });
    expect(frames).toHaveLength(3);
  });

  it("uses the selected fixed cursor placement and faces the cursor", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      {
        ...defaultSettings("darwin"),
        catSizePercent: 75,
        cursorGapDip: 24,
        cursorPlacement: "topRight",
      },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      facesRight: false,
      bounds: {
        width: 108,
        height: 72,
      },
    });
    if (frames.at(-1)?.kind === "show") {
      expect(frames.at(-1).bounds.x).toBeGreaterThanOrEqual(524);
      expect(
        frames.at(-1).bounds.y + frames.at(-1).bounds.height,
      ).toBeLessThanOrEqual(376);
      expect(excludesCursor(frames.at(-1), { x: 500, y: 400 })).toBe(true);
    }
  });

  it("clears an active automatic turn when switching to fixed placement", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 600, 1_016), 1_016);
    controller.tick(sample(3, 580, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({ motion: "turn" });

    controller.setSettings({
      ...defaultSettings("darwin"),
      cursorPlacement: "bottomRight",
    });
    controller.tick(sample(4, 580, 1_048), 1_048);

    expect(frames.at(-1)).toMatchObject({
      motion: "idle",
      tiltDegrees: 0,
      facesRight: false,
    });
  });

  it("hides stale samples without preserving the glyph", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("win32"), languageMode: "A" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 501, 1_001), 1_300);

    expect(frames.at(-1)).toEqual({
      kind: "hide",
      sequence: 2,
      observedAtMs: 1_300,
      reason: "stale-cursor",
    });
  });

  it("resets rather than animating across display generations", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    const changed: CursorSample = {
      ...sample(2, 2_200, 1_016),
      displays: [
        { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
        { id: 2, bounds: { x: 1920, y: 0, width: 1920, height: 1080 } },
      ],
      displayGeneration: 1,
    };
    controller.tick(changed, 1_016);
    controller.tick(changed, 1_016);

    expect(frames[1]).toMatchObject({
      kind: "hide",
      reason: "topology-changed",
    });
    expect(frames[2]).toMatchObject({ kind: "show" });
    if (frames[2]?.kind === "show") {
      expect(frames[2].bounds.x).toBeGreaterThanOrEqual(1_928);
    }
  });

  it("hides an automatic glyph until a fresh provider observation exists", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    expect(frames[0]).toMatchObject({ kind: "show", glyph: "hidden" });

    controller.setAutomaticLanguage({
      glyph: "한",
      observedAtMs: 1_010,
    });
    controller.tick(sample(2, 501, 1_016), 1_016);
    expect(frames.at(-1)).toMatchObject({ kind: "show", glyph: "한" });

    controller.tick(sample(3, 502, 4_100), 4_100);
    expect(frames.at(-1)).toMatchObject({ kind: "show", glyph: "hidden" });
  });

  it("refreshes automatic-language freshness without emitting a visual frame", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.setAutomaticLanguage({ glyph: "A", observedAtMs: 1_000 });
    controller.tick(sample(1, 500, 1_016), 1_016);
    controller.refreshAutomaticLanguage(4_000);
    controller.tick(sample(2, 500, 4_016), 4_016);

    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ kind: "show", glyph: "A" });
  });

  it("jumps to the clamped target in reduced-motion mode", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 50, 1_000), 1_000);
    controller.tick(sample(2, 1_880, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({ kind: "show", motion: "idle" });
    if (frames.at(-1)?.kind === "show") {
      expect((frames.at(-1) as Extract<RenderFrame, { kind: "show" }>).bounds.x)
        .toBeLessThanOrEqual(1_840);
    }
  });

  it("emits a source startle and body tint crossfade for A to 한", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "A" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "한",
    });
    controller.tick(sample(2, 500, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      glyph: "한",
      cat: {
        bodyColor: "#A8BAC7",
        haloColor: "#884E62",
        previousGlyph: "A",
        startleGlyph: "한",
        sourceTransitionProgress: 0,
        startle: { active: true, progress: 0 },
      },
    });

    controller.tick(sample(3, 500, 1_216), 1_216);
    expect(frames.at(-1)).toMatchObject({
      glyph: "한",
      cat: {
        bodyColor: "#F2F3F5",
        previousGlyph: "한",
        sourceTransitionProgress: 1,
      },
    });
  });

  it("emits the follower body heading without rotating the glyph contract", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "hidden" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(
      {
        ...sample(2, 520, 1_016),
        cursor: { x: 520, y: 450 },
      },
      1_016,
    );

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: {
        bodyHeadingRadians: expect.closeTo(Math.atan2(-50, 20), 5),
      },
    });
  });

  it("starts source color reversals and hidden reveals from the current RGB", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "A" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "한",
    });
    controller.tick(sample(2, 500, 1_016), 1_016);
    controller.tick(sample(3, 500, 1_116), 1_116);
    const midpoint = frames.at(-1);
    expect(midpoint).toMatchObject({
      kind: "show",
      cat: { bodyColor: "#CDD7DE", sourceTransitionProgress: 0.5 },
    });

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "A",
    });
    controller.tick(sample(4, 500, 1_117), 1_117);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: {
        bodyColor: "#CDD7DE",
        sourceTransitionProgress: 0,
      },
    });

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "hidden",
    });
    controller.tick(sample(5, 500, 1_120), 1_120);
    expect(frames.at(-1)).toMatchObject({
      glyph: "hidden",
      cat: { bodyColor: "#CDD7DE" },
    });

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "한",
    });
    controller.tick(sample(6, 500, 1_124), 1_124);
    expect(frames.at(-1)).toMatchObject({
      glyph: "한",
      cat: {
        bodyColor: "#CDD7DE",
        sourceTransitionProgress: 0,
      },
    });
  });

  it("resumes the exact scheduled idle tail after a startle pause", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "A" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 500, 1_199), 1_199);
    const before = frames.at(-1);
    expect(before?.kind).toBe("show");
    if (before?.kind !== "show" || before.cat.tail === null) {
      throw new Error("expected active tail frame");
    }

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "한",
    });
    controller.tick(sample(3, 500, 1_200), 1_200);
    controller.tick(sample(4, 500, 1_499), 1_499);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: { startle: { active: true }, tail: null },
    });

    controller.tick(sample(5, 500, 1_500), 1_500);
    const resumed = frames.at(-1);
    expect(resumed).toMatchObject({
      kind: "show",
      cat: { startle: { active: false } },
    });
    if (resumed?.kind !== "show" || resumed.cat.tail === null) {
      throw new Error("expected resumed tail frame");
    }
    expect(resumed.cat.tail.motion).toBe(before.cat.tail.motion);
    expect(
      resumed.cat.tail.progress - before.cat.tail.progress,
    ).toBeCloseTo(0, 2);
  });

  it("recovers after repeated invalidations with a monotonic output sequence", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    for (let index = 0; index < 10; index += 1) {
      controller.invalidate("screen-unknown", 1_010 + index);
    }

    controller.tick(sample(2, 520, 1_100), 1_100);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      sequence: 3,
      glyph: "hidden",
    });
    expect(frames.map((frame) => frame.sequence)).toEqual([1, 2, 3]);
  });

  it.each(["stale-cursor", "screen-unknown"] as const)(
    "initializes at the next target after a %s discontinuity",
    (reason) => {
      const frames: RenderFrame[] = [];
      const controller = new FollowController(
        defaultSettings("darwin"),
        false,
        (frame) => frames.push(frame),
      );
      controller.rendererReady();
      controller.tick(sample(1, 100, 1_000), 1_000);
      if (reason === "stale-cursor") {
        controller.tick(sample(2, 110, 1_016), 1_300);
      } else {
        controller.tick(sample(2, 2_100, 1_016), 1_016);
      }
      expect(frames.at(-1)).toMatchObject({ kind: "hide", reason });

      controller.tick(sample(3, 1_000, 1_316), 1_316);
      const recovered = frames.at(-1);
      expect(recovered).toMatchObject({ kind: "show", motion: "idle" });
      if (recovered?.kind === "show") {
        expect(recovered.bounds.x).toBeCloseTo(894, 6);
      }
    },
  );

  it("keeps facing through a 1-DIP reversal and commits at the turn threshold", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 499, 1_016), 1_016);
    expect(frames.at(-1)).toMatchObject({ facesRight: true });

    controller.tick(sample(3, 480, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({
      facesRight: false,
      motion: "turn",
    });
    controller.tick(sample(4, 481, 1_033), 1_033);
    expect(frames.at(-1)).toMatchObject({
      facesRight: false,
      motion: "turn",
    });
  });

  it("does not teleport on a committed reversal and settles by a continuous arc", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    const beforeTurn = frames.at(-1);
    controller.tick(sample(2, 480, 1_016), 1_016);
    const turnStart = frames.at(-1);

    expect(beforeTurn?.kind).toBe("show");
    expect(turnStart?.kind).toBe("show");
    if (beforeTurn?.kind === "show" && turnStart?.kind === "show") {
      expect(
        Math.hypot(
          turnStart.bounds.x - beforeTurn.bounds.x,
          turnStart.bounds.y - beforeTurn.bounds.y,
        ),
      ).toBeLessThanOrEqual(32);
      expect(excludesCursor(turnStart, { x: 480, y: 400 })).toBe(true);
    }

    for (let index = 1; index <= 20; index += 1) {
      controller.tick(
        sample(2 + index, 480, 1_016 + index * 16),
        1_016 + index * 16,
      );
    }
    const settled = frames.at(-1);
    expect(settled?.kind).toBe("show");
    if (settled?.kind === "show") {
      expect(settled.bounds.x).toBeGreaterThanOrEqual(480);
      expect(excludesCursor(settled, { x: 480, y: 400 })).toBe(true);
    }
    const visibleArc = frames
      .slice(frames.indexOf(turnStart!))
      .filter(
        (frame): frame is Extract<RenderFrame, { kind: "show" }> =>
          frame.kind === "show",
      );
    for (let index = 1; index < visibleArc.length; index += 1) {
      const previous = visibleArc[index - 1]!;
      const next = visibleArc[index]!;
      expect(
        Math.hypot(
          next.bounds.x - previous.bounds.x,
          next.bounds.y - previous.bounds.y,
        ),
      ).toBeLessThanOrEqual(32);
    }
  });

  it("caps a reversal after sustained follower velocity to 32 DIP per frame", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), catSizePercent: 75 },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    let cursorX = 500;
    for (let index = 1; index <= 30; index += 1) {
      cursorX += 20;
      controller.tick(
        sample(index + 1, cursorX, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }
    const beforeTurn = frames.at(-1);
    cursorX -= 20;
    controller.tick(sample(32, cursorX, 1_496), 1_496);
    const turn = frames.at(-1);
    expect(beforeTurn?.kind).toBe("show");
    expect(turn?.kind).toBe("show");
    if (beforeTurn?.kind === "show" && turn?.kind === "show") {
      expect(
        Math.hypot(
          turn.bounds.x - beforeTurn.bounds.x,
          turn.bounds.y - beforeTurn.bounds.y,
        ),
      ).toBeLessThanOrEqual(32);
      expect(excludesCursor(turn, { x: cursorX, y: 400 })).toBe(true);
    }
  });

  it.each([
    [{ x: 50, y: 20 }, "top left"],
    [{ x: 1_880, y: 20 }, "top right"],
    [{ x: 50, y: 1_060 }, "bottom left"],
    [{ x: 1_880, y: 1_060 }, "bottom right"],
  ] as const)(
    "keeps a committed turn continuous at the %s corner (%s)",
    (cursor, _label) => {
      for (const catSizePercent of [50, 75, 100] as const) {
        const frames: RenderFrame[] = [];
        const controller = new FollowController(
          { ...defaultSettings("darwin"), catSizePercent },
          false,
          (frame) => frames.push(frame),
        );
        controller.rendererReady();
        const initial = {
          cursor,
          displays: [
            { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
          ],
          displayGeneration: 0,
          observedAtMs: 1_000,
          sequence: 1,
        };
        controller.tick(initial, 1_000);
        const reversed = { ...cursor, x: cursor.x - 20 };
        controller.tick(
          {
            ...initial,
            cursor: reversed,
            observedAtMs: 1_016,
            sequence: 2,
          },
          1_016,
        );
        for (let index = 1; index <= 40; index += 1) {
          controller.tick(
            {
              ...initial,
              cursor: reversed,
              observedAtMs: 1_016 + index * 16,
              sequence: index + 2,
            },
            1_016 + index * 16,
          );
        }
        const visible = frames.filter(
          (frame): frame is Extract<RenderFrame, { kind: "show" }> =>
            frame.kind === "show",
        );
        expect(visible.length).toBeGreaterThan(20);
        for (let index = 1; index < visible.length; index += 1) {
          const previous = visible[index - 1]!;
          const next = visible[index]!;
          expect(
            Math.hypot(
              next.bounds.x - previous.bounds.x,
              next.bounds.y - previous.bounds.y,
            ),
          ).toBeLessThanOrEqual(32);
          expect(excludesCursor(next, reversed)).toBe(true);
        }
      }
    },
  );

  it("accumulates repeated sub-threshold cursor movement into one turn", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 492, 1_016), 1_016);
    expect(frames.at(-1)).toMatchObject({ facesRight: true });

    controller.tick(sample(3, 492, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({ facesRight: true });

    controller.tick(sample(4, 484, 1_048), 1_048);
    expect(frames.at(-1)).toMatchObject({
      facesRight: false,
      motion: "turn",
    });
    const turnStart = frames.length - 1;
    for (let index = 0; index < 60; index += 1) {
      controller.tick(
        sample(5 + index, 484, 1_064 + index * 16),
        1_064 + index * 16,
      );
    }
    const settledHeading = frames.at(-1);
    expect(settledHeading?.kind).toBe("show");
    if (settledHeading?.kind === "show") {
      expect(settledHeading.bounds.x).toBeGreaterThan(400);
    }
    for (const frame of frames.slice(turnStart)) {
      if (frame.kind === "show") {
        expect(excludesCursor(frame, { x: 484, y: 400 })).toBe(true);
      }
    }
  });

  it("does not commit heading against the 160 ms turn lockout", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 480, 1_016), 1_016);
    controller.tick(sample(3, 500, 1_137), 1_137);
    for (let index = 0; index < 8; index += 1) {
      controller.tick(
        sample(4 + index, 500, 1_153 + index * 16),
        1_153 + index * 16,
      );
    }

    const followingFrames = frames.slice(2);
    expect(followingFrames.length).toBeGreaterThan(0);
    for (const frame of followingFrames) {
      expect(frame.kind).toBe("show");
      if (frame.kind === "show") {
        expect(excludesCursor(frame, { x: 500, y: 400 })).toBe(true);
      }
    }
    const settled = followingFrames.at(-1);
    expect(settled?.kind).toBe("show");
    if (settled?.kind === "show") {
      expect(excludesCursor(settled, { x: 500, y: 400 })).toBe(true);
    }
  });

  it.each([
    [{ x: 20, y: 400 }, 1_000],
    [{ x: 1_900, y: 400 }, 1_000],
  ] as const)("places edge frames without containing cursor %o", (cursor, now) => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(
      {
        cursor,
        displays: [
          { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
        ],
        displayGeneration: 0,
        observedAtMs: now,
        sequence: 1,
      },
      now,
    );
    const frame = frames.at(-1);
    expect(frame?.kind).toBe("show");
    if (frame?.kind === "show") {
      expect(excludesCursor(frame, cursor)).toBe(true);
      expect(frame.bounds.x).toBeGreaterThanOrEqual(8);
      expect(frame.bounds.x + frame.bounds.width).toBeLessThanOrEqual(1_912);
    }
  });

  it("never interpolates a committed turn through the cursor", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 480, 1_016), 1_016);
    const turnStart = frames.length - 1;
    for (let index = 0; index < 12; index += 1) {
      controller.tick(
        sample(3 + index, 480, 1_032 + index * 16),
        1_032 + index * 16,
      );
    }

    for (const frame of frames.slice(turnStart)) {
      expect(frame.kind).toBe("show");
      if (frame.kind === "show") {
        expect(excludesCursor(frame, { x: 480, y: 400 })).toBe(true);
      }
    }
  });

  it("does not accumulate alternating 1-DIP reversal noise", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    for (let index = 0; index < 20; index += 1) {
      controller.tick(
        sample(2 + index, index % 2 === 0 ? 499 : 500, 1_016 + index * 16),
        1_016 + index * 16,
      );
      const frame = frames.at(-1);
      expect(frame).toMatchObject({ facesRight: true });
    }
  });

  it.each([
    [16, 120, "walk"],
  ] as const)(
    "returns to the %s-point normal baseline exactly when turn expires",
    (displacement, elapsedMs, baseline) => {
      const frames: RenderFrame[] = [];
      const controller = new FollowController(
        defaultSettings("darwin"),
        false,
        (frame) => frames.push(frame),
      );

      controller.rendererReady();
      controller.tick(sample(1, 500, 1_000), 1_000);
      const turnStartMs = 1_000 + elapsedMs;
      const reversedX = 500 - displacement;
      controller.tick(
        sample(2, reversedX, turnStartMs),
        turnStartMs,
      );
      expect(frames.at(-1)).toMatchObject({
        motion: "turn",
        facesRight: false,
      });

      controller.tick(
        sample(3, reversedX, turnStartMs + 119),
        turnStartMs + 119,
      );
      expect(frames.at(-1)).toMatchObject({ motion: "turn" });

      controller.tick(
        sample(4, reversedX, turnStartMs + 120),
        turnStartMs + 120,
      );
      expect(frames.at(-1)).toMatchObject({ motion: baseline });

      controller.tick(
        sample(5, reversedX, turnStartMs + 121),
        turnStartMs + 121,
      );
      expect(frames.at(-1)).toMatchObject({ motion: baseline });

      controller.tick(
        sample(6, reversedX, turnStartMs + 180),
        turnStartMs + 180,
      );
      expect(frames.at(-1)).toMatchObject({ motion: "idle" });
    },
  );

  it("hides an abrupt reversal that begins with the cursor inside the Cat", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 400, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({
      kind: "hide",
      reason: "screen-unknown",
    });
  });

  it("keeps reduced motion on the idle baseline during a reversal", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 480, 1_016), 1_016);
    controller.tick(sample(3, 480, 1_032), 1_032);

    for (const frame of frames) {
      expect(frame.kind).toBe("show");
      if (frame.kind === "show") {
        expect(frame.motion).toBe("idle");
        expect(frame.tiltDegrees).toBe(0);
        expect(frame.cat.reducedMotion).toBe(true);
        expect(excludesCursor(frame, { x: 480, y: 400 })).toBe(true);
      }
    }
  });

  it("emits one visual frame for 36,000 unchanged idle ticks", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "hidden" },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();

    for (let index = 0; index < 36_000; index += 1) {
      controller.tick(
        sample(index + 1, 500, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }

    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({
      kind: "show",
      sequence: 1,
      motion: "idle",
    });
  });

  it("limits normal idle Cat animation to one frame per 75 ms bucket", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "hidden" },
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();

    for (let index = 0; index < 36_000; index += 1) {
      controller.tick(
        sample(index + 1, 500, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }

    expect(frames).toHaveLength(7_681);
    expect(frames.length).toBeLessThan(36_000 / 4);
  });

  it("does not step an already settled follower for unchanged idle ticks", () => {
    const frames: RenderFrame[] = [];
    const step = vi.spyOn(SpringFollower.prototype, "step");
    const controller = new FollowController(
      { ...defaultSettings("darwin"), languageMode: "hidden" },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();

    for (let index = 0; index < 36_000; index += 1) {
      controller.tick(
        sample(index + 1, 500, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }

    expect(frames).toHaveLength(1);
    expect(step).not.toHaveBeenCalled();
    step.mockRestore();
  });

  it("emits bounded tilt from vertical follower motion and settles it", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(
      {
        ...sample(2, 500, 1_016),
        cursor: { x: 500, y: 440 },
      },
      1_016,
    );
    const moving = frames.at(-1);
    expect(moving).toMatchObject({ kind: "show" });
    if (moving?.kind === "show") {
      expect(moving.tiltDegrees).toBeGreaterThan(0);
      expect(moving.tiltDegrees).toBeLessThanOrEqual(10);
    }

    for (let index = 0; index < 100; index += 1) {
      controller.tick(
        {
          ...sample(3 + index, 500, 1_032 + index * 16),
          cursor: { x: 500, y: 440 },
        },
        1_032 + index * 16,
      );
    }
    const settled = frames.at(-1);
    expect(settled).toMatchObject({ kind: "show" });
    if (settled?.kind === "show") {
      expect(Math.abs(settled.tiltDegrees)).toBeLessThan(0.01);
    }
  });

  it("reuses one follower and performs no steps for static reduced motion", () => {
    const step = vi.spyOn(SpringFollower.prototype, "step");
    const createFollower = vi.fn(
      (initial: { x: number; y: number }) => new SpringFollower(initial),
    );
    const controller = new FollowController(
      defaultSettings("darwin"),
      true,
      vi.fn(),
      createFollower,
    );
    controller.rendererReady();

    for (let index = 0; index < 36_000; index += 1) {
      controller.tick(
        sample(index + 1, 500, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }

    expect(createFollower).toHaveBeenCalledTimes(1);
    expect(step).not.toHaveBeenCalled();
    step.mockRestore();
  });

  it("still steps for real movement and resets one follower on turn", () => {
    const step = vi.spyOn(SpringFollower.prototype, "step");
    const createFollower = vi.fn(
      (initial: { x: number; y: number }) => new SpringFollower(initial),
    );
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      vi.fn(),
      createFollower,
    );
    controller.rendererReady();

    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 530, 1_016), 1_016);
    expect(step).toHaveBeenCalled();

    controller.tick(sample(3, 470, 1_032), 1_032);
    expect(createFollower).toHaveBeenCalledTimes(1);
    step.mockRestore();
  });

  it("reuses one follower across a display generation discontinuity", () => {
    const createFollower = vi.fn(
      (initial: { x: number; y: number }) => new SpringFollower(initial),
    );
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      vi.fn(),
      createFollower,
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(
      {
        ...sample(2, 500, 1_016),
        displayGeneration: 1,
      },
      1_016,
    );
    controller.tick(
      {
        ...sample(3, 500, 1_032),
        displayGeneration: 1,
      },
      1_032,
    );

    expect(createFollower).toHaveBeenCalledTimes(1);
  });

  it("emits a fresh sequence after a deduplicated hide transition", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.invalidate("screen-unknown", 1_010);
    controller.invalidate("screen-unknown", 1_011);
    controller.tick(sample(2, 500, 1_020), 1_020);

    expect(frames.map((frame) => frame.sequence)).toEqual([1, 2, 3]);
    expect(frames[1]).toMatchObject({
      kind: "hide",
      reason: "screen-unknown",
    });
    expect(frames[2]).toMatchObject({ kind: "show" });
  });
});
