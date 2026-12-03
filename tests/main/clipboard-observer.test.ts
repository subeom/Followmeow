// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClipboardObserver } from "../../src/main/clipboard-observer";

describe("clipboard observer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("records the startup clipboard silently and emits only on subsequent changes", () => {
    let currentText = "already-copied-before-launch";
    const onEvent = vi.fn();
    const observer = new ClipboardObserver(
      {
        availableFormats: () => ["text/plain"],
        readText: () => currentText,
        readImageSize: () => ({ width: 0, height: 0 }),
      },
      () => 1_000,
      onEvent,
    );

    observer.start();
    expect(onEvent).not.toHaveBeenCalled();

    vi.advanceTimersByTime(450);
    expect(onEvent).not.toHaveBeenCalled();

    currentText = "https://github.com/subeom/Followmeow";
    vi.advanceTimersByTime(450);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith({
      prop: "link",
      weightTier: "light",
      observedAtMs: 1_000,
    });

    vi.advanceTimersByTime(900);
    expect(onEvent).toHaveBeenCalledTimes(1);
    observer.stop();
  });

  it("never calls readText when a password manager concealed marker is present", () => {
    let formats = ["text/plain"];
    const readText = vi.fn(() => "initial");
    const onEvent = vi.fn();
    const observer = new ClipboardObserver(
      {
        availableFormats: () => formats,
        readText,
        readImageSize: () => ({ width: 0, height: 0 }),
      },
      () => 2_000,
      onEvent,
    );

    observer.start();
    expect(readText).toHaveBeenCalledTimes(1);

    formats = ["org.nspasteboard.ConcealedType", "text/plain"];
    vi.advanceTimersByTime(450);
    expect(readText).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith({
      prop: "secret",
      weightTier: "light",
      observedAtMs: 2_000,
    });

    observer.stop();
  });

  it("handles native isConcealed(), browser image+html copies, and consecutive same-size screenshots", () => {
    let formats = ["text/plain"];
    let concealed = false;
    let text = "baseline";
    let imageProbe: { areaPx: number; digest: string } | null = null;
    const readText = vi.fn(() => text);
    const onEvent = vi.fn();
    let clock = 1_000;
    const observer = new ClipboardObserver(
      {
        availableFormats: () => formats,
        isConcealed: () => concealed,
        readText,
        probeImage: () => imageProbe,
      },
      () => clock,
      onEvent,
    );

    observer.start();
    expect(readText).toHaveBeenCalledTimes(1);

    // 1. Native concealed check triggers secret without calling readText() even when formats is only ["text/plain"]
    concealed = true;
    clock = 1_450;
    vi.advanceTimersByTime(450);
    expect(readText).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenLastCalledWith({
      prop: "secret",
      weightTier: "light",
      observedAtMs: 1_450,
    });

    // 2. Browser "Copy Image" sets ["image/png", "text/html"] with empty plain text -> classifies heavy 4K fish!
    concealed = false;
    formats = ["image/png", "text/html"];
    text = "";
    imageProbe = { areaPx: 3840 * 2160, digest: "png:shot1" };
    clock = 1_900;
    vi.advanceTimersByTime(450);
    expect(onEvent).toHaveBeenLastCalledWith({
      prop: "fish",
      weightTier: "heavy",
      observedAtMs: 1_900,
    });

    // 3. Second consecutive same-size screenshot with different pixel digest triggers fish again!
    imageProbe = { areaPx: 3840 * 2160, digest: "png:shot2" };
    clock = 2_350;
    vi.advanceTimersByTime(450);
    expect(onEvent).toHaveBeenCalledTimes(3);
    expect(onEvent).toHaveBeenLastCalledWith({
      prop: "fish",
      weightTier: "heavy",
      observedAtMs: 2_350,
    });

    observer.stop();
  });

  it("activates overloaded medium/heavy state present at startup and emits clear when clipboard is emptied", () => {
    let formats = ["text/plain"];
    let text = "x".repeat(2_500);
    const onEvent = vi.fn();
    const onClear = vi.fn();
    let clock = 5_000;
    const observer = new ClipboardObserver(
      {
        availableFormats: () => formats,
        readText: () => text,
      },
      () => clock,
      onEvent,
      onClear,
    );

    observer.start();
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith({
      prop: "scroll",
      weightTier: "heavy",
      observedAtMs: 5_000,
      initialSync: true,
    });

    formats = [];
    text = "";
    clock = 5_450;
    vi.advanceTimersByTime(450);
    expect(onClear).toHaveBeenCalledWith(5_450);

    observer.stop();
  });
});
