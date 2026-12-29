import { describe, expect, it } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { ALTERNATE_COMPANIONS } from "../../src/domain/companion-art";
import { isRenderFrame } from "../../src/domain/contracts";
import { headingPitch } from "../../src/domain/pitch";
import {
  type CompanionStyle,
  type CursorSample,
  type RenderFrame,
} from "../../src/domain/types";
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

function excludesExpandedCursor(
  frame: Extract<RenderFrame, { kind: "show" }>,
  cursor: Readonly<{ x: number; y: number }>,
  gap: number,
): boolean {
  return (
    frame.bounds.x >= cursor.x + gap ||
    frame.bounds.x + frame.bounds.width <= cursor.x - gap ||
    frame.bounds.y >= cursor.y + gap ||
    frame.bounds.y + frame.bounds.height <= cursor.y - gap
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
      sequence: 2,
      glyph: "한",
      motion: "walk",
    });

  });

  it.each(ALTERNATE_COMPANIONS)(
    "forwards the selected %s style in show frames",
    (companionStyle) => {
      const frames: RenderFrame[] = [];
      const controller = new FollowController(
        { ...defaultSettings("darwin"), companionStyle },
        false,
        (frame) => frames.push(frame),
      );
      controller.rendererReady();
      controller.tick(sample(1, 500, 1_000), 1_000);

      expect(frames.at(-1)).toMatchObject({
        kind: "show",
        companionStyle,
      });
    },
  );

  it("forwards a style switch as a new frame and keeps classic Cat frames unstyled", () => {
    const frames: RenderFrame[] = [];
    const settings = {
      ...defaultSettings("darwin"),
      companionStyle: "fox" as const,
      artStyle: "anime" as const,
    };
    const controller = new FollowController(settings, false, (frame) =>
      frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    expect(frames.at(-1)).toMatchObject({ artStyle: "anime", catColor: "auto" });

    controller.setSettings({ ...settings, artStyle: "scifi" });
    controller.tick(sample(2, 500, 1_016), 1_016);
    expect(frames.at(-1)).toMatchObject({ artStyle: "scifi" });

    // Only the Cat has classic art; other companions fall back to anime.
    controller.setSettings({ ...settings, artStyle: "classic" });
    controller.tick(sample(3, 500, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({ artStyle: "anime" });

    controller.setSettings({ ...settings, companionStyle: "cat" });
    controller.tick(sample(4, 500, 1_048), 1_048);
    expect(frames.at(-1)).toMatchObject({
      companionStyle: "cat",
      artStyle: "anime",
    });
    expect(isRenderFrame(frames.at(-1))).toBe(true);

    controller.setSettings({
      ...settings,
      companionStyle: "cat",
      artStyle: "classic",
    });
    controller.tick(sample(5, 500, 1_064), 1_064);
    expect(frames.at(-1)).not.toHaveProperty("artStyle");
    expect(frames.at(-1)).not.toHaveProperty("companionStyle");
    expect(isRenderFrame(frames.at(-1))).toBe(true);
  });

  it("emits selected appearance and responds to live size changes", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      {
        ...defaultSettings("darwin"),
        catSizePercent: 150,
        opacityPercent: 75,
        cursorGapDip: 10,
      },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      bounds: {
        width: 99,
        height: 93,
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
      cursorGapDip: 4,
    });
    controller.tick(sample(2, 500, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      bounds: {
        width: 50,
        height: 47,
      },
      catSizePercent: 75,
      opacityPercent: 50,
    });
    expect(frames).toHaveLength(2);

    controller.setSettings({
      ...defaultSettings("darwin"),
      catSizePercent: 50,
      opacityPercent: 90,
      cursorGapDip: 4,
    });
    controller.tick(sample(3, 500, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      bounds: {
        width: 33,
        height: 31,
      },
      catSizePercent: 50,
      opacityPercent: 90,
    });
    expect(frames).toHaveLength(3);
  });

  it("uses two exact 8 ms pursuit steps for one 16 ms sample", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    const initialized = frames.at(-1);

    controller.tick(sample(2, 600, 1_016), 1_016);
    const moved = frames.at(-1);
    expect(initialized?.kind).toBe("show");
    expect(moved).toMatchObject({
      kind: "show",
      motion: "walk",
      cat: {
        facingScaleX: 1,
      },
    });
    if (initialized?.kind === "show" && moved?.kind === "show") {
      // Setting off: 7.2 and then 14.9 DIP/s, not the running speed at once.
      expect(
        Math.hypot(
          moved.bounds.x - initialized.bounds.x,
          moved.bounds.y - initialized.bounds.y,
        ),
      ).toBeCloseTo(0.176832, 6);
    }
  });

  it.each([
    [75, 0.132624],
    [100, 0.176832],
    [150, 0.265248],
  ] as const)(
    "applies %s%% follow speed to the exact two-step start",
    (followSpeedPercent, expectedDistance) => {
      const frames: RenderFrame[] = [];
      const controller = new FollowController(
        {
          ...defaultSettings("darwin"),
          followSpeedPercent,
        },
        false,
        (frame) => frames.push(frame),
      );
      controller.rendererReady();
      controller.tick(sample(1, 500, 1_000), 1_000);
      const initial = frames.at(-1);
      controller.tick(sample(2, 600, 1_016), 1_016);
      const moved = frames.at(-1);

      expect(initial?.kind).toBe("show");
      expect(moved?.kind).toBe("show");
      if (initial?.kind === "show" && moved?.kind === "show") {
        expect(
          Math.hypot(
            moved.bounds.x - initial.bounds.x,
            moved.bounds.y - initial.bounds.y,
          ),
        ).toBeCloseTo(expectedDistance, 6);
      }
    },
  );

  // Cursor samples every 16 ms along cursorAt(tick), and the frame per tick.
  function follow(
    cursorAt: (tick: number) => { x: number; y: number },
    ticks: number,
    companionStyle: CompanionStyle = "cat",
  ) {
    const shown: Extract<RenderFrame, { kind: "show" }>[] = [];
    let latest: RenderFrame | null = null;
    const controller = new FollowController(
      { ...defaultSettings("darwin"), companionStyle },
      false,
      (frame) => (latest = frame),
    );
    controller.rendererReady();
    for (let tick = 0; tick <= ticks; tick += 1) {
      const now = 1_000 + tick * 16;
      controller.tick({ ...sample(tick + 1, 0, now), cursor: cursorAt(tick) }, now);
      const frame = latest as RenderFrame | null;
      if (frame?.kind === "show") shown.push(frame);
    }
    return shown;
  }

  const pitchDegrees = (frame: Extract<RenderFrame, { kind: "show" }>) =>
    (headingPitch(frame.cat.bodyHeadingRadians) * 180) / Math.PI;

  it("gathers speed and brakes gently around a cursor jump", () => {
    const frames = follow((tick) => ({ x: tick < 2 ? 500 : 900, y: 400 }), 120);
    const x = frames.map((frame) => frame.bounds.x);
    const travel = (from: number, to: number) => x[to]! - x[from]!;
    const arrived = x.findIndex((at) => x.at(-1)! - at < 0.5);
    // Each stretch faster than the last to the top speed (11.52 per tick), and
    // slower than the last from there to the stop.
    expect(travel(2, 6)).toBeLessThan(travel(6, 10));
    expect(travel(6, 10)).toBeLessThan(travel(10, 14));
    expect(travel(10, 14)).toBeLessThan(travel(14, 18));
    expect(travel(24, 28)).toBeCloseTo(4 * 11.52, 6);
    expect(travel(arrived - 24, arrived - 16)).toBeGreaterThan(travel(arrived - 16, arrived - 8));
    expect(travel(arrived - 16, arrived - 8)).toBeGreaterThan(travel(arrived - 8, arrived));
    expect(frames.at(-1)!.motion).toBe("idle");
  });

  it.each([
    ["up and right", 8, -6, true, 1],
    ["down and left", -8, 6, false, -1],
    ["up and left", -8, -6, false, 1],
    ["down and right", 8, 6, true, -1],
    ["straight up", 0, -10, true, 1],
  ] as const)("tips toward travel %s and levels once stopped", (_name, dx, dy, right, climb) => {
    const frames = follow(
      (tick) => ({ x: 960 + dx * Math.min(tick, 50), y: 540 + dy * Math.min(tick, 50) }),
      150,
    );
    const moving = frames.filter((frame) => frame.motion === "run").at(-1)!;
    expect(moving.facesRight).toBe(right);
    expect(pitchDegrees(moving) * climb).toBeGreaterThan(20);
    expect(Math.abs(pitchDegrees(moving))).toBeLessThanOrEqual(32 + 1e-9);
    expect(frames.at(-1)!.motion).toBe("idle");
    expect(Math.abs(pitchDegrees(frames.at(-1)!))).toBeLessThan(0.5);
  });

  it("leans a floating ghost into sideways travel but keeps it upright rising", () => {
    const diagonal = follow((tick) => ({ x: 500 + 8 * tick, y: 800 - 6 * tick }), 50, "ghost").at(-1)!;
    expect(pitchDegrees(diagonal)).toBeLessThan(-8);
    expect(pitchDegrees(diagonal)).toBeGreaterThanOrEqual(-20 - 1e-9);
    const rising = follow((tick) => ({ x: 500, y: 900 - 10 * tick }), 50, "ghost").at(-1)!;
    expect(Math.abs(pitchDegrees(rising))).toBeLessThan(1);
  });

  it("uses the selected fixed cursor placement and faces the cursor", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      {
        ...defaultSettings("darwin"),
        catSizePercent: 75,
        cursorGapDip: 4,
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
        width: 50,
        height: 47,
      },
      cat: {
        bodyHeadingRadians: -Math.PI,
      },
    });
    if (frames.at(-1)?.kind === "show") {
      expect(frames.at(-1).bounds.x).toBeGreaterThanOrEqual(504);
      expect(
        frames.at(-1).bounds.y + frames.at(-1).bounds.height,
      ).toBeLessThanOrEqual(396);
      expect(excludesCursor(frames.at(-1), { x: 500, y: 400 })).toBe(true);
    }
  });

  it("faces the cursor after fixed top-right placement falls back at an edge", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      {
        ...defaultSettings("darwin"),
        catSizePercent: 75,
        cursorGapDip: 4,
        cursorPlacement: "topRight",
      },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(
      {
        ...sample(1, 1_919, 1_000),
        cursor: { x: 1_919, y: 7 },
      },
      1_000,
    );

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      facesRight: true,
      cat: {
        bodyHeadingRadians: 0,
      },
    });
    if (frames.at(-1)?.kind === "show") {
      expect(excludesCursor(frames.at(-1), { x: 1_919, y: 7 })).toBe(true);
    }
  });

  it("routes a reversal around the cursor and comes to rest beyond it", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    const initial = frames.at(-1);
    expect(initial?.kind).toBe("show");

    for (let index = 1; index <= 60; index += 1) {
      controller.tick(
        sample(index + 1, 480, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }

    const shown = frames.filter(
      (frame): frame is Extract<RenderFrame, { kind: "show" }> =>
        frame.kind === "show" &&
        frame.sequence > 1,
    );
    expect(shown.length).toBeGreaterThan(2);
    // A deep overlap hides it only briefly.
    expect(shown[0]!.observedAtMs).toBeLessThanOrEqual(1_000 + 6 * 16);
    for (const frame of shown) {
      expect(
        excludesExpandedCursor(
          frame,
          { x: 480, y: 400 },
          7,
        ),
      ).toBe(true);
    }
    for (let index = 1; index < shown.length; index += 1) {
      if (shown[index].sequence === shown[index - 1].sequence + 1) {
        expect(
          Math.hypot(
            shown[index].bounds.x - shown[index - 1].bounds.x,
            shown[index].bounds.y - shown[index - 1].bounds.y,
          ),
        ).toBeLessThanOrEqual(11.52 + 1e-9);
      }
    }
    if (initial?.kind !== "show") {
      throw new Error("expected initial show frame");
    }
    expect(shown.at(-1)).toMatchObject({ motion: "idle" });
    expect(shown.at(-1)!.bounds.x).toBeCloseTo(487, 6);
    expect(shown.at(-1)!.bounds.y).toBeCloseTo(initial.bounds.y, 6);
  });

  // One tick of cursor movement that a walking step cannot clear; the second is
  // about 8 DIP deep, as a fast reversal with uneven ticks can be.
  it.each([
    [496, 400],
    [484, 410],
  ])(
    "steps aside instead of blinking when the cursor jumps to %i,%i",
    (x, y) => {
      const frames: RenderFrame[] = [];
      const controller = new FollowController(
        defaultSettings("darwin"),
        false,
        (frame) => frames.push(frame),
      );
      controller.rendererReady();
      controller.tick(sample(1, 500, 1_000), 1_000);
      controller.tick(
        { ...sample(2, x, 1_016), cursor: { x, y } },
        1_016,
      );

      const last = frames.at(-1);
      expect(frames.every((frame) => frame.kind === "show")).toBe(true);
      expect(
        last?.kind === "show" && excludesExpandedCursor(last, { x, y }, 7),
      ).toBe(true);
    },
  );

  it("keeps a routed edge reversal inside the display and continuous", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 1_900, 1_000), 1_000);

    for (let index = 1; index <= 24; index += 1) {
      controller.tick(
        sample(index + 1, 1_880, 1_000 + index * 16),
        1_000 + index * 16,
      );
    }

    const shown = frames.filter(
      (frame): frame is Extract<RenderFrame, { kind: "show" }> =>
        frame.kind === "show",
    );
    expect(shown.length).toBeGreaterThan(3);
    for (const frame of shown) {
      expect(
        frame.bounds.x,
      ).toBeGreaterThanOrEqual(7);
      expect(
        frame.bounds.x + frame.bounds.width,
      ).toBeLessThanOrEqual(1_913);
      expect(
        excludesExpandedCursor(
          frame,
          { x: frame.observedAtMs === 1_000 ? 1_900 : 1_880, y: 400 },
          7,
        ),
      ).toBe(true);
    }
    expect(frames.some((frame) => frame.kind === "hide")).toBe(true);
  });

  it("hides rather than pursuing through a display without a corridor", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    const tiny: CursorSample = {
      ...sample(1, 25, 1_000),
      cursor: { x: 25, y: 25 },
      displays: [
        { id: 1, bounds: { x: 0, y: 0, width: 50, height: 50 } },
      ],
    };
    controller.tick(tiny, 1_000);

    expect(frames.at(-1)).toEqual({
      kind: "hide",
      sequence: 1,
      observedAtMs: 1_000,
      reason: "screen-unknown",
    });
  });

  it("snaps once to a collision-safe auto target in reduced motion", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.tick(sample(2, 480, 1_016), 1_016);

    const final = frames.at(-1);
    expect(final).toMatchObject({
      kind: "show",
      motion: "idle",
      sequence: 2,
    });
    if (final?.kind === "show") {
      expect(excludesCursor(final, { x: 480, y: 400 })).toBe(true);
      expect(final.bounds.x).toBe(487);
    }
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
        .toBeLessThanOrEqual(1_880);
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

  it("tips the body toward its travel, not the cursor, without rotating the glyph contract", () => {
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

    // Barely moving yet, so still level.
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      glyph: "hidden",
      cat: {
        bodyHeadingRadians: 0,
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
        expect(recovered.bounds.x).toBeCloseTo(960, 6);
      }
    },
  );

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
      expect(frame.bounds.x).toBeGreaterThanOrEqual(7);
      expect(frame.bounds.x + frame.bounds.width).toBeLessThanOrEqual(1_913);
    }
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

    const initial = frames[0];
    expect(initial?.kind).toBe("show");
    if (initial?.kind === "show") {
      expect(excludesCursor(initial, { x: 500, y: 400 })).toBe(true);
    }
    for (const frame of frames.slice(1)) {
      expect(frame.kind).toBe("show");
      if (frame.kind === "show") {
        expect(frame.motion).toBe("idle");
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

  it("applies selected Cat coat colors immediately across idle and live color changes", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      {
        ...defaultSettings("darwin"),
        languageMode: "한",
        catColor: "ginger",
      },
      true,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: {
        bodyColor: "#F6C177",
      },
    });

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "한",
      catColor: "charcoal",
    });
    controller.tick(sample(2, 500, 1_016), 1_016);

    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: {
        bodyColor: "#2F3542",
      },
    });

    controller.setSettings({
      ...defaultSettings("darwin"),
      languageMode: "hidden",
      catColor: "auto",
    });
    controller.tick(sample(3, 500, 1_032), 1_032);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: {
        bodyColor: "#F2F3F5",
      },
    });
  });

  it("stays calmly seated in idle during small trackpad micro-jitters and stop recoil", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    // Tiny 1-2px hand recoil in the opposite direction must NOT flip sides or trigger run/walk!
    controller.tick(sample(2, 498.5, 1_032), 1_032);
    controller.tick(sample(3, 500.5, 1_064), 1_064);
    controller.tick(sample(4, 499, 1_096), 1_096);

    const shown = frames.filter(
      (f): f is Extract<RenderFrame, { kind: "show" }> => f.kind === "show",
    );
    expect(frames.every((f) => f.kind === "show")).toBe(true);
    expect(shown.every((f) => f.motion === "idle")).toBe(true);
    expect(shown.every((f) => f.facesRight === true)).toBe(true);
    expect(
      Math.max(...shown.map((f) => f.bounds.x)) -
        Math.min(...shown.map((f) => f.bounds.x)),
    ).toBeLessThanOrEqual(1);
  });

  it("keeps a stable side without 47px left-right snapping during vertical cursor movement with slight wobble", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);

    const verticalPath = [
      { x: 501, y: 380 },
      { x: 499.5, y: 360 },
      { x: 501, y: 340 },
      { x: 499.5, y: 320 },
    ];
    verticalPath.forEach((cursor, idx) => {
      controller.tick(
        {
          ...sample(idx + 2, cursor.x, 1_000 + (idx + 1) * 16),
          cursor,
        },
        1_000 + (idx + 1) * 16,
      );
    });

    const shown = frames.filter(
      (f): f is Extract<RenderFrame, { kind: "show" }> => f.kind === "show",
    );
    // Cat must remain consistently on the left side of cursor (x + width <= cursor.x) without flipping right!
    expect(shown.every((f) => f.bounds.x + f.bounds.width <= 502)).toBe(true);
    expect(shown.every((f) => f.facesRight === true)).toBe(true);
  });

  it("slows pursuit and caps run to plodding walk when overloaded with a heavy clipboard payload", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(sample(1, 500, 1_000), 1_000);
    controller.noteClipboardEvent({
      prop: "scroll",
      weightTier: "heavy",
      observedAtMs: 1_008,
    });
    controller.tick(sample(2, 620, 1_024), 1_024);

    const overloaded = frames.at(-1);
    expect(overloaded).toMatchObject({
      kind: "show",
      motion: "walk",
      cat: {
        clipboard: {
          prop: "scroll",
          weightTier: "heavy",
        },
      },
    });
    if (frames[0]?.kind === "show" && overloaded?.kind === "show") {
      const moved = Math.hypot(
        overloaded.bounds.x - frames[0].bounds.x,
        overloaded.bounds.y - frames[0].bounds.y,
      );
      expect(moved).toBeLessThan(2);
    }

    // Remains overloaded well past 12 seconds (e.g. at t = 61,000 ms)!
    controller.tick(sample(3, 620, 61_000), 61_000);
    expect(frames.at(-1)).toMatchObject({
      kind: "show",
      cat: {
        clipboard: {
          prop: "scroll",
          weightTier: "heavy",
          envelope: 1,
        },
      },
    });
  });

  it("announces one copy routine at a time, and none at startup or under Reduce motion", () => {
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    const gag = () => {
      const last = frames.at(-1);
      return last?.kind === "show" ? last.gag : undefined;
    };
    const copy = (observedAtMs: number, initialSync = false) =>
      controller.noteClipboardEvent({
        prop: "secret",
        weightTier: "light",
        observedAtMs,
        ...(initialSync ? { initialSync } : {}),
      });
    controller.rendererReady();

    copy(1_000, true);
    controller.tick(sample(1, 500, 1_000), 1_000);
    expect(gag()).toBeUndefined();

    copy(1_010);
    controller.tick(sample(2, 500, 1_016), 1_016);
    expect(gag()).toEqual({ kind: "boxHide", id: 1 });
    expect(isRenderFrame(frames.at(-1))).toBe(true);

    // A copy during the routine is not queued; one afterwards plays.
    copy(1_100);
    controller.tick(sample(3, 500, 1_116), 1_116);
    expect(gag()).toEqual({ kind: "boxHide", id: 1 });
    controller.tick(sample(4, 500, 4_000), 4_000);
    expect(gag()).toBeUndefined();
    copy(4_010);
    controller.tick(sample(5, 500, 4_016), 4_016);
    expect(gag()).toMatchObject({ id: 2 });

    controller.setReducedMotion(true);
    controller.tick(sample(6, 500, 8_000), 8_000);
    copy(8_010);
    controller.tick(sample(7, 500, 8_016), 8_016);
    expect(gag()).toBeUndefined();
  });

  it("never runs past the cursor to the monitor edge across random move-and-stop trajectories", () => {
    const display = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
    let rng = 12345;
    const rand = () => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return rng / 4294967296;
    };

    for (let trial = 0; trial < 80; trial += 1) {
      const frames: RenderFrame[] = [];
      const controller = new FollowController(
        defaultSettings("darwin"),
        false,
        (frame) => frames.push(frame),
      );
      controller.rendererReady();
      let cx = 300 + rand() * 1300;
      let cy = 150 + rand() * 750;
      let vx = (rand() - 0.5) * 20;
      let vy = (rand() - 0.5) * 20;
      let t = 1_000;
      for (let i = 0; i < 180; i += 1) {
        if (i < 40) {
          if (i % 15 === 0) {
            vx = (rand() - 0.5) * 25;
            vy = (rand() - 0.5) * 25;
          }
          cx = Math.max(100, Math.min(1820, cx + vx));
          cy = Math.max(100, Math.min(980, cy + vy));
        }
        t += 16;
        controller.tick(
          {
            cursor: { x: cx, y: cy },
            displays: [display],
            displayGeneration: 0,
            observedAtMs: t,
            sequence: i + 1,
          },
          t,
        );
        const last = frames.at(-1);
        if (last?.kind === "show" && i >= 40) {
          const dist = Math.hypot(
            last.bounds.x + last.bounds.width / 2 - cx,
            last.bounds.y + last.bounds.height / 2 - cy,
          );
          // With momentum it trails for a moment after a sudden stop.
          expect(
            dist,
            `trial ${trial} step ${i} drifted ${dist.toFixed(1)}px from cursor`,
          ).toBeLessThan(i < 50 ? 200 : 120);
        }
      }
    }
  });

  it("crosses cleanly into a neighboring monitor seam without getting stuck hidden", () => {
    const displays = [
      { id: 2, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } },
      { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
    ];
    const frames: RenderFrame[] = [];
    const controller = new FollowController(
      defaultSettings("darwin"),
      false,
      (frame) => frames.push(frame),
    );
    controller.rendererReady();
    controller.tick(
      {
        cursor: { x: -100, y: 500 },
        displays,
        displayGeneration: 0,
        observedAtMs: 1_000,
        sequence: 1,
      },
      1_000,
    );
    for (let i = 1; i <= 40; i += 1) {
      controller.tick(
        {
          cursor: { x: 20, y: 500 },
          displays,
          displayGeneration: 0,
          observedAtMs: 1_000 + i * 16,
          sequence: i + 1,
        },
        1_000 + i * 16,
      );
    }
    const last = frames.at(-1);
    expect(last?.kind).toBe("show");
    if (last?.kind === "show") {
      expect(last.bounds.x).toBeGreaterThanOrEqual(27);
    }
  });
});
