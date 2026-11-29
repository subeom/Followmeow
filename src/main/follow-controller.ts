// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { isCursorSample } from "../domain/contracts";
import {
  resolveLanguage,
  type LanguageObservation,
} from "../domain/language";
import {
  clampOverlayOriginClearOfCursor,
  desiredOverlayOrigin,
  desiredOverlayOriginForPlacement,
  findContainingDisplay,
} from "../domain/geometry";
import {
  SpringFollower,
  TiltSpring,
  TurnTracker,
  TURN_DISPLACEMENT_DIP,
  chooseMotionState,
} from "../domain/motion";
import { evaluateVisibility } from "../domain/policy";
import {
  MAX_FRAME_STEPS,
  overlaySizeForPercent,
  type AppSettings,
  type CursorSample,
  type DisplaySnapshot,
  type HideReason,
  type LanguageGlyph,
  type MotionState,
  type Point,
  type RenderFrame,
} from "../domain/types";

const FIXED_STEP_SECONDS = 1 / 60;

export class FollowController {
  private overlayReady = false;
  private quitting = false;
  private lastEmittedSequence = 0;
  private lastVisualKey: string | null = null;
  private previousDisplayGeneration: number | null = null;
  private lastSample: CursorSample | null = null;
  private follower: SpringFollower | null = null;
  private followerNeedsReset = false;
  private heading: Point = { x: 1, y: 0 };
  private facesRight = true;
  private motion: MotionState = "idle";
  private normalMotionState: Exclude<MotionState, "turn"> = "idle";
  private motionStartedAtMs = 0;
  private lastMovementAtMs = 0;
  private automaticLanguage: LanguageObservation | null = null;
  private readonly turns = new TurnTracker();
  private readonly tilt = new TiltSpring();
  private committedTurnThisFrame = false;

  constructor(
    private settings: AppSettings,
    private reducedMotion: boolean,
    private readonly emit: (frame: RenderFrame) => void,
    private readonly createFollower: (initial: Point) => SpringFollower = (
      initial,
    ) => new SpringFollower(initial),
  ) {}

  rendererReady(): void {
    this.overlayReady = true;
  }

  setSettings(settings: AppSettings): void {
    const placementChanged =
      this.settings.cursorPlacement !== settings.cursorPlacement;
    const geometryChanged =
      this.settings.catSizePercent !== settings.catSizePercent ||
      this.settings.cursorGapDip !== settings.cursorGapDip ||
      placementChanged;
    this.settings = settings;
    if (placementChanged) {
      this.resetMotion();
      return;
    }
    if (geometryChanged) {
      this.followerNeedsReset = true;
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  setAutomaticLanguage(observation: LanguageObservation): void {
    if (
      (observation.glyph === "hidden" ||
        observation.glyph === "A" ||
        observation.glyph === "한") &&
      Number.isFinite(observation.observedAtMs)
    ) {
      this.automaticLanguage = observation;
      return;
    }
    throw new TypeError("invalid automatic language observation");
  }

  refreshAutomaticLanguage(observedAtMs: number): void {
    if (!Number.isFinite(observedAtMs)) {
      throw new TypeError("invalid automatic language freshness");
    }
    this.automaticLanguage = this.automaticLanguage
      ? { ...this.automaticLanguage, observedAtMs }
      : { glyph: "hidden", observedAtMs };
  }

  invalidate(reason: HideReason, nowMs: number): void {
    this.resetMotion();
    this.emitHide(reason, nowMs);
  }

  quit(nowMs: number): void {
    this.quitting = true;
    this.resetMotion();
    this.emitHide("quitting", nowMs);
  }

  tick(sample: unknown, nowMs: number): void {
    this.committedTurnThisFrame = false;
    const decision = evaluateVisibility({
      enabled: this.settings.enabled,
      overlayReady: this.overlayReady,
      quitting: this.quitting,
      nowMs,
      previousDisplayGeneration: this.previousDisplayGeneration,
      sample,
    });
    if (decision.kind === "hide") {
      if (isCursorSample(sample) && decision.reason === "topology-changed") {
        this.previousDisplayGeneration = sample.displayGeneration;
        this.resetMotion(true);
      }
      if (
        decision.reason === "stale-cursor" ||
        decision.reason === "screen-unknown"
      ) {
        this.resetMotion();
      }
      this.emitHide(decision.reason, nowMs);
      return;
    }

    const current = decision.sample;
    const display = findContainingDisplay(current.displays, current.cursor);
    if (display === null) {
      this.emitHide("screen-unknown", nowMs);
      return;
    }

    const sameDisplay =
      this.previousDisplayGeneration === current.displayGeneration;
    if (
      this.previousDisplayGeneration !== null &&
      current.displayGeneration !== this.previousDisplayGeneration
    ) {
      this.resetMotion(true);
    }
    this.previousDisplayGeneration = current.displayGeneration;

    const overlaySize = overlaySizeForPercent(this.settings.catSizePercent);
    const target = this.targetOrigin(current, display, overlaySize);
    if (target === null) {
      this.resetMotion();
      this.emitHide("screen-unknown", nowMs);
      return;
    }

    if (this.follower === null) {
      this.follower = this.createFollower(target);
    } else if (
      !sameDisplay ||
      this.committedTurnThisFrame ||
      this.followerNeedsReset
    ) {
      this.follower.reset(target);
      this.followerNeedsReset = false;
    } else if (this.reducedMotion) {
      if (!this.follower.isSettledAt(target)) {
        this.follower.reset(target);
      }
    } else if (!this.follower.isSettledAt(target)) {
      this.advanceSpring(target, current.observedAtMs);
    }
    const clampedFollower = clampOverlayOriginClearOfCursor(
      this.follower.position,
      current.cursor,
      display,
      overlaySize,
      this.settings.cursorGapDip,
    );
    if (clampedFollower === null) {
      this.resetMotion();
      this.emitHide("screen-unknown", nowMs);
      return;
    }
    if (
      clampedFollower.x !== this.follower.position.x ||
      clampedFollower.y !== this.follower.position.y
    ) {
      this.follower.reset(clampedFollower);
    }

    const previousObservedAtMs =
      this.lastSample === null
        ? current.observedAtMs
        : this.lastSample.observedAtMs;
    const metrics = this.updateMotionMetrics(current, nowMs, target);
    const nextNormalState = chooseMotionState(
      this.normalMotionState,
      metrics,
      this.reducedMotion,
    );
    if (nextNormalState === "turn") {
      throw new Error("normal motion state cannot be turn");
    }
    this.normalMotionState = nextNormalState;
    const turnActive = this.turns.activeAt(nowMs) && !this.reducedMotion;
    const state = turnActive ? "turn" : nextNormalState;
    if (state !== this.motion) {
      this.motion = state;
      this.motionStartedAtMs = nowMs;
    }

    const frame: RenderFrame = {
      kind: "show",
      sequence: 0,
      observedAtMs: nowMs,
      bounds: {
        x: this.follower.position.x,
        y: this.follower.position.y,
        ...overlaySize,
      },
      catSizePercent: this.settings.catSizePercent,
      opacityPercent: this.settings.opacityPercent,
      motion: state,
      facesRight: this.facesRight,
      glyph: this.resolveGlyph(nowMs),
      phaseMs: Math.max(0, nowMs - this.motionStartedAtMs),
      tiltDegrees: this.tilt.step(
        this.follower.velocity,
        current.cursor.y -
          (this.follower.position.y + overlaySize.height / 2),
        current.observedAtMs - previousObservedAtMs,
        this.reducedMotion,
      ),
    };
    this.emitVisual(frame);
  }

  private targetOrigin(
    sample: CursorSample,
    display: DisplaySnapshot,
    overlaySize: Readonly<{ width: number; height: number }>,
  ): Point | null {
    const placement = this.settings.cursorPlacement;
    if (placement !== "auto") {
      const catIsLeft =
        placement === "topLeft" || placement === "bottomLeft";
      this.facesRight = catIsLeft;
      this.heading = { x: catIsLeft ? 1 : -1, y: 0 };
      return clampOverlayOriginClearOfCursor(
        desiredOverlayOriginForPlacement(
          sample.cursor,
          this.heading,
          overlaySize,
          this.settings.cursorGapDip,
          placement,
        ),
        sample.cursor,
        display,
        overlaySize,
        this.settings.cursorGapDip,
        placement,
      );
    }
    if (this.lastSample !== null) {
      const deltaX = sample.cursor.x - this.lastSample.cursor.x;
      const deltaY = sample.cursor.y - this.lastSample.cursor.y;
      const distance = Math.hypot(deltaX, deltaY);
      const previousFacesRight = this.facesRight;
      const desiredFacesRight =
        deltaX > 0 ? true : deltaX < 0 ? false : null;
      const turnWasActive = this.turns.activeAt(sample.observedAtMs);
      const turnActive =
        turnWasActive ||
        this.turns.update(
          deltaX,
          previousFacesRight,
          desiredFacesRight,
          sample.observedAtMs,
        );
      if (
        !turnWasActive &&
        turnActive &&
        desiredFacesRight !== null &&
        previousFacesRight !== desiredFacesRight
      ) {
        this.facesRight = desiredFacesRight;
        this.committedTurnThisFrame = true;
        const candidateLength = Math.hypot(deltaX, deltaY);
        this.heading =
          candidateLength >= 0.5
            ? {
                x: deltaX / candidateLength,
                y: deltaY / candidateLength,
              }
            : {
                x: desiredFacesRight ? 1 : -1,
                y: 0,
              };
      }
      if (
        distance >= 0.5 &&
        !turnWasActive &&
        Math.abs(deltaX) >= TURN_DISPLACEMENT_DIP &&
        desiredFacesRight !== null &&
        desiredFacesRight === this.facesRight
      ) {
        this.heading = { x: deltaX / distance, y: deltaY / distance };
      }
    }
    return clampOverlayOriginClearOfCursor(
      desiredOverlayOrigin(
        sample.cursor,
        this.heading,
        overlaySize,
        this.settings.cursorGapDip,
      ),
      sample.cursor,
      display,
      overlaySize,
      this.settings.cursorGapDip,
      "auto",
    );
  }

  private advanceSpring(target: Point, sampleTimeMs: number): void {
    if (this.follower === null) {
      return;
    }
    if (this.follower.isSettledAt(target)) {
      return;
    }
    const elapsedMs =
      this.lastSample === null
        ? 0
        : Math.max(0, sampleTimeMs - this.lastSample.observedAtMs);
    const stepCount = Math.min(
      MAX_FRAME_STEPS,
      Math.max(1, Math.round(elapsedMs / (FIXED_STEP_SECONDS * 1_000))),
    );
    for (let index = 0; index < stepCount; index += 1) {
      this.follower.step(
        target,
        FIXED_STEP_SECONDS,
        this.settings.followSpeedPercent,
      );
    }
  }

  private updateMotionMetrics(
    sample: CursorSample,
    nowMs: number,
    target: Point,
  ): {
    speed: number;
    displacement: number;
    lag: number;
    stoppedMs: number;
  } {
    const previous = this.lastSample;
    const displacement =
      previous === null
        ? 0
        : Math.hypot(
            sample.cursor.x - previous.cursor.x,
            sample.cursor.y - previous.cursor.y,
          );
    const elapsedMs =
      previous === null
        ? 0
        : Math.max(0, sample.observedAtMs - previous.observedAtMs);
    const speed = elapsedMs > 0 ? (displacement * 1_000) / elapsedMs : 0;
    if (previous === null || speed >= 0.5) {
      this.lastMovementAtMs = nowMs;
    }

    const lag =
      this.follower === null
        ? 0
        : Math.hypot(
            target.x - this.follower.position.x,
            target.y - this.follower.position.y,
          );
    this.lastSample = sample;
    return {
      speed,
      displacement,
      lag,
      stoppedMs: Math.max(0, nowMs - this.lastMovementAtMs),
    };
  }

  private resolveGlyph(nowMs: number): LanguageGlyph {
    return resolveLanguage(
      this.settings.languageMode,
      this.automaticLanguage,
      nowMs,
    );
  }

  private emitHide(reason: HideReason, nowMs: number): void {
    this.emitVisual({
      kind: "hide",
      sequence: 0,
      observedAtMs: nowMs,
      reason,
    });
  }

  private emitVisual(frame: RenderFrame): void {
    const visualKey = this.visualKey(frame);
    if (visualKey === this.lastVisualKey) {
      return;
    }
    const sequence = this.nextSequence();
    this.lastVisualKey = visualKey;
    this.lastEmittedSequence = sequence;
    this.emit({ ...frame, sequence });
  }

  private visualKey(frame: RenderFrame): string {
    if (frame.kind === "hide") {
      return `hide:${frame.reason}`;
    }
    const phaseBucket =
      frame.motion === "walk" || frame.motion === "run"
        ? Math.floor(frame.phaseMs / 250)
        : 0;
    return [
      "show",
      Math.round(frame.bounds.x),
      Math.round(frame.bounds.y),
      frame.bounds.width,
      frame.bounds.height,
      frame.catSizePercent,
      frame.opacityPercent,
      Math.round(frame.tiltDegrees * 100) / 100,
      frame.motion,
      phaseBucket,
      frame.facesRight ? 1 : 0,
      frame.glyph,
    ].join(":");
  }

  private nextSequence(): number {
    return this.lastEmittedSequence + 1;
  }

  private resetMotion(preserveFollower = false): void {
    this.turns.reset();
    this.tilt.reset();
    if (!preserveFollower) {
      this.follower = null;
      this.followerNeedsReset = false;
    } else if (this.follower !== null) {
      this.followerNeedsReset = true;
    }
    this.lastSample = null;
    this.heading = { x: 1, y: 0 };
    this.facesRight = true;
    this.motion = "idle";
    this.normalMotionState = "idle";
    this.motionStartedAtMs = 0;
    this.lastMovementAtMs = 0;
  }
}
