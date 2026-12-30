// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The classic Cat is redrawn from each frame rather than animated here, so its
// tail's lag and sway follow the frames themselves.

import type { CatTailPose } from "../domain/cat-gait";
import { headingPitch } from "../domain/pitch";
import { TailMotion } from "../domain/tail-motion";
import type { RenderFrame } from "../domain/types";
import { groundVelocity, type WindowSample } from "./companion-canvas";

const WINDOW_MS = 120;

export class ClassicTail {
  private motion = new TailMotion();
  private samples: WindowSample[] = [];
  private lastMs: number | null = null;
  private direction: 1 | -1 = 1;
  private runWeight = 0;

  // The tail for this frame; undefined (and forgotten) for other companions,
  // hidden frames and reduced motion.
  update(frame: RenderFrame, nowMs: number): CatTailPose | undefined {
    if (
      frame.kind === "hide" ||
      (frame.companionStyle ?? "cat") !== "cat" ||
      frame.artStyle !== undefined ||
      frame.cat.reducedMotion
    ) {
      this.reset();
      return undefined;
    }
    const direction = frame.facesRight ? 1 : -1;
    if (this.lastMs !== null && direction !== this.direction) this.motion.turn();
    this.direction = direction;
    const last = this.samples.at(-1);
    if (last !== undefined && Math.hypot(frame.bounds.x - last.x, frame.bounds.y - last.y) > 200) {
      this.samples = [];
    }
    this.samples.push({ at: nowMs, x: frame.bounds.x, y: frame.bounds.y });
    while (this.samples.length > 1 && this.samples[0]!.at < nowMs - WINDOW_MS) this.samples.shift();
    const units = Math.max(0.1, Math.min(frame.bounds.width / 30, frame.bounds.height / 28));
    const velocity = groundVelocity(this.samples, nowMs);
    const seconds = this.lastMs === null ? 0 : Math.max(0, Math.min(0.1, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    const moving = frame.motion !== "idle";
    this.runWeight += ((frame.motion === "run" ? 1 : 0) - this.runWeight) * (1 - Math.exp(-9 * seconds));
    const tail = this.motion.step(
      {
        forward: (velocity.x / units) * direction,
        rise: -velocity.y / units,
        pitch: headingPitch(frame.cat.bodyHeadingRadians),
        facing: direction,
        phase: frame.cat.transition.movingPhase,
        moveWeight: moving ? 1 : 0,
        runWeight: this.runWeight,
        timeSec: nowMs / 1000,
        sit: moving ? 0 : 1,
      },
      seconds,
    );
    return { runWeight: this.runWeight, tail };
  }

  private reset(): void {
    this.motion = new TailMotion();
    this.samples = [];
    this.lastMs = null;
    this.runWeight = 0;
  }
}
