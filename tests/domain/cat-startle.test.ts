import { describe, expect, it } from "vitest";
import {
  advanceCatStartle,
  applyCatStartlePoint,
  initialCatStartleState,
  triggerCatStartle,
} from "../../src/domain/cat-startle";

describe("Cat source startle", () => {
  it("uses the exact 0/70/160/300 ms source-change envelope", () => {
    const triggered = triggerCatStartle(
      initialCatStartleState(),
      "A",
      "한",
      1000,
      false,
    );
    const at0 = advanceCatStartle(triggered, 1000, false).frame;
    expect(at0).toMatchObject({
      active: true,
      progress: 0,
      recoilOffsetX: 0,
      horizontalScale: 1,
      dorsalLift: 0,
      haloScale: 1,
      haloAlpha: 0,
    });
    const at70 = advanceCatStartle(triggered, 1070, false).frame;
    expect(at70.recoilOffsetX).toBeCloseTo(-0.45, 10);
    expect(at70.horizontalScale).toBeCloseTo(0.92, 10);
    expect(at70.dorsalLift).toBe(0);
    const at160 = advanceCatStartle(triggered, 1160, false).frame;
    expect(at160.recoilOffsetX).toBe(0);
    expect(at160.horizontalScale).toBe(1);
    expect(at160.dorsalLift).toBeCloseTo(2.4, 10);
    expect(at160.haloAlpha).toBeGreaterThan(0);
    const at300 = advanceCatStartle(triggered, 1300, false);
    expect(at300.state.active).toBe(false);
    expect(at300.frame.active).toBe(false);
  });

  it("ignores duplicate and hidden sources and coalesces rapid flips", () => {
    const initial = initialCatStartleState();
    expect(
      triggerCatStartle(initial, "A", "A", 0, false),
    ).toEqual(initial);
    expect(
      triggerCatStartle(initial, "hidden", "한", 0, false),
    ).toEqual(initial);

    const first = triggerCatStartle(initial, "A", "한", 100, false);
    const pending = triggerCatStartle(first, "한", "A", 120, false);
    expect(pending.pending).toBe(true);
    expect(pending.latestGlyph).toBe("A");
    const throttled = advanceCatStartle(pending, 150, false);
    expect(throttled.state.pending).toBe(false);
    expect(throttled.state.active).toBe(true);
    expect(throttled.state.startedAtMs).toBe(150);
  });

  it("clears reaction state for reduced motion", () => {
    const triggered = triggerCatStartle(
      initialCatStartleState(),
      "A",
      "한",
      0,
      false,
    );
    const reduced = advanceCatStartle(triggered, 20, true);
    expect(reduced.state.active).toBe(false);
    expect(reduced.state.pending).toBe(false);
    expect(reduced.frame.active).toBe(false);
  });

  it("deforms dorsal contour and mirrors recoil through the outer body transform", () => {
    const frame = advanceCatStartle(
      triggerCatStartle(
        initialCatStartleState(),
        "A",
        "한",
        0,
        false,
      ),
      160,
      false,
    ).frame;
    const far = applyCatStartlePoint({ x: 14, y: 13 }, frame, false);
    const near = applyCatStartlePoint({ x: 14, y: 13 }, frame, true);
    expect(far.y).toBe(13);
    expect(near.y).toBeGreaterThan(13);
    expect(applyCatStartlePoint({ x: 14, y: 13 }, frame, false).x).toBe(14);
  });
});
