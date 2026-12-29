// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Plays a copy routine on the page's own clock: it moves whichever companion is
// showing and draws the props over it.

import type { ArtStyleChoice } from "../domain/companion-art";
import {
  GAG_DURATION_MS,
  gagPose,
  REST_GAG_POSE,
  type ClipboardGagFrame,
  type GagPose,
} from "../domain/clipboard-gags";
import { gagMarkup } from "./gag-art";

export type GagInput = Readonly<{
  gag: ClipboardGagFrame | null;
  facesRight: boolean;
  glyph: "" | "A" | "한";
  style: ArtStyleChoice;
  reducedMotion: boolean;
}>;

export class GagPlayer {
  private input: GagInput | null = null;
  private running: (ClipboardGagFrame & { startedAt: number }) | null = null;
  private lastId = 0;

  constructor(
    private readonly layer: SVGSVGElement,
    private readonly bodies: readonly (HTMLElement | SVGElement)[],
  ) {}

  // True while a routine needs another animation frame.
  update(input: GagInput, nowMs: number): boolean {
    this.input = input;
    if (input.reducedMotion) {
      this.stop();
      return false;
    }
    if (input.gag !== null && input.gag.id !== this.lastId) {
      this.lastId = input.gag.id;
      this.running = { ...input.gag, startedAt: nowMs };
      this.layer.dataset.style = input.style;
    }
    return this.tick(nowMs);
  }

  tick(nowMs: number): boolean {
    const running = this.running;
    const input = this.input;
    if (running === null || input === null) {
      return false;
    }
    const ms = nowMs - running.startedAt;
    if (ms >= GAG_DURATION_MS[running.kind]) {
      this.stop();
      return false;
    }
    this.pose(gagPose(running.kind, ms), input.facesRight);
    this.layer.innerHTML = gagMarkup(running.kind, ms, {
      facesRight: input.facesRight,
      glyph: input.glyph,
      style: input.style,
    });
    return true;
  }

  stop(): void {
    if (this.running === null) {
      return;
    }
    this.running = null;
    this.layer.innerHTML = "";
    this.pose(REST_GAG_POSE, true);
  }

  private pose(pose: GagPose, facesRight: boolean): void {
    const rest = pose === REST_GAG_POSE;
    const forward = facesRight ? 1 : -1;
    for (const body of this.bodies) {
      // Feet stay on the ground line while the body squashes and leans.
      body.style.transformOrigin = "50% 84.6%";
      body.style.transform = rest
        ? ""
        : `translate(${(pose.dx * forward * 100) / 30}%, ${(pose.dy * 100) / 28}%) ` +
          `rotate(${pose.lean * forward}deg) scale(${pose.sx}, ${pose.sy})`;
      body.style.opacity = rest || pose.alpha === 1 ? "" : String(pose.alpha);
    }
  }
}
