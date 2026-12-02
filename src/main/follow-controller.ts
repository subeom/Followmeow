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
  advanceFacing,
  advanceCatLean,
  facingDirection,
  initialFacingState,
  type FacingState,
} from "../domain/facing";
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
  advancePursuit,
  initialPursuitState,
  PURSUIT_FRAME_CAP_MS,
  type PursuitState,
} from "../domain/pursuit";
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

export class FollowController {
  private overlayReady = false;
  private quitting = false;
  private lastEmittedSequence = 0;
  private lastVisualKey: string | null = null;
  private previousDisplayGeneration: number | null = null;
  private lastSample: CursorSample | null = null;
  private pursuitState: PursuitState | null = null;
  private previousTarget: Point | null = null;
  private previousTargetAtMs: number | null = null;
  private pursuitNeedsReset = true;
  private targetHeading: Point = { x: 1, y: 0 };
  private facesRight = true;
  private facingState: FacingState = initialFacingState(true);
  private facingStartedAtMs: number | null = null;
  private facingScaleX = 1;
  private catLeanHeadingRadians = 0;
  private motion: MotionState = "idle";
  private motionStartedAtMs = 0;
  private automaticLanguage: LanguageObservation | null = null;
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
      this.pursuitNeedsReset = true;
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

    const targetElapsedMs =
      this.previousTargetAtMs === null
        ? 0
        : Math.max(0, current.observedAtMs - this.previousTargetAtMs);
    const targetSpeed =
      this.previousTarget === null || targetElapsedMs <= 0
        ? 0
        : (
            Math.hypot(
              target.x - this.previousTarget.x,
              target.y - this.previousTarget.y,
            ) *
            1_000
          ) / targetElapsedMs;
    const sampleElapsedMs =
      this.lastSample === null
        ? 0
        : Math.max(0, current.observedAtMs - this.lastSample.observedAtMs);
    const substepCount = Math.max(
      1,
      Math.min(
        MAX_FRAME_STEPS,
        sampleElapsedMs <= 0
          ? 1
          : Math.round(sampleElapsedMs / PURSUIT_FRAME_CAP_MS),
      ),
    );
    const substepMs =
      sampleElapsedMs <= 0
        ? 0
        : Math.min(PURSUIT_FRAME_CAP_MS, sampleElapsedMs / substepCount);
    const initialize =
      this.pursuitState === null ||
      this.pursuitNeedsReset ||
      !sameDisplay;
    let pursuitState =
      this.pursuitState ?? initialPursuitState(target);
    let movementX = 0;
    const fixedPlacementFacesRight =
      this.settings.cursorPlacement === "auto"
        ? null
        : this.settings.cursorPlacement === "topLeft" ||
          this.settings.cursorPlacement === "bottomLeft";
    if (initialize && fixedPlacementFacesRight !== null) {
      this.facingState = initialFacingState(fixedPlacementFacesRight);
      this.facingStartedAtMs = null;
      this.catLeanHeadingRadians =
        fixedPlacementFacesRight ? 0 : Math.PI;
    }
    const leanFacesRight =
      fixedPlacementFacesRight ??
      facingDirection(
        this.facingState.facesRight,
        target.x - pursuitState.position.x,
      );
    for (let index = 0; index < substepCount; index += 1) {
      const step = advancePursuit(pursuitState, {
        target,
        targetSpeed,
        elapsedMs: substepMs,
        initialize: initialize && index === 0,
        reducedMotion: this.reducedMotion,
        speedMultiplier: this.settings.followSpeedPercent / 100,
      });
      if (step === null) {
        this.resetMotion();
        this.emitHide("screen-unknown", nowMs);
        return;
      }
      pursuitState = step.state;
      this.catLeanHeadingRadians = advanceCatLean(
        this.catLeanHeadingRadians,
        {
          x: pursuitState.position.x + overlaySize.width / 2,
          y: -(pursuitState.position.y + overlaySize.height / 2),
        },
        { x: current.cursor.x, y: -current.cursor.y },
        substepMs,
        pursuitState.motionState !== "idle",
        this.reducedMotion,
        leanFacesRight,
      );
      movementX += step.movement.x;
    }
    this.pursuitState = pursuitState;
    this.pursuitNeedsReset = false;
    this.previousTarget = { ...target };
    this.previousTargetAtMs = current.observedAtMs;

    const requestedFacesRight =
      fixedPlacementFacesRight ??
      facingDirection(this.facingState.facesRight, movementX);
    if (
      !this.facingState.turning &&
      requestedFacesRight !== this.facingState.facesRight
    ) {
      this.facingStartedAtMs = nowMs;
    }
    const facingElapsedMs =
      this.facingStartedAtMs === null
        ? 0
        : Math.max(0, nowMs - this.facingStartedAtMs);
    const facing = advanceFacing(
      this.facingState,
      requestedFacesRight,
      facingElapsedMs,
      this.reducedMotion,
    );
    this.facingState = facing.state;
    this.facesRight = facing.frame.facesRight;
    this.facingScaleX = facing.frame.horizontalScale;
    if (!facing.frame.turning) {
      this.facingStartedAtMs = null;
    }

    const motionState = pursuitState.motionState;
    if (motionState !== this.motion) {
      this.motion = motionState;
      this.motionStartedAtMs = nowMs;
    }
    const phaseMs = Math.max(0, nowMs - this.motionStartedAtMs);
    const cat = this.advanceCatFrame(motionState, phaseMs, nowMs);

    const frame: RenderFrame = {
      kind: "show",
      sequence: 0,
      observedAtMs: nowMs,
      bounds: {
        x: pursuitState.position.x,
        y: pursuitState.position.y,
        ...overlaySize,
      },
      catSizePercent: this.settings.catSizePercent,
      opacityPercent: this.settings.opacityPercent,
      motion: motionState,
      facesRight: this.facesRight,
      glyph: this.resolveGlyph(nowMs),
      phaseMs,
      cat,
    };
    this.lastSample = current;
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
      this.targetHeading = { x: catIsLeft ? 1 : -1, y: 0 };
      return clampOverlayOriginClearOfCursor(
        desiredOverlayOriginForPlacement(
          sample.cursor,
          this.targetHeading,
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
      if (distance >= 0.5) {
        this.targetHeading = {
          x: deltaX / distance,
          y: deltaY / distance,
        };
      }
    }
    return clampOverlayOriginClearOfCursor(
      desiredOverlayOrigin(
        sample.cursor,
        this.targetHeading,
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
      bodyHeadingRadians: this.catLeanHeadingRadians,
      facingScaleX: this.facingScaleX,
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

  private resetMotion(_preservePursuit = false): void {
    this.pursuitState = null;
    this.pursuitNeedsReset = true;
    this.previousTarget = null;
    this.previousTargetAtMs = null;
    this.facingState = initialFacingState(this.facesRight);
    this.facingStartedAtMs = null;
    this.facingScaleX = 1;
    this.catLeanHeadingRadians = this.facesRight ? 0 : Math.PI;
    this.lastSample = null;
    this.targetHeading = { x: 1, y: 0 };
    this.facesRight = true;
    this.facingState = initialFacingState(true);
    this.catLeanHeadingRadians = 0;
    this.motion = "idle";
    this.motionStartedAtMs = 0;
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
