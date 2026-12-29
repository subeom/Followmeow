// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { rigArtStyle } from "../domain/companion-art";
import { isCursorSample } from "../domain/contracts";
import {
  resolveLanguage,
  type LanguageObservation,
} from "../domain/language";
import {
  clampOverlayOriginClearOfCursor,
  desiredOverlayOrigin,
  desiredOverlayOriginForPlacement,
  facesRightTowardCursor,
  findContainingDisplay,
  overlayOriginClearsCursor,
  nudgeOverlayOriginClearOfCursor,
  planCursorAvoidanceRoute,
} from "../domain/geometry";
import {
  advanceFacing,
  facingDirection,
  initialFacingState,
  type FacingState,
} from "../domain/facing";
import { advancePitch, pitchHeading } from "../domain/pitch";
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
  catCoatHex,
  catFarBodyColor,
  catGlyphColorForBody,
} from "../domain/cat-render";
import {
  REST_CLIPBOARD_COMEDY_FRAME,
  advanceClipboardComedy,
  clearClipboardComedy,
  initialClipboardComedyState,
  triggerClipboardComedy,
  type ClipboardComedyEvent,
} from "../domain/clipboard-comedy";
import {
  GAG_DURATION_MS,
  pickClipboardGag,
  type ClipboardGagFrame,
} from "../domain/clipboard-gags";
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
  PURSUIT_GALLOP_END_SPEED,
  PURSUIT_RUN_SPEED,
  PURSUIT_WALK_SPEED,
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

type CachedPursuitRoute = {
  cursor: Point;
  target: Point;
  displayId: number;
  displayGeneration: number;
  size: Readonly<{ width: number; height: number }>;
  gap: number;
  waypoints: readonly Point[];
};

// Deepest cursor contact that is stepped around rather than hidden.
const CURSOR_GRAZE_DIP = 10;
// Classic Cat gait cycles per second at full walking and running speed.
const CAT_CADENCE_HZ = Object.freeze({ walk: 2.4, run: 3.2 });
// Slower sideways movement, in DIP per second at 100% follow speed, does not
// turn the companion round.
const FACING_MIN_SPEED = 20;
const FACING_HOLD_MS = 70;
// How soon the cursor would have to reach the companion for it to dodge.
const DODGE_LOOKAHEAD_MS = 120;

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
  private pursuitRoute: CachedPursuitRoute | null = null;
  private pursuitNeedsReset = true;
  private targetHeading: Point = { x: 1, y: 0 };
  private headingCursorAnchor: Point | null = null;
  private preferredAutoSide: "left" | "right" = "left";
  private facesRight = true;
  private facingState: FacingState = initialFacingState(true);
  private facingStartedAtMs: number | null = null;
  private facingScaleX = 1;
  private turnWantedSinceMs: number | null = null;
  private pitchRadians = 0;
  // Actual speed over the desktop, DIP per second.
  private speed = 0;
  private motion: MotionState = "idle";
  private motionStartedAtMs = 0;
  private automaticLanguage: LanguageObservation | null = null;
  private catLookBackState = initialCatIdleLookBackState();
  private catTailState = initialCatIdleTailState(0x6d2b79f5);
  private catTransitionState = initialCatTransitionState();
  private catGaitPhase = 0;
  private catGaitAtMs: number | null = null;
  private catStartleState = initialCatStartleState();
  private clipboardComedyState = initialClipboardComedyState();
  private clipboardGag:
    | (ClipboardGagFrame & { startedAtMs: number })
    | null = null;
  private gagTurn = 0;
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
  private catColorChangePending = false;

  constructor(
    private settings: AppSettings,
    private reducedMotion: boolean,
    private readonly emit: (frame: RenderFrame) => void,
  ) {
    const initialHex = catCoatHex("hidden", settings.catColor);
    this.catSourceFromColor = initialHex;
    this.catSourceToColor = initialHex;
    this.catRenderedBodyColor = initialHex;
  }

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
    if (this.settings.catColor !== settings.catColor) {
      this.catColorChangePending = true;
    }
    if (!settings.clipboardReaction) {
      this.clipboardComedyState = initialClipboardComedyState();
      this.clipboardGag = null;
    }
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

  noteClipboardEvent(event: ClipboardComedyEvent): void {
    if (!this.settings.clipboardReaction) {
      return;
    }
    this.clipboardComedyState = triggerClipboardComedy(
      this.clipboardComedyState,
      event,
    );
    this.startClipboardGag(event);
  }

  // One routine at a time: copies made while one plays are not queued, and the
  // clipboard already on screen at startup gets no performance.
  private startClipboardGag(event: ClipboardComedyEvent): void {
    const running = this.clipboardGag;
    if (
      this.reducedMotion ||
      event.initialSync === true ||
      (running !== null &&
        event.observedAtMs - running.startedAtMs < GAG_DURATION_MS[running.kind])
    ) {
      return;
    }
    const kind = pickClipboardGag(event.prop, event.weightTier, this.gagTurn);
    if (kind === null) {
      return;
    }
    this.gagTurn += 1;
    this.clipboardGag = {
      kind,
      id: this.gagTurn,
      startedAtMs: event.observedAtMs,
    };
  }

  private currentClipboardGag(nowMs: number): ClipboardGagFrame | null {
    const running = this.clipboardGag;
    return running !== null &&
      !this.reducedMotion &&
      nowMs - running.startedAtMs < GAG_DURATION_MS[running.kind]
      ? { kind: running.kind, id: running.id }
      : null;
  }

  clearClipboardEvent(observedAtMs: number): void {
    this.clipboardComedyState = clearClipboardComedy(
      this.clipboardComedyState,
      observedAtMs,
    );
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
    const sameSideClearOfCursorTip = overlayOriginClearsCursor(
      pursuitState.position,
      current.cursor,
      overlaySize,
      Math.min(2, this.settings.cursorGapDip),
    );
    const holdCalmIdle =
      !initialize &&
      !this.reducedMotion &&
      this.settings.cursorPlacement === "auto" &&
      this.motion === "idle" &&
      !this.catTransitionState.active &&
      Math.hypot(
        target.x - pursuitState.position.x,
        target.y - pursuitState.position.y,
      ) < 3.5 &&
      sameSideClearOfCursorTip;
    const activeTarget = holdCalmIdle ? pursuitState.position : target;
    const cursorSpeed =
      this.lastSample === null || sampleElapsedMs <= 0
        ? 0
        : (Math.hypot(
            current.cursor.x - this.lastSample.cursor.x,
            current.cursor.y - this.lastSample.cursor.y,
          ) *
            1_000) /
          sampleElapsedMs;
    const effectiveTargetSpeed = holdCalmIdle
      ? 0
      : this.settings.cursorPlacement === "auto"
        ? Math.min(targetSpeed, cursorSpeed)
        : targetSpeed;
    let movementX = 0;
    const fixedPlacementFacesRight =
      this.settings.cursorPlacement === "auto"
        ? null
        : facesRightTowardCursor(
            activeTarget,
            current.cursor,
            overlaySize,
            this.settings.cursorPlacement === "topLeft" ||
              this.settings.cursorPlacement === "bottomLeft",
          );
    if (initialize && fixedPlacementFacesRight !== null) {
      this.facingState = initialFacingState(fixedPlacementFacesRight);
      this.facingStartedAtMs = null;
    }
    const firstPursuitTarget = holdCalmIdle
      ? activeTarget
      : this.preparePursuitTarget(
          pursuitState.position,
          activeTarget,
          current,
          display,
          overlaySize,
          initialize,
        );
    if (firstPursuitTarget === null) {
      this.lastSample = current;
      this.previousTarget = { ...activeTarget };
      this.previousTargetAtMs = current.observedAtMs;
      this.emitHide("overlay-unavailable", nowMs);
      return;
    }
    const willMove =
      !initialize &&
      !this.reducedMotion &&
      !holdCalmIdle &&
      (this.motion !== "idle" ||
        Math.hypot(
          activeTarget.x - pursuitState.position.x,
          activeTarget.y - pursuitState.position.y,
        ) > 0.25);
    const comedyStep = this.settings.clipboardReaction
      ? advanceClipboardComedy(
          this.clipboardComedyState,
          nowMs,
          this.reducedMotion,
          willMove,
        )
      : {
          state: initialClipboardComedyState(),
          frame: REST_CLIPBOARD_COMEDY_FRAME,
          speedFactor: 1,
          heavyWalkCap: false,
        };
    this.clipboardComedyState = comedyStep.state;
    const speedMultiplier =
      (this.settings.followSpeedPercent / 100) * comedyStep.speedFactor;
    const clearanceGap = holdCalmIdle
      ? Math.min(2, this.settings.cursorGapDip)
      : this.settings.cursorGapDip;
    // Where the cursor will be shortly, to get out of its way in time.
    const ahead =
      this.lastSample === null || sampleElapsedMs <= 0
        ? current.cursor
        : {
            x: current.cursor.x + ((current.cursor.x - this.lastSample.cursor.x) * DODGE_LOOKAHEAD_MS) / sampleElapsedMs,
            y: current.cursor.y + ((current.cursor.y - this.lastSample.cursor.y) * DODGE_LOOKAHEAD_MS) / sampleElapsedMs,
          };
    for (let index = 0; index < substepCount; index += 1) {
      const pursuitTarget =
        this.activePursuitTarget(pursuitState.position, activeTarget);
      const before = pursuitState.position;
      const step = advancePursuit(pursuitState, {
        target: pursuitTarget,
        targetSpeed: effectiveTargetSpeed,
        elapsedMs: substepMs,
        initialize: initialize && index === 0,
        reducedMotion: this.reducedMotion,
        speedMultiplier,
        forceWalkCap: comedyStep.heavyWalkCap,
        onward: this.routeBeyond(pursuitTarget, activeTarget),
        dodge: !overlayOriginClearsCursor(before, ahead, overlaySize, 0),
        flee: !overlayOriginClearsCursor(before, current.cursor, overlaySize, clearanceGap),
      });
      if (step === null) {
        this.resetMotion();
        this.emitHide("screen-unknown", nowMs);
        return;
      }
      pursuitState = step.state;
      let reached = step.reached;
      // Momentum does not carry it into the cursor: it slides along the edge of
      // the clear area instead.
      if (
        !initialize &&
        !this.reducedMotion &&
        overlayOriginClearsCursor(before, current.cursor, overlaySize, clearanceGap) &&
        !overlayOriginClearsCursor(pursuitState.position, current.cursor, overlaySize, clearanceGap)
      ) {
        pursuitState = slideAlongCursor(before, pursuitState, current.cursor, overlaySize, clearanceGap);
        reached = false;
      }
      if (
        reached &&
        this.pursuitRoute !== null &&
        this.pursuitRoute.waypoints.length > 0 &&
        pointsEqual(pursuitTarget, this.pursuitRoute.waypoints[0]!)
      ) {
        this.pursuitRoute = {
          ...this.pursuitRoute,
          waypoints: this.pursuitRoute.waypoints.slice(1),
        };
      }
      this.pitchRadians =
        this.reducedMotion || initialize
          ? 0
          : advancePitch(
              this.pitchRadians,
              pursuitState.velocity,
              this.settings.companionStyle,
              speedMultiplier,
              substepMs,
            );
      movementX += pursuitState.position.x - before.x;
    }
    this.pursuitState = pursuitState;
    this.pursuitNeedsReset = false;
    this.previousTarget = { ...activeTarget };
    this.previousTargetAtMs = current.observedAtMs;
    this.speed = Math.hypot(pursuitState.velocity.x, pursuitState.velocity.y);

    const requestedFacesRight =
      fixedPlacementFacesRight ?? this.turnDirection(pursuitState, movementX, speedMultiplier, nowMs);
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

    if (
      !overlayOriginClearsCursor(
        pursuitState.position,
        current.cursor,
        overlaySize,
        clearanceGap,
      )
    ) {
      // A fast reversal can graze the gap for a tick. A visible companion steps
      // aside instead of blinking; deep overlaps still hide until clear.
      const aside = this.lastVisualKey?.startsWith("show")
        ? nudgeOverlayOriginClearOfCursor(
            pursuitState.position,
            current.cursor,
            display,
            overlaySize,
            clearanceGap,
            CURSOR_GRAZE_DIP,
          )
        : null;
      if (aside === null) {
        this.lastSample = current;
        this.emitHide("overlay-unavailable", nowMs);
        return;
      }
      // The nudge replaces the momentum that carried it there.
      pursuitState = { ...pursuitState, position: aside, velocity: { x: 0, y: 0 } };
      this.pursuitState = pursuitState;
    }

    const motionState = pursuitState.motionState;
    if (motionState !== this.motion) {
      const wasIdle = this.motion === "idle";
      const isIdle = motionState === "idle";
      this.motion = motionState;
      if (wasIdle !== isIdle) {
        this.motionStartedAtMs = nowMs;
      }
    }
    const phaseMs = Math.max(0, nowMs - this.motionStartedAtMs);
    const cat = this.advanceCatFrame(
      motionState,
      phaseMs,
      nowMs,
      comedyStep.frame,
    );

    const artStyle = rigArtStyle(
      this.settings.companionStyle,
      this.settings.artStyle,
    );
    const gag = this.currentClipboardGag(nowMs);
    const frame: RenderFrame = {
      kind: "show",
      sequence: 0,
      observedAtMs: nowMs,
      bounds: {
        x: pursuitState.position.x,
        y: pursuitState.position.y,
        ...overlaySize,
      },
      // The classic Cat is the default shape of a frame.
      ...(this.settings.companionStyle !== "cat" || artStyle !== null
        ? { companionStyle: this.settings.companionStyle }
        : {}),
      ...(artStyle !== null
        ? { artStyle, catColor: this.settings.catColor }
        : {}),
      catSizePercent: this.settings.catSizePercent,
      opacityPercent: this.settings.opacityPercent,
      motion: motionState,
      facesRight: this.facesRight,
      glyph: this.resolveGlyph(nowMs),
      phaseMs,
      cat,
      ...(gag === null ? {} : { gag }),
    };
    this.lastSample = current;
    this.emitVisual(frame);
  }

  // Turns only for sideways movement that lasts, so a short leg of a detour
  // around the cursor does not spin it round and back.
  private turnDirection(
    state: PursuitState,
    movementX: number,
    speedMultiplier: number,
    nowMs: number,
  ): boolean {
    const facing = this.facingState.facesRight;
    const wanted =
      Math.abs(state.velocity.x) >= FACING_MIN_SPEED * speedMultiplier
        ? facingDirection(facing, movementX)
        : facing;
    if (wanted === facing) {
      this.turnWantedSinceMs = null;
      return facing;
    }
    this.turnWantedSinceMs ??= nowMs;
    return nowMs - this.turnWantedSinceMs >= FACING_HOLD_MS ? wanted : facing;
  }

  private preparePursuitTarget(
    position: Point,
    target: Point,
    sample: CursorSample,
    display: DisplaySnapshot,
    size: Readonly<{ width: number; height: number }>,
    initialize: boolean,
  ): Point | null {
    if (
      initialize ||
      this.reducedMotion ||
      this.settings.cursorPlacement !== "auto"
    ) {
      this.pursuitRoute = null;
      return target;
    }
    if (
      this.pursuitRoute !== null &&
      this.pursuitRoute.displayId === display.id &&
      this.pursuitRoute.displayGeneration === sample.displayGeneration &&
      this.pursuitRoute.size.width === size.width &&
      this.pursuitRoute.size.height === size.height &&
      this.pursuitRoute.gap === this.settings.cursorGapDip &&
      pointsMateriallyEqual(this.pursuitRoute.cursor, sample.cursor) &&
      pointsMateriallyEqual(this.pursuitRoute.target, target)
    ) {
      return this.activePursuitTarget(position, target);
    }

    const plan = planCursorAvoidanceRoute(
      position,
      target,
      sample.cursor,
      display,
      size,
      this.settings.cursorGapDip,
    );
    if (plan.kind === "unavailable") {
      return null;
    }
    this.pursuitRoute = {
      cursor: { ...sample.cursor },
      target: { ...target },
      displayId: display.id,
      displayGeneration: sample.displayGeneration,
      size: { ...size },
      gap: this.settings.cursorGapDip,
      waypoints:
        plan.kind === "waypoint"
          ? plan.waypoints.map((point) => ({ ...point }))
          : [],
    };
    return this.activePursuitTarget(position, target);
  }

  // Path left beyond a route corner, up to the final target.
  private routeBeyond(pursuitTarget: Point, target: Point): number {
    const waypoints = this.pursuitRoute?.waypoints ?? [];
    if (waypoints.length === 0 || !pointsEqual(pursuitTarget, waypoints[0]!)) {
      return 0;
    }
    let length = 0;
    let from = pursuitTarget;
    for (const next of [...waypoints.slice(1), target]) {
      length += Math.hypot(next.x - from.x, next.y - from.y);
      from = next;
    }
    return length;
  }

  private activePursuitTarget(position: Point, target: Point): Point {
    while (
      this.pursuitRoute !== null &&
      this.pursuitRoute.waypoints.length > 0 &&
      pointsEqual(this.pursuitRoute.waypoints[0]!, position)
    ) {
      this.pursuitRoute = {
        ...this.pursuitRoute,
        waypoints: this.pursuitRoute.waypoints.slice(1),
      };
    }
    return this.pursuitRoute?.waypoints[0] ?? target;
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
    if (this.headingCursorAnchor === null) {
      this.headingCursorAnchor = { ...sample.cursor };
    } else {
      const deltaX = sample.cursor.x - this.headingCursorAnchor.x;
      const deltaY = sample.cursor.y - this.headingCursorAnchor.y;
      const distance = Math.hypot(deltaX, deltaY);
      const minimumTravel = this.reducedMotion ? 0.5 : 4.5;
      if (distance >= minimumTravel) {
        let unitX = deltaX / distance;
        let unitY = deltaY / distance;
        if (this.reducedMotion) {
          this.preferredAutoSide = unitX >= 0 ? "left" : "right";
        } else {
          if (Math.abs(deltaX) >= 8 && Math.abs(unitX) >= 0.35) {
            this.preferredAutoSide = unitX > 0 ? "left" : "right";
          }
          if (Math.abs(unitX) < 0.35) {
            unitX =
              this.preferredAutoSide === "left"
                ? Math.max(unitX, 0.35)
                : Math.min(unitX, -0.35);
            const norm = Math.hypot(unitX, unitY);
            unitX /= norm;
            unitY /= norm;
          }
        }
        const blend = this.reducedMotion
          ? 1
          : Math.min(1, Math.max(0.42, (distance - 4.5) / 10));
        const blendedX =
          this.targetHeading.x * (1 - blend) + unitX * blend;
        const blendedY =
          this.targetHeading.y * (1 - blend) + unitY * blend;
        const blendedLength = Math.hypot(blendedX, blendedY);
        this.targetHeading =
          blendedLength > 1e-6
            ? {
                x: blendedX / blendedLength,
                y: blendedY / blendedLength,
              }
            : { x: unitX, y: unitY };
        this.headingCursorAnchor = { ...sample.cursor };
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

  // The classic Cat's legs turn with its speed: slow steps as it sets off and
  // brakes, up to a steady trot and gallop. Switching between walk and run never
  // jumps them. Backing out of a sit holds the pose it started from until the
  // Cat has stood up again.
  private advanceCatGait(
    motion: "idle" | "walk" | "run",
    nowMs: number,
  ): void {
    const seconds =
      this.catGaitAtMs === null
        ? 0
        : Math.min(0.1, Math.max(0, (nowMs - this.catGaitAtMs) / 1000));
    this.catGaitAtMs = nowMs;
    const held =
      this.catTransitionState.active &&
      this.catTransitionState.startedIdleWeight < 1;
    if (motion !== "idle" && !held) {
      const speed = this.speed / (this.settings.followSpeedPercent / 100);
      this.catGaitPhase =
        (this.catGaitPhase + seconds * catCadence(motion, speed)) % 1;
    }
  }

  private advanceCatFrame(
    motion: MotionState,
    phaseMs: number,
    nowMs: number,
    clipboardFrame = REST_CLIPBOARD_COMEDY_FRAME,
  ) {
    const glyph = this.resolveGlyph(nowMs);
    const preset = this.settings.catColor;
    if (glyph !== this.catLastGlyph) {
      const colorChangePending = this.catColorChangePending;
      this.catStartleState = triggerCatStartle(
        this.catStartleState,
        this.catLastGlyph,
        glyph,
        nowMs,
        this.reducedMotion,
      );
      this.catPreviousGlyph = this.catLastGlyph;
      this.catLastGlyph = glyph;
      this.catColorChangePending = false;
      if (!this.catSourceInitialized && glyph !== "hidden") {
        const endpoint = catBodyColor(glyph, 1, glyph, preset);
        this.catSourceFromColor = endpoint;
        this.catSourceToColor = endpoint;
        this.catRenderedBodyColor = endpoint;
        this.catSourceInitialized = true;
        this.catSourceTransitionStartedAtMs = null;
      } else if (
        glyph === "hidden" &&
        preset === "auto" &&
        !colorChangePending
      ) {
        this.catSourceFromColor = this.catRenderedBodyColor;
        this.catSourceToColor = this.catRenderedBodyColor;
        this.catSourceTransitionStartedAtMs = null;
      } else {
        this.catSourceInitialized = true;
        this.catSourceFromColor = this.catRenderedBodyColor;
        this.catSourceToColor = catCoatHex(glyph, preset);
        this.catSourceTransitionStartedAtMs = nowMs;
      }
    } else if (this.catColorChangePending) {
      this.catColorChangePending = false;
      const targetHex = catCoatHex(glyph, preset);
      if (!this.catSourceInitialized || this.reducedMotion) {
        this.catSourceFromColor = targetHex;
        this.catSourceToColor = targetHex;
        this.catRenderedBodyColor = targetHex;
        this.catSourceTransitionStartedAtMs = null;
      } else {
        this.catSourceFromColor = this.catRenderedBodyColor;
        this.catSourceToColor = targetHex;
        this.catSourceTransitionStartedAtMs = nowMs;
      }
    }

    const transitionTarget =
      motion === "idle"
        ? ("idle" as const)
        : motion === "run"
          ? ("run" as const)
          : ("walk" as const);
    this.advanceCatGait(transitionTarget, nowMs);
    const transitionPhase =
      transitionTarget === "idle" ? 0 : this.catGaitPhase;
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
      haloColor: catGlyphColorForBody(startleGlyph, renderedBodyColor),
      previousGlyph: this.catPreviousGlyph,
      startleGlyph,
      sourceTransitionProgress,
      bodyHeadingRadians: pitchHeading(this.pitchRadians, this.facesRight),
      facingScaleX: this.facingScaleX,
      reducedMotion: this.reducedMotion,
      lookBack: lookBackStep.frame,
      tail: tailFrame,
      transition: transitionStep.frame,
      startle: startleStep.frame,
      clipboard: clipboardFrame,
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
    const isCopilot = frame.companionStyle === "copilot";
    const phaseBucket =
      frame.motion === "walk" || frame.motion === "run"
        ? Math.floor(frame.phaseMs / (isCopilot && !frame.cat.reducedMotion ? 32 : 250))
        : 0;
    const copilotIdleBucket =
      isCopilot && !frame.cat.reducedMotion && frame.motion === "idle"
        ? Math.floor(frame.observedAtMs / 45)
        : 0;
    return [
      "show",
      frame.companionStyle ?? "cat",
      frame.artStyle ?? "",
      frame.catColor ?? "",
      Math.round(frame.bounds.x),
      Math.round(frame.bounds.y),
      frame.bounds.width,
      frame.bounds.height,
      frame.catSizePercent,
      frame.opacityPercent,
      frame.motion,
      phaseBucket,
      copilotIdleBucket,
      frame.facesRight ? 1 : 0,
      frame.glyph,
      frame.gag?.id ?? 0,
      JSON.stringify(frame.cat),
    ].join(":");
  }

  private nextSequence(): number {
    return this.lastEmittedSequence + 1;
  }

  private resetMotion(_preservePursuit = false): void {
    this.pursuitState = null;
    this.pursuitRoute = null;
    this.pursuitNeedsReset = true;
    this.previousTarget = null;
    this.previousTargetAtMs = null;
    this.headingCursorAnchor = null;
    this.facingState = initialFacingState(this.facesRight);
    this.facingStartedAtMs = null;
    this.facingScaleX = 1;
    this.turnWantedSinceMs = null;
    this.pitchRadians = 0;
    this.speed = 0;
    this.lastSample = null;
    this.targetHeading = { x: 1, y: 0 };
    this.preferredAutoSide = "left";
    this.facesRight = true;
    this.facingState = initialFacingState(true);
    this.motion = "idle";
    this.motionStartedAtMs = 0;
    this.catLookBackState = initialCatIdleLookBackState();
    this.catTailState = initialCatIdleTailState(0x6d2b79f5);
    this.catTransitionState = initialCatTransitionState();
    this.catGaitPhase = 0;
    this.catGaitAtMs = null;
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

function pointsEqual(left: Point, right: Point): boolean {
  return left.x === right.x && left.y === right.y;
}

// Steps cycle faster as the classic Cat speeds up; speed is at 100% follow speed.
function catCadence(motion: "walk" | "run", speed: number): number {
  if (speed < 5) {
    return 0;
  }
  if (motion === "walk") {
    return CAT_CADENCE_HZ.walk * Math.min(1, Math.max(0.5, Math.sqrt(speed / PURSUIT_WALK_SPEED)));
  }
  const gallop = (speed - PURSUIT_GALLOP_END_SPEED) / (PURSUIT_RUN_SPEED - PURSUIT_GALLOP_END_SPEED);
  return CAT_CADENCE_HZ.walk + (CAT_CADENCE_HZ.run - CAT_CADENCE_HZ.walk) * Math.min(1, Math.max(0, gallop));
}

// Keeps whichever axis of a step stays clear of the cursor and drops the other
// axis, with its momentum.
function slideAlongCursor(
  from: Point,
  state: PursuitState,
  cursor: Point,
  size: Readonly<{ width: number; height: number }>,
  gap: number,
): PursuitState {
  const to = state.position;
  const alongX = { x: to.x, y: from.y };
  if (overlayOriginClearsCursor(alongX, cursor, size, gap)) {
    return { ...state, position: alongX, velocity: { x: state.velocity.x, y: 0 } };
  }
  const alongY = { x: from.x, y: to.y };
  if (overlayOriginClearsCursor(alongY, cursor, size, gap)) {
    return { ...state, position: alongY, velocity: { x: 0, y: state.velocity.y } };
  }
  return { ...state, position: from, velocity: { x: 0, y: 0 } };
}

function pointsMateriallyEqual(left: Point, right: Point): boolean {
  return Math.hypot(left.x - right.x, left.y - right.y) <= 0.25;
}
