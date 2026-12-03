// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { describe, expect, it } from "vitest";
import {
  CLIPBOARD_COMEDY_DURATION_MS,
  advanceClipboardComedy,
  classifyClipboardPayload,
  initialClipboardComedyState,
  triggerClipboardComedy,
} from "../../src/domain/clipboard-comedy";

describe("clipboard comedy domain", () => {
  it("classifies concealed formats and secret tokens as secret without needing text", () => {
    expect(
      classifyClipboardPayload({
        formats: ["org.nspasteboard.ConcealedType", "text/plain"],
        concealed: true,
        imageAreaPx: 0,
        text: null,
      }),
    ).toEqual({
      prop: "secret",
      weightTier: "light",
    });

    expect(
      classifyClipboardPayload({
        formats: ["text/plain"],
        concealed: false,
        imageAreaPx: 0,
        text: "ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD",
      }),
    ).toEqual({
      prop: "secret",
      weightTier: "light",
    });

    expect(
      classifyClipboardPayload({
        formats: ["text/plain"],
        concealed: false,
        imageAreaPx: 0,
        text: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
      }),
    ).toEqual({
      prop: "secret",
      weightTier: "light",
    });
  });

  it("classifies images, URLs, code/JSON, and prose with volume-based weight tiers", () => {
    expect(
      classifyClipboardPayload({
        formats: ["image/png"],
        concealed: false,
        imageAreaPx: 400 * 300,
        text: "",
      }),
    ).toEqual({
      prop: "fish",
      weightTier: "light",
    });

    expect(
      classifyClipboardPayload({
        formats: ["image/png"],
        concealed: false,
        imageAreaPx: 2560 * 1440,
        text: "",
      }),
    ).toEqual({
      prop: "fish",
      weightTier: "heavy",
    });

    expect(
      classifyClipboardPayload({
        formats: ["text/plain"],
        concealed: false,
        imageAreaPx: 0,
        text: "https://github.com/subeom/Followmeow/releases/tag/v0.5.0",
      }),
    ).toEqual({
      prop: "link",
      weightTier: "light",
    });

    const mediumJson = JSON.stringify(
      Array.from({ length: 18 }, (_, idx) => ({
        id: idx,
        title: `Followmeow item ${idx}`,
      })),
      null,
      2,
    );
    expect(mediumJson.length).toBeGreaterThanOrEqual(280);
    expect(mediumJson.length).toBeLessThan(2_000);
    expect(
      classifyClipboardPayload({
        formats: ["text/plain"],
        concealed: false,
        imageAreaPx: 0,
        text: mediumJson,
      }),
    ).toEqual({
      prop: "code",
      weightTier: "medium",
    });

    const heavyLog = "2026-12-03 INFO request completed cleanly\n".repeat(70);
    expect(heavyLog.length).toBeGreaterThanOrEqual(2_000);
    expect(
      classifyClipboardPayload({
        formats: ["text/plain"],
        concealed: false,
        imageAreaPx: 0,
        text: heavyLog,
      }),
    ).toEqual({
      prop: "scroll",
      weightTier: "heavy",
    });
  });

  it("advances pop-in bounce, heavy squish/speed cap, 12s decay, and Reduced Motion", () => {
    const triggered = triggerClipboardComedy(
      initialClipboardComedyState(),
      { prop: "scroll", weightTier: "heavy", observedAtMs: 1_000 },
    );

    const popMid = advanceClipboardComedy(triggered, 1_110, false);
    expect(popMid.frame.prop).toBe("scroll");
    expect(popMid.frame.weightTier).toBe("heavy");
    expect(popMid.frame.bounce).toBeGreaterThan(0);
    expect(popMid.frame.squish).toBeGreaterThan(0.3);
    expect(popMid.speedFactor).toBeCloseTo(0.52, 2);
    expect(popMid.heavyWalkCap).toBe(true);

    const activeMid = advanceClipboardComedy(popMid.state, 5_000, false);
    expect(activeMid.frame.envelope).toBe(1);
    expect(activeMid.frame.squish).toBeCloseTo(1, 5);
    expect(activeMid.speedFactor).toBeCloseTo(0.52, 5);
    expect(activeMid.heavyWalkCap).toBe(true);

    const reduced = advanceClipboardComedy(popMid.state, 5_000, true);
    expect(reduced.frame.prop).toBe("scroll");
    expect(reduced.frame.squish).toBe(0);
    expect(reduced.frame.bounce).toBe(0);
    expect(reduced.frame.wobble).toBe(0);
    expect(reduced.speedFactor).toBe(1);
    expect(reduced.heavyWalkCap).toBe(false);

    const expired = advanceClipboardComedy(
      popMid.state,
      1_000 + CLIPBOARD_COMEDY_DURATION_MS + 1,
      false,
    );
    expect(expired.frame).toEqual({
      prop: "none",
      weightTier: "none",
      envelope: 0,
      squish: 0,
      bounce: 0,
      wobble: 0,
    });
    expect(expired.speedFactor).toBe(1);
    expect(expired.heavyWalkCap).toBe(false);
  });
});
