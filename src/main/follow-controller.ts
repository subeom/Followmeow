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
  selectTurnArcCorridor,
} from "../domain/geometry";
import {
  advanceCatIdleLookBack,
  advanceCatIdleTail,
  initialCatIdleLookBackState,
  initialCatIdleTailState,
  type CatIdleLookBackFrame,
  type CatIdleTailFrame,
} from "../domain/cat-idle";
import {
  catBodyColor,
  catBodyColorBlend,
  catFarBodyColor,
  catGlyphColor,
} from "../domain/cat-render";
import {
  advanceCatStartle,
  initialCatStartleState,
  triggerCatStartle,
} from "../domain/cat-startle";
import {
  advanceCatTransition,
  initialCatTransitionState,
} from "../domain/cat-transition";
import {
  SpringFollower,
  TiltSpring,
  TurnArc,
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
  private readonly turnArc = new TurnArc();
  private turnArcRouting = false;
  private catLookBackState = initialCatIdleLookBackState();
  private catTailState = initialCatIdleTailState(0x6d2b79f5);
  private catTransitionState = initialCatTransitionState();
  private catStartleState = initialCatStartleState();
  private catTailPauseAnchorAtMs: number | null = null;
  private catTailLastAnimationAtMs: number | null = null;
  private catLastLookBackFrame: CatIdleLookBackFrame =
    restCatLookBackFrame();
  private catLastTailFrame: CatIdleTailFrame | null = null;
  private catLastGlyph: LanguageGlyph = "hidden";
  private catPreviousGlyph: LanguageGlyph = "hidden";
  private catSourceTransitionStartedAtMs: number | null = null;
  private catSourceInitialized = false;
  private catSourceFromColor = "#F2F3F5";
  private catSourceToColor = "#F2F3F5";
  private catRenderedBodyColor = "#F2F3F5";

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

    const followerPositionBeforeStep =
      this.follower === null ? null : { ...this.follower.position };
    if (this.follower === null) {
      this.follower = this.createFollower(target);
    } else if (
      !sameDisplay ||
      this.followerNeedsReset
    ) {
      this.follower.reset(target);
      this.followerNeedsReset = false;
    } else if (this.reducedMotion) {
      if (!this.follower.isSettledAt(target)) {
        this.follower.reset(target);
      }
    } else if (!this.follower.isSettledAt(target)) {
      this.advanceSpring(
        target,
        current.observedAtMs,
        this.turnArcRouting ? 150 : this.settings.followSpeedPercent,
      );
    }
    if (this.turnArcRouting && followerPositionBeforeStep !== null) {
      this.capTurnFrameMovement(followerPositionBeforeStep);
    }
    const clampedFollower = clampOverlayOriginClearOfCursor(
      this.follower.position,
      current.cursor,
      display,
      overlaySize,
      this.turnArcRouting ? 0 : this.settings.cursorGapDip,
      "auto",
      this.turnArcRouting,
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
      if (this.turnArcRouting) {
        this.resetMotion();
        this.emitHide("screen-unknown", nowMs);
        return;
      }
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
    const phaseMs = Math.max(0, nowMs - this.motionStartedAtMs);
    const cat = this.advanceCatFrame(state, phaseMs, nowMs);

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
      phaseMs,
      tiltDegrees: this.tilt.step(
        this.follower.velocity,
        current.cursor.y -
          (this.follower.position.y + overlaySize.height / 2),
        current.observedAtMs - previousObservedAtMs,
        this.reducedMotion,
      ),
      cat,
    };
    this.emitVisual(frame);
    if (
      this.turnArcRouting &&
      !this.turnArc.activeAt(nowMs) &&
      this.follower.isSettledAt(target)
    ) {
      this.turnArcRouting = false;
    }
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
      if (this.turnArcRouting) {
        this.heading = this.turnArc.headingAt(sample.observedAtMs);
      }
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
        const candidateLength = Math.hypot(deltaX, deltaY);
        const desiredHeading =
          candidateLength >= 0.5
            ? {
                x: deltaX / candidateLength,
                y: deltaY / candidateLength,
              }
            : {
                x: desiredFacesRight ? 1 : -1,
                y: 0,
              };
        if (this.reducedMotion) {
          this.heading = desiredHeading;
          this.turnArcRouting = false;
        } else {
          const corridor = selectTurnArcCorridor(
            sample.cursor,
            display,
            overlaySize,
            this.settings.cursorGapDip,
          );
          if (corridor === null) {
            return null;
          }
          this.turnArc.start(
            this.heading,
            desiredHeading,
            sample.observedAtMs,
            corridor,
          );
          this.turnArcRouting = true;
          this.heading = this.turnArc.headingAt(sample.observedAtMs);
        }
      }
      if (
        distance >= 0.5 &&
        !turnWasActive &&
        !this.turnArcRouting &&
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
      this.turnArc.activeAt(sample.observedAtMs),
    );
  }

  private advanceSpring(
    target: Point,
    sampleTimeMs: number,
    speedPercent = this.settings.followSpeedPercent,
  ): void {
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
      Math.max(
        this.turnArcRouting ? 2 : 1,
        Math.round(elapsedMs / (FIXED_STEP_SECONDS * 1_000)),
      ),
    );
    for (let index = 0; index < stepCount; index += 1) {
      this.follower.step(
        target,
        FIXED_STEP_SECONDS,
        speedPercent,
      );
    }
  }

  private capTurnFrameMovement(previous: Point): void {
    if (this.follower === null) {
      return;
    }
    const dx = this.follower.position.x - previous.x;
    const dy = this.follower.position.y - previous.y;
    const distance = Math.hypot(dx, dy);
    const maximumDistance = 32;
    if (distance <= maximumDistance) {
      return;
    }
    const scale = maximumDistance / distance;
    this.follower.position = {
      x: previous.x + dx * scale,
      y: previous.y + dy * scale,
    };
    this.follower.velocity = {
      x: this.follower.velocity.x * scale,
      y: this.follower.velocity.y * scale,
    };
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

    const lag = this.turnArcRouting
      ? 0
      : (
      this.follower === null
        ? 0
        : Math.hypot(
            target.x - this.follower.position.x,
            target.y - this.follower.position.y,
          )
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

  private advanceCatFrame(
    motion: MotionState,
    phaseMs: number,
    nowMs: number,
  ) {
    const glyph = this.resolveGlyph(nowMs);
    if (glyph !== this.catLastGlyph) {
      this.catStartleState = triggerCatStartle(
        this.catStartleState,
        this.catLastGlyph,
        glyph,
        nowMs,
        this.reducedMotion,
      );
      this.catPreviousGlyph = this.catLastGlyph;
      this.catLastGlyph = glyph;
      if (!this.catSourceInitialized && glyph !== "hidden") {
        const endpoint = catBodyColor(glyph, 1, glyph);
        this.catSourceFromColor = endpoint;
        this.catSourceToColor = endpoint;
        this.catRenderedBodyColor = endpoint;
        this.catSourceInitialized = true;
        this.catSourceTransitionStartedAtMs = null;
      } else if (glyph === "hidden") {
        this.catSourceFromColor = this.catRenderedBodyColor;
        this.catSourceToColor = this.catRenderedBodyColor;
        this.catSourceTransitionStartedAtMs = null;
      } else {
        this.catSourceInitialized = true;
        this.catSourceFromColor = this.catRenderedBodyColor;
        this.catSourceToColor = catBodyColor(glyph, 1, glyph);
        this.catSourceTransitionStartedAtMs = nowMs;
      }
    }

    const transitionTarget =
      motion === "idle"
        ? ("idle" as const)
        : motion === "run"
          ? ("run" as const)
          : ("walk" as const);
    const transitionPhase =
      transitionTarget === "idle"
        ? 0
        : (phaseMs % 750) / 750;
    const transitionStep = advanceCatTransition(
      this.catTransitionState,
      transitionTarget,
      transitionPhase,
      nowMs,
      this.reducedMotion,
      this.catLastLookBackFrame,
      this.catLastTailFrame,
    );
    this.catTransitionState = transitionStep.state;

    const idleAnimation =
      motion === "idle" && !transitionStep.frame.active;
    const animationNow =
      idleAnimation && !this.reducedMotion
        ? Math.floor(nowMs / 75) * 75
        : nowMs;
    const lookBackStep = advanceCatIdleLookBack(
      this.catLookBackState,
      idleAnimation ? "idle" : "walk",
      animationNow,
      this.reducedMotion,
    );
    this.catLookBackState = lookBackStep.state;
    this.catLastLookBackFrame = lookBackStep.frame;

    const startleStep = advanceCatStartle(
      this.catStartleState,
      nowMs,
      this.reducedMotion,
    );
    this.catStartleState = startleStep.state;

    let tailFrame: CatIdleTailFrame | null = null;
    if (startleStep.frame.active && idleAnimation) {
      if (
        this.catTailPauseAnchorAtMs === null &&
        this.catTailLastAnimationAtMs !== null
      ) {
        this.catTailPauseAnchorAtMs = this.catTailLastAnimationAtMs;
      }
    } else {
      if (
        this.catTailPauseAnchorAtMs !== null &&
        this.catTailState.running
      ) {
        const pausedMs = Math.max(
          0,
          animationNow - this.catTailPauseAnchorAtMs,
        );
        this.catTailState = {
          ...this.catTailState,
          startedAtMs: this.catTailState.startedAtMs + pausedMs,
        };
      }
      this.catTailPauseAnchorAtMs = null;
      const tailStep = advanceCatIdleTail(
        this.catTailState,
        idleAnimation ? "idle" : "walk",
        animationNow,
        this.reducedMotion,
      );
      this.catTailState = tailStep.state;
      tailFrame = tailStep.frame.active ? tailStep.frame : null;
      this.catTailLastAnimationAtMs =
        tailFrame === null ? null : animationNow;
    }
    this.catLastTailFrame = tailFrame;

    const sourceTransitionProgress =
      this.catSourceTransitionStartedAtMs === null ||
      this.reducedMotion
        ? 1
        : Math.min(
            1,
            Math.max(
              0,
              (nowMs - this.catSourceTransitionStartedAtMs) / 200,
            ),
          );
    if (sourceTransitionProgress >= 1) {
      this.catPreviousGlyph = this.catLastGlyph;
      this.catSourceTransitionStartedAtMs = null;
    }

    const bodyColor =
      this.catSourceTransitionStartedAtMs === null
        ? this.catRenderedBodyColor
        : catBodyColorBlend(
            this.catSourceFromColor,
            this.catSourceToColor,
            sourceTransitionProgress,
          );
    this.catRenderedBodyColor = bodyColor;
    if (sourceTransitionProgress >= 1) {
      this.catRenderedBodyColor = this.catSourceToColor;
    }
    const renderedBodyColor = this.catRenderedBodyColor;
    const startleGlyph =
      this.catStartleState.latestGlyph === "hidden"
        ? this.catLastGlyph
        : this.catStartleState.latestGlyph;
    return {
      bodyColor: renderedBodyColor,
      farBodyColor: catFarBodyColor(renderedBodyColor),
      haloColor: catGlyphColor(startleGlyph),
      previousGlyph: this.catPreviousGlyph,
      startleGlyph,
      sourceTransitionProgress,
      bodyHeadingRadians: Math.atan2(-this.heading.y, this.heading.x),
      reducedMotion: this.reducedMotion,
      lookBack: lookBackStep.frame,
      tail: tailFrame,
      transition: transitionStep.frame,
      startle: startleStep.frame,
    };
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
      JSON.stringify(frame.cat),
    ].join(":");
  }

  private nextSequence(): number {
    return this.lastEmittedSequence + 1;
  }

  private resetMotion(preserveFollower = false): void {
    this.turns.reset();
    this.turnArc.reset();
    this.turnArcRouting = false;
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
    this.catLookBackState = initialCatIdleLookBackState();
    this.catTailState = initialCatIdleTailState(0x6d2b79f5);
    this.catTransitionState = initialCatTransitionState();
    this.catStartleState = initialCatStartleState();
    this.catTailPauseAnchorAtMs = null;
    this.catTailLastAnimationAtMs = null;
    this.catLastLookBackFrame = restCatLookBackFrame();
    this.catLastTailFrame = null;
    if (this.catSourceTransitionStartedAtMs !== null) {
      this.catRenderedBodyColor = this.catSourceToColor;
      this.catSourceFromColor = this.catSourceToColor;
    }
    this.catSourceTransitionStartedAtMs = null;
  }
}

function restCatLookBackFrame(): CatIdleLookBackFrame {
  return {
    phase: "rearHold",
    progress: 0,
    amount: 0,
    headTilt: 0,
    tailSway: 0,
    directionRight: true,
    active: false,
    tailActive: false,
  };
}
