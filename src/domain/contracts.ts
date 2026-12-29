// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  CLIPBOARD_PROPS,
  CLIPBOARD_WEIGHT_TIERS,
  type ClipboardProp,
  type ClipboardWeightTier,
} from "./clipboard-comedy";
import { CLIPBOARD_GAGS, type ClipboardGag } from "./clipboard-gags";
import {
  ART_STYLE_CHOICES,
  ART_STYLES,
  type ArtStyle,
  type ArtStyleChoice,
} from "./companion-art";
import {
  CAT_COLOR_PRESETS,
  COMPANION_STYLES,
  overlaySizeForPercent,
  type AppSettings,
  type CatColorPreset,
  type CompanionStyle,
  type CursorSample,
  type DisplaySnapshot,
  type HideReason,
  type LanguageGlyph,
  type LanguageMode,
  type MotionState,
  type Point,
  type Rect,
  type RenderFrame,
} from "./types";

const HIDE_REASONS: readonly HideReason[] = [
  "disabled",
  "waiting-renderer",
  "stale-cursor",
  "screen-unknown",
  "topology-changed",
  "overlay-unavailable",
  "quitting",
];
const MOTION_STATES: readonly MotionState[] = ["idle", "walk", "run"];
const LANGUAGE_GLYPHS: readonly LanguageGlyph[] = ["hidden", "A", "한"];
const LANGUAGE_MODES: readonly LanguageMode[] = ["automatic", ...LANGUAGE_GLYPHS];
const CAT_LOOKBACK_PHASES = [
  "rearHold",
  "headTiltLeft",
  "headTiltRight",
  "turning",
  "glanceHold",
  "returning",
] as const;
const CAT_TAIL_MOTIONS = [
  "relaxedSway",
  "tipFlick",
  "curlUnfurl",
  "lazySweep",
  "questionLift",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 0;
}

function hasExactKeys(
  value: Record<string, unknown>,
  expected: string,
): boolean {
  return Object.keys(value).sort().join(",") === expected;
}

function isRange(
  value: unknown,
  minimum: number,
  maximum: number,
): value is number {
  return isFiniteNumber(value) && value >= minimum && value <= maximum;
}

export function isPoint(value: unknown): value is Point {
  return isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y);
}

export function isRect(value: unknown): value is Rect {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.height) &&
    value.width > 0 &&
    value.height > 0
  );
}

export function isDisplaySnapshot(value: unknown): value is DisplaySnapshot {
  return (
    isRecord(value) &&
    isNonNegativeInteger(value.id) &&
    isRect(value.bounds)
  );
}

export function isCursorSample(value: unknown): value is CursorSample {
  return (
    isRecord(value) &&
    isPoint(value.cursor) &&
    Array.isArray(value.displays) &&
    value.displays.every(isDisplaySnapshot) &&
    isNonNegativeInteger(value.displayGeneration) &&
    isFiniteNumber(value.observedAtMs) &&
    value.observedAtMs >= 0 &&
    isNonNegativeInteger(value.sequence)
  );
}

export function isRenderFrame(value: unknown): value is RenderFrame {
  if (!isRecord(value) || !isNonNegativeInteger(value.sequence) || !isFiniteNumber(value.observedAtMs)) {
    return false;
  }

  if (value.kind === "hide") {
    const keys = Object.keys(value).sort();
    return (
      keys.join(",") === "kind,observedAtMs,reason,sequence" &&
      HIDE_REASONS.includes(value.reason as HideReason)
    );
  }

  if (value.kind === "show") {
    const keys = Object.keys(value).sort();
    if (
      typeof value.catSizePercent !== "number" ||
      ![50, 75, 100, 125, 150].includes(value.catSizePercent)
    ) {
      return false;
    }
    const expectedSize = overlaySizeForPercent(value.catSizePercent);
    const rigged = "artStyle" in value || "catColor" in value;
    if (
      rigged &&
      !(
        "companionStyle" in value &&
        value.companionStyle !== "copilot" &&
        ART_STYLES.includes(value.artStyle as ArtStyle) &&
        CAT_COLOR_PRESETS.includes(value.catColor as CatColorPreset)
      )
    ) {
      return false;
    }
    const keyList = keys
      .filter((key) => key !== "artStyle" && key !== "catColor" && key !== "gag")
      .join(",");
    const validKeySet =
      keyList ===
        "bounds,cat,catSizePercent,facesRight,glyph,kind,motion,observedAtMs,opacityPercent,phaseMs,sequence" ||
      (keyList ===
        "bounds,cat,catSizePercent,companionStyle,facesRight,glyph,kind,motion,observedAtMs,opacityPercent,phaseMs,sequence" &&
        COMPANION_STYLES.includes(value.companionStyle as CompanionStyle));
    return (
      validKeySet &&
      isRect(value.bounds) &&
      value.bounds.width === expectedSize.width &&
      value.bounds.height === expectedSize.height &&
      [50, 75, 90, 100].includes(value.opacityPercent as number) &&
      MOTION_STATES.includes(value.motion as MotionState) &&
      typeof value.facesRight === "boolean" &&
      LANGUAGE_GLYPHS.includes(value.glyph as LanguageGlyph) &&
      isFiniteNumber(value.phaseMs) &&
      value.phaseMs >= 0 &&
      (!("gag" in value) || isClipboardGagFrame(value.gag)) &&
      isCatRenderFrame(value.cat)
    );
  }

  function isClipboardGagFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(value, "id,kind") &&
      isNonNegativeInteger(value.id) &&
      CLIPBOARD_GAGS.includes(value.kind as ClipboardGag)
    );
  }

  function isCatRenderFrame(value: unknown): boolean {
    if (!isRecord(value)) {
      return false;
    }
    return (
      hasExactKeys(
        value,
        "bodyColor,bodyHeadingRadians,clipboard,facingScaleX,farBodyColor,haloColor,lookBack,previousGlyph,reducedMotion,sourceTransitionProgress,startle,startleGlyph,tail,transition",
      ) &&
      typeof value.bodyColor === "string" &&
      /^#[0-9A-F]{6}$/i.test(value.bodyColor) &&
      typeof value.farBodyColor === "string" &&
      /^#[0-9A-F]{6}$/i.test(value.farBodyColor) &&
      typeof value.haloColor === "string" &&
      /^#[0-9A-F]{6}$/i.test(value.haloColor) &&
      LANGUAGE_GLYPHS.includes(value.previousGlyph as LanguageGlyph) &&
      LANGUAGE_GLYPHS.includes(value.startleGlyph as LanguageGlyph) &&
      isRange(value.sourceTransitionProgress, 0, 1) &&
      isRange(value.bodyHeadingRadians, -Math.PI, Math.PI) &&
      isRange(value.facingScaleX, 0.8, 1) &&
      typeof value.reducedMotion === "boolean" &&
      isCatLookBackFrame(value.lookBack) &&
      (value.tail === null || isCatTailFrame(value.tail)) &&
      isCatTransitionFrame(value.transition) &&
      isCatStartleFrame(value.startle) &&
      isClipboardComedyFrame(value.clipboard)
    );
  }

  function isClipboardComedyFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(
        value,
        "bounce,envelope,prop,squish,weightTier,wobble",
      ) &&
      CLIPBOARD_PROPS.includes(value.prop as ClipboardProp) &&
      CLIPBOARD_WEIGHT_TIERS.includes(
        value.weightTier as ClipboardWeightTier,
      ) &&
      isRange(value.envelope, 0, 1) &&
      isRange(value.squish, 0, 1) &&
      isRange(value.bounce, 0, 1) &&
      isRange(value.wobble, -1, 1)
    );
  }

  function isCatLookBackFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(
        value,
        "active,amount,directionRight,headTilt,phase,progress,tailActive,tailSway",
      ) &&
      CAT_LOOKBACK_PHASES.includes(
        value.phase as (typeof CAT_LOOKBACK_PHASES)[number],
      ) &&
      isRange(value.progress, 0, 1) &&
      isRange(value.amount, 0, 1) &&
      isRange(value.headTilt, -1, 1) &&
      isRange(value.tailSway, -1, 1) &&
      typeof value.directionRight === "boolean" &&
      typeof value.active === "boolean" &&
      typeof value.tailActive === "boolean"
    );
  }

  function isCatTailFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(value, "active,motion,progress") &&
      CAT_TAIL_MOTIONS.includes(
        value.motion as (typeof CAT_TAIL_MOTIONS)[number],
      ) &&
      isRange(value.progress, 0, 1) &&
      typeof value.active === "boolean"
    );
  }

  function isCatTransitionFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(
        value,
        "active,idleLookBack,idleTail,idleWeight,micro,movingPhase,movingState,progress,targetIdle",
      ) &&
      typeof value.active === "boolean" &&
      isRange(value.progress, 0, 1) &&
      isRange(value.idleWeight, 0, 1) &&
      (value.movingState === "walk" || value.movingState === "run") &&
      isRange(value.movingPhase, 0, 1) &&
      typeof value.targetIdle === "boolean" &&
      isCatTransitionMicroFrame(value.micro) &&
      isCatLookBackFrame(value.idleLookBack) &&
      (value.idleTail === null || isCatTailFrame(value.idleTail))
    );
  }

  function isCatTransitionMicroFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(
        value,
        "active,canonicalProgress,headAlign,localProgress,pawHaunch,quarter,subphase,upperTurn",
      ) &&
      isRange(value.canonicalProgress, 0, 1) &&
      isRange(value.localProgress, 0, 1) &&
      isRange(value.pawHaunch, -1, 1) &&
      isRange(value.upperTurn, -1, 1) &&
      isRange(value.headAlign, -1, 1) &&
      isNonNegativeInteger(value.quarter) &&
      value.quarter <= 2 &&
      isNonNegativeInteger(value.subphase) &&
      value.subphase <= 3 &&
      typeof value.active === "boolean"
    );
  }

  function isCatStartleFrame(value: unknown): boolean {
    return (
      isRecord(value) &&
      hasExactKeys(
        value,
        "active,dorsalLift,haloAlpha,haloScale,horizontalScale,progress,recoilOffsetX",
      ) &&
      typeof value.active === "boolean" &&
      isRange(value.progress, 0, 1) &&
      isRange(value.recoilOffsetX, -0.45, 0) &&
      isRange(value.horizontalScale, 0.92, 1) &&
      isRange(value.dorsalLift, 0, 2.4) &&
      isRange(value.haloScale, 1, 1.12) &&
      isRange(value.haloAlpha, 0, 0.16)
    );
  }

  return false;
}

export function isAppSettings(value: unknown): value is AppSettings {
  return (
    isRecord(value) &&
    Object.keys(value).sort().join(",") ===
      "artStyle,catColor,catSizePercent,clipboardReaction,companionStyle,cursorGapDip,cursorPlacement,enabled,followSpeedPercent,languageMode,launchAtLogin,motionPolicy,opacityPercent,showOverFullScreen" &&
    ART_STYLE_CHOICES.includes(value.artStyle as ArtStyleChoice) &&
    COMPANION_STYLES.includes(value.companionStyle as CompanionStyle) &&
    LANGUAGE_MODES.includes(value.languageMode as LanguageMode) &&
    isFiniteNumber(value.followSpeedPercent) &&
    Number.isInteger(value.followSpeedPercent) &&
    value.followSpeedPercent >= 75 &&
    value.followSpeedPercent <= 150 &&
    isFiniteNumber(value.catSizePercent) &&
    [50, 75, 100, 125, 150].includes(value.catSizePercent) &&
    CAT_COLOR_PRESETS.includes(value.catColor as CatColorPreset) &&
    ["auto", "topLeft", "topRight", "bottomLeft", "bottomRight"].includes(
      value.cursorPlacement as string,
    ) &&
    isFiniteNumber(value.opacityPercent) &&
    [50, 75, 90, 100].includes(value.opacityPercent) &&
    isFiniteNumber(value.cursorGapDip) &&
    [4, 7, 10].includes(value.cursorGapDip) &&
    typeof value.clipboardReaction === "boolean" &&
    typeof value.showOverFullScreen === "boolean" &&
    typeof value.launchAtLogin === "boolean" &&
    (value.motionPolicy === "system" || value.motionPolicy === "reduced")
  );
}
