// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { deflateSync } from "node:zlib";
import {
  type CatArtworkName,
  type CatPathCommand,
} from "../domain/cat-artwork";
import {
  REST_CLIPBOARD_COMEDY_FRAME,
  type ClipboardComedyFrame,
  type ClipboardProp,
  type ClipboardWeightTier,
} from "../domain/clipboard-comedy";
import {
  catStyleCoat,
  isAlternateCompanion,
  isLanguageCoat,
  rigArtStyle,
  type ArtStyle,
  type ArtStyleChoice,
  type RigSpecies,
} from "../domain/companion-art";
import { stillRig } from "../domain/companion-motion";
import { CURLED_TAIL } from "../domain/tail-motion";
import { paintCompanion } from "../domain/companion-paint";
import { blockShape, fillCells, fitLabel, type LabelRegion } from "../domain/label-fit";
import {
  applyClipboardLoadPoint,
  buildClipboardPropsModel,
  sourcePropAnchorsForPose,
} from "../domain/cat-props";
import type { CatIdleLookBackFrame } from "../domain/cat-idle";
import {
  catCoatHex,
  catEdgeColorForBody,
  catFarBodyColor,
  catGlyphColorForBody,
  catPose,
  catRenderedPathData,
  catRenderPoint,
} from "../domain/cat-render";
import type { CatStartleFrame } from "../domain/cat-startle";
import {
  applyCatTransitionPoint,
  type CatMovingState,
  type CatTransitionFrame,
} from "../domain/cat-transition";
import {
  COPILOT_CENTER_X,
  COPILOT_CENTER_Y,
  COPILOT_FORM_HALF_H,
  COPILOT_FORM_HALF_W,
  COPILOT_GRADIENT_A,
  COPILOT_GRADIENT_B,
  COPILOT_REST_DX,
  COPILOT_REST_DY,
  COPILOT_SKEW_K,
  copilotFormPathData,
  type CopilotFormPose,
} from "../domain/copilot-motion";
import type {
  AppSettings,
  CatColorPreset,
  CompanionStyle,
  LanguageGlyph,
  PlatformName,
  Point,
  RenderFrame,
} from "../domain/types";
import {
  catPointToSvg,
  toViewModel,
} from "../renderer/view-model";

export type TrayLookBackDirection = "none" | "left" | "right";

export type TrayCatIconState = Readonly<{
  enabled: boolean;
  companionStyle?: CompanionStyle;
  artStyle?: ArtStyle;
  artworkName: CatArtworkName;
  facesRight: boolean;
  glyph: LanguageGlyph;
  lookBackDirection: TrayLookBackDirection;
  catColor?: CatColorPreset;
  clipboardProp?: Exclude<ClipboardProp, "none">;
  clipboardWeight?: Exclude<ClipboardWeightTier, "none">;
}>;

export type TrayPngPair = Readonly<{
  png1x: Buffer;
  png2x: Buffer;
}>;

export type TrayRgbaPair = Readonly<{
  width1x: number;
  height1x: number;
  rgba1x: Buffer;
  width2x: number;
  height2x: number;
  rgba2x: Buffer;
}>;

export const TRAY_MOTION_DWELL_MS = 160;
export const TRAY_TRANSITION_DURATION_MS = 260;
export const TRAY_POSE_MORPH_DURATION_MS = 320;
export const TRAY_TURN_DURATION_MS = 360;
const TRAY_FADE_STEPS = 8;
const TRAY_POSE_MORPH_STEPS = 10;
const TRAY_TURN_STEPS = 12;
const MAX_TRANSITION_FRAME_CACHE = 160;

export type TrayTransitionKind = "turn" | "morph" | "fade";

export function classifyTrayTransition(
  from: TrayCatIconState,
  to: TrayCatIconState,
): TrayTransitionKind {
  if (
    !from.enabled ||
    !to.enabled ||
    (from.companionStyle ?? "cat") !== (to.companionStyle ?? "cat") ||
    from.artStyle !== to.artStyle
  ) {
    return "fade";
  }
  if (from.facesRight !== to.facesRight) {
    return "turn";
  }
  const fromMotion = artworkMotionAndPhase(from.artworkName).motion;
  const toMotion = artworkMotionAndPhase(to.artworkName).motion;
  if (
    (fromMotion === "idle") !== (toMotion === "idle") ||
    (fromMotion === "idle" &&
      toMotion === "idle" &&
      from.lookBackDirection !== to.lookBackDirection)
  ) {
    return "morph";
  }
  return "fade";
}

function transitionTimingForKind(kind: TrayTransitionKind): Readonly<{
  steps: number;
  stepMs: number;
}> {
  if (kind === "turn") {
    return {
      steps: TRAY_TURN_STEPS,
      stepMs: Math.round(TRAY_TURN_DURATION_MS / TRAY_TURN_STEPS),
    };
  }
  if (kind === "morph") {
    return {
      steps: TRAY_POSE_MORPH_STEPS,
      stepMs: Math.round(TRAY_POSE_MORPH_DURATION_MS / TRAY_POSE_MORPH_STEPS),
    };
  }
  return {
    steps: TRAY_FADE_STEPS,
    stepMs: Math.round(TRAY_TRANSITION_DURATION_MS / TRAY_FADE_STEPS),
  };
}

const REST_STARTLE: CatStartleFrame = Object.freeze({
  active: false,
  progress: 0,
  recoilOffsetX: 0,
  horizontalScale: 1,
  dorsalLift: 0,
  haloScale: 1,
  haloAlpha: 0,
});

const LATIN_A_VECTOR: readonly CatPathCommand[] = Object.freeze([
  { type: "move", x: -0.3227, y: 0.3523 },
  { type: "line", x: -0.0707, y: -0.3523 },
  { type: "line", x: 0.0355, y: -0.3523 },
  { type: "line", x: 0.0355, y: -0.227 },
  { type: "line", x: -0.0012, y: -0.227 },
  { type: "line", x: -0.1907, y: 0.3523 },
  { type: "close" },
  { type: "move", x: -0.1949, y: 0.1701 },
  { type: "line", x: -0.1612, y: 0.0728 },
  { type: "line", x: 0.1615, y: 0.0728 },
  { type: "line", x: 0.1951, y: 0.1701 },
  { type: "close" },
  { type: "move", x: 0.1906, y: 0.3523 },
  { type: "line", x: 0.0014, y: -0.227 },
  { type: "line", x: 0.0014, y: -0.3523 },
  { type: "line", x: 0.0709, y: -0.3523 },
  { type: "line", x: 0.3226, y: 0.3523 },
  { type: "close" },
]);

const KOREAN_HAN_VECTOR: readonly CatPathCommand[] = Object.freeze([
  { type: "move", x: 0.1005, y: -0.1955 },
  { type: "line", x: 0.1005, y: -0.2765 },
  { type: "line", x: -0.4155, y: -0.2765 },
  { type: "line", x: -0.4155, y: -0.1955 },
  { type: "close" },
  { type: "move", x: 0.0535, y: -0.0065 },
  {
    type: "cubic",
    x1: 0.0535,
    y1: -0.0985,
    x2: -0.0365,
    y2: -0.1615,
    x: -0.1555,
    y: -0.1615,
  },
  {
    type: "cubic",
    x1: -0.2765,
    y1: -0.1615,
    x2: -0.3665,
    y2: -0.0985,
    x: -0.3665,
    y: -0.0065,
  },
  {
    type: "cubic",
    x1: -0.3665,
    y1: 0.0875,
    x2: -0.2755,
    y2: 0.1485,
    x: -0.1555,
    y: 0.1485,
  },
  {
    type: "cubic",
    x1: -0.0365,
    y1: 0.1485,
    x2: 0.0535,
    y2: 0.0875,
    x: 0.0535,
    y: -0.0065,
  },
  { type: "close" },
  { type: "move", x: -0.0445, y: -0.0065 },
  {
    type: "cubic",
    x1: -0.0445,
    y1: 0.0415,
    x2: -0.0955,
    y2: 0.0695,
    x: -0.1555,
    y: 0.0695,
  },
  {
    type: "cubic",
    x1: -0.2185,
    y1: 0.0695,
    x2: -0.2685,
    y2: 0.0415,
    x: -0.2685,
    y: -0.0065,
  },
  {
    type: "cubic",
    x1: -0.2685,
    y1: -0.0535,
    x2: -0.2185,
    y2: -0.0835,
    x: -0.1555,
    y: -0.0835,
  },
  {
    type: "cubic",
    x1: -0.0955,
    y1: -0.0835,
    x2: -0.0445,
    y2: -0.0535,
    x: -0.0445,
    y: -0.0065,
  },
  { type: "close" },
  { type: "move", x: -0.2865, y: -0.3315 },
  { type: "line", x: -0.0255, y: -0.3315 },
  { type: "line", x: -0.0255, y: -0.4135 },
  { type: "line", x: -0.2865, y: -0.4135 },
  { type: "close" },
  { type: "move", x: 0.2835, y: -0.4335 },
  { type: "line", x: 0.1805, y: -0.4335 },
  { type: "line", x: 0.1805, y: 0.2255 },
  { type: "line", x: 0.2835, y: 0.2255 },
  { type: "line", x: 0.2835, y: -0.0695 },
  { type: "line", x: 0.4155, y: -0.0695 },
  { type: "line", x: 0.4155, y: -0.1545 },
  { type: "line", x: 0.2835, y: -0.1545 },
  { type: "close" },
  { type: "move", x: 0.3095, y: 0.4335 },
  { type: "line", x: 0.3095, y: 0.3515 },
  { type: "line", x: -0.1835, y: 0.3515 },
  { type: "line", x: -0.1835, y: 0.1945 },
  { type: "line", x: -0.2865, y: 0.1945 },
  { type: "line", x: -0.2865, y: 0.4335 },
  { type: "close" },
]);

function companionFields(
  style: CompanionStyle,
  artStyle: ArtStyleChoice,
): Pick<TrayCatIconState, "companionStyle" | "artStyle"> {
  const rigStyle = rigArtStyle(style, artStyle);
  if (rigStyle !== null) {
    return { companionStyle: style, artStyle: rigStyle };
  }
  return style === "cat" ? {} : { companionStyle: style };
}

// Drawn by the rig rather than the classic Cat or Copilot art.
function isRiggedState(state: TrayCatIconState): boolean {
  return (
    state.artStyle !== undefined ||
    isAlternateCompanion(state.companionStyle)
  );
}

export function trayIconStateFromSettings(
  settings: AppSettings,
  current?: TrayCatIconState,
): TrayCatIconState {
  const companionSuffix = companionFields(
    settings.companionStyle,
    settings.artStyle,
  );
  if (!settings.enabled) {
    return {
      enabled: false,
      ...companionSuffix,
      artworkName: "idleNeutral",
      facesRight: true,
      glyph: "hidden",
      lookBackDirection: "none",
      ...(settings.catColor === "auto" ? {} : { catColor: settings.catColor }),
    };
  }
  const fallbackGlyph: LanguageGlyph =
    settings.languageMode === "A" || settings.languageMode === "한"
      ? settings.languageMode
      : settings.languageMode === "hidden"
        ? "hidden"
        : current?.enabled
          ? current.glyph
          : "hidden";
  const preserveClipboard =
    settings.clipboardReaction &&
    current?.enabled === true &&
    current.clipboardProp !== undefined &&
    current.clipboardWeight !== undefined;
  const reduced = settings.motionPolicy === "reduced";
  return {
    enabled: true,
    ...companionSuffix,
    artworkName:
      !reduced && current?.enabled ? current.artworkName : "idleNeutral",
    facesRight: current?.enabled ? current.facesRight : true,
    glyph: fallbackGlyph,
    lookBackDirection:
      !reduced && current?.enabled ? current.lookBackDirection : "none",
    ...(settings.catColor === "auto" ? {} : { catColor: settings.catColor }),
    ...(preserveClipboard
      ? {
          clipboardProp: current.clipboardProp,
          clipboardWeight: current.clipboardWeight,
        }
      : {}),
  };
}

export function trayIconStateFromFrame(
  frame: RenderFrame,
  settings: AppSettings,
  current?: TrayCatIconState,
): TrayCatIconState {
  if (!settings.enabled) {
    return trayIconStateFromSettings(settings);
  }
  if (frame.kind === "hide") {
    return trayIconStateFromSettings(settings, current);
  }
  const canonicalMotion = frame.cat.reducedMotion ? "idle" : frame.motion;
  const canonicalArtwork: CatArtworkName =
    canonicalMotion === "idle"
      ? "idleNeutral"
      : canonicalMotion === "walk"
        ? "walkReach"
        : "runAir";
  const lookBackDirection: TrayLookBackDirection =
    canonicalArtwork === "idleNeutral" && frame.cat.lookBack.amount >= 0.55
      ? frame.cat.lookBack.directionRight
        ? "right"
        : "left"
      : "none";
  const hadClipboard =
    current?.enabled === true && current.clipboardProp !== undefined;
  const hasClipboard =
    settings.clipboardReaction &&
    frame.cat.clipboard.prop !== "none" &&
    frame.cat.clipboard.weightTier !== "none" &&
    frame.cat.clipboard.envelope >= (hadClipboard ? 0.05 : 0.2);
  const companionStyle = frame.companionStyle ?? settings.companionStyle;
  return {
    enabled: true,
    ...companionFields(companionStyle, frame.artStyle ?? settings.artStyle),
    artworkName: canonicalArtwork,
    facesRight: frame.facesRight,
    glyph: frame.glyph,
    lookBackDirection,
    ...(settings.catColor === "auto" ? {} : { catColor: settings.catColor }),
    ...(hasClipboard
      ? {
          clipboardProp: frame.cat.clipboard.prop as Exclude<
            ClipboardProp,
            "none"
          >,
          clipboardWeight: frame.cat.clipboard.weightTier as Exclude<
            ClipboardWeightTier,
            "none"
          >,
        }
      : {}),
  };
}

export function trayIconKey(
  platform: PlatformName,
  state: TrayCatIconState,
): string {
  const companionStyle = state.companionStyle ?? "cat";
  const companionSuffix =
    companionStyle === "cat" && state.artStyle === undefined
      ? ""
      : `:${companionStyle}${state.artStyle === undefined ? "" : `:${state.artStyle}`}`;
  const colorSuffix =
    state.catColor === undefined || state.catColor === "auto"
      ? ""
      : `:${state.catColor}`;
  const clipSuffix =
    state.clipboardProp === undefined
      ? ""
      : `:${state.clipboardProp}:${state.clipboardWeight ?? "light"}`;
  return (
    [
      platform,
      state.enabled ? "1" : "0",
      state.artworkName,
      state.lookBackDirection,
      state.facesRight ? "R" : "L",
      state.glyph,
    ].join(":") +
    companionSuffix +
    colorSuffix +
    clipSuffix
  );
}

export class TrayIconCache<TImage> {
  private readonly imageCache = new Map<string, TImage>();
  private readonly rgbaCache = new Map<string, TrayRgbaPair>();

  constructor(
    private readonly platform: PlatformName,
    private readonly buildImage: (pair: TrayPngPair) => TImage,
  ) {}

  getRgbaPair(state: TrayCatIconState): TrayRgbaPair {
    const key = trayIconKey(this.platform, state);
    const cached = this.rgbaCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const built = renderTrayCatRgbaPair(this.platform, state);
    this.rgbaCache.set(key, built);
    return built;
  }

  get(state: TrayCatIconState): TImage {
    const key = trayIconKey(this.platform, state);
    const cached = this.imageCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const rgba = this.getRgbaPair(state);
    const built = this.buildImage(encodeTrayPngPair(rgba));
    this.imageCache.set(key, built);
    return built;
  }
}

type ActiveTrayAnimation = {
  fromState: TrayCatIconState;
  fromKey: string;
  toState: TrayCatIconState;
  toKey: string;
  kind: TrayTransitionKind;
  progress: number;
};

export class TrayIconTransitioner<TImage> {
  private latestState: TrayCatIconState;
  private committedState: TrayCatIconState;
  private committedKey: string;
  private pendingKey: string | null = null;
  private displayedRgba: TrayRgbaPair;
  private activeAnim: ActiveTrayAnimation | null = null;
  private readonly transitionFrameCache = new Map<
    string,
    Readonly<{ image: TImage; rgba: TrayRgbaPair }>
  >();
  private dwellTimer: ReturnType<typeof setTimeout> | null = null;
  private fadeTimer: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  constructor(
    private readonly platform: PlatformName,
    private readonly cache: TrayIconCache<TImage>,
    private readonly buildImage: (pair: TrayPngPair) => TImage,
    private readonly applyImage: (image: TImage) => void,
    initialState: TrayCatIconState,
  ) {
    this.latestState = initialState;
    this.committedState = initialState;
    this.committedKey = trayIconKey(platform, initialState);
    this.displayedRgba = cache.getRgbaPair(initialState);
  }

  get state(): TrayCatIconState {
    return this.latestState;
  }

  transitionTo(nextState: TrayCatIconState, reducedMotion: boolean): void {
    if (this.destroyed) {
      return;
    }
    this.latestState = nextState;
    const nextKey = trayIconKey(this.platform, nextState);
    if (nextKey === this.committedKey) {
      this.stopDwellTimer();
      if (reducedMotion && this.fadeTimer !== null) {
        this.stopFadeTimer();
        this.displayedRgba = this.cache.getRgbaPair(nextState);
        this.applyImage(this.cache.get(nextState));
      }
      return;
    }

    if (reducedMotion) {
      this.stopDwellTimer();
      this.stopFadeTimer();
      this.committedState = nextState;
      this.committedKey = nextKey;
      this.displayedRgba = this.cache.getRgbaPair(nextState);
      this.applyImage(this.cache.get(nextState));
      return;
    }

    if (isImmediateTrayChange(this.committedState, nextState)) {
      this.stopDwellTimer();
      this.startTransition(nextState, nextKey);
      return;
    }

    if (nextKey === this.pendingKey) {
      return;
    }
    this.stopDwellTimer();
    this.pendingKey = nextKey;
    this.dwellTimer = setTimeout(() => {
      this.dwellTimer = null;
      this.pendingKey = null;
      if (this.destroyed) {
        return;
      }
      this.startTransition(nextState, nextKey);
    }, TRAY_MOTION_DWELL_MS);
  }

  destroy(): void {
    this.destroyed = true;
    this.stopDwellTimer();
    this.stopFadeTimer();
    this.transitionFrameCache.clear();
  }

  private getOrBuildTransitionFrame(
    fromState: TrayCatIconState,
    fromKey: string,
    toState: TrayCatIconState,
    toKey: string,
    step: number,
    totalSteps: number,
  ): Readonly<{ image: TImage; rgba: TrayRgbaPair }> {
    const cacheKey = `${this.platform}|${fromKey}|${toKey}|${step}/${totalSteps}`;
    const cached = this.transitionFrameCache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }
    const rgba = renderTrayTransitionRgbaPair(
      this.platform,
      fromState,
      toState,
      step / totalSteps,
    );
    const entry = {
      image: this.buildImage(encodeTrayPngPair(rgba)),
      rgba,
    };
    if (this.transitionFrameCache.size >= MAX_TRANSITION_FRAME_CACHE) {
      const oldestKey = this.transitionFrameCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.transitionFrameCache.delete(oldestKey);
      }
    }
    this.transitionFrameCache.set(cacheKey, entry);
    return entry;
  }

  private startTransition(nextState: TrayCatIconState, nextKey: string): void {
    const previousAnim = this.activeAnim;
    const startRgba = this.displayedRgba;
    const targetRgba = this.cache.getRgbaPair(nextState);
    this.stopFadeTimer();

    // Direct reversal before anything changed visually: cancel cleanly with zero flicker.
    if (
      previousAnim !== null &&
      previousAnim.fromKey === nextKey &&
      previousAnim.progress === 0 &&
      startRgba === targetRgba
    ) {
      this.committedState = nextState;
      this.committedKey = nextKey;
      return;
    }

    // If interrupting an early unreached animation, classify from the pose actually visible on screen.
    const fromState =
      previousAnim !== null && previousAnim.progress < 0.5
        ? previousAnim.fromState
        : this.committedState;
    const fromKey =
      previousAnim !== null && previousAnim.progress < 0.5
        ? previousAnim.fromKey
        : this.committedKey;

    this.committedState = nextState;
    this.committedKey = nextKey;

    // Direct mid-turn/mid-morph reversal: unwind smoothly along the exact same geometric path!
    if (
      previousAnim !== null &&
      previousAnim.kind !== "fade" &&
      previousAnim.fromKey === nextKey &&
      previousAnim.progress > 0 &&
      previousAnim.progress < 1
    ) {
      const { steps: fullSteps, stepMs } = transitionTimingForKind(
        previousAnim.kind,
      );
      const startProgress = previousAnim.progress;
      const rewindSteps = Math.max(2, Math.round(fullSteps * startProgress));
      const anim: ActiveTrayAnimation = {
        fromState: previousAnim.toState,
        fromKey: previousAnim.toKey,
        toState: nextState,
        toKey: nextKey,
        kind: previousAnim.kind,
        progress: 1 - startProgress,
      };
      this.activeAnim = anim;
      let step = 0;
      this.fadeTimer = setInterval(() => {
        if (this.destroyed) {
          this.stopFadeTimer();
          return;
        }
        step += 1;
        if (step >= rewindSteps) {
          this.stopFadeTimer();
          this.displayedRgba = targetRgba;
          this.applyImage(this.cache.get(nextState));
          return;
        }
        const origProgress = startProgress * (1 - step / rewindSteps);
        anim.progress = 1 - origProgress;
        const rgba = renderTrayTransitionRgbaPair(
          this.platform,
          previousAnim.fromState,
          previousAnim.toState,
          origProgress,
        );
        this.displayedRgba = rgba;
        this.applyImage(this.buildImage(encodeTrayPngPair(rgba)));
      }, stepMs);
      return;
    }

    const kind = classifyTrayTransition(fromState, nextState);
    const { steps: totalSteps, stepMs } = transitionTimingForKind(kind);
    const interruptedMidAnim = previousAnim !== null;
    const anim: ActiveTrayAnimation = {
      fromState,
      fromKey,
      toState: nextState,
      toKey: nextKey,
      kind,
      progress: 0,
    };
    this.activeAnim = anim;
    let step = 0;
    this.fadeTimer = setInterval(() => {
      if (this.destroyed) {
        this.stopFadeTimer();
        return;
      }
      step += 1;
      if (step >= totalSteps) {
        this.stopFadeTimer();
        this.displayedRgba = targetRgba;
        this.applyImage(this.cache.get(nextState));
        return;
      }
      const progress = step / totalSteps;
      anim.progress = progress;
      if (kind === "fade") {
        const eased = smoothstep(progress);
        const blended: TrayRgbaPair = {
          width1x: targetRgba.width1x,
          height1x: targetRgba.height1x,
          rgba1x: blendTrayRgba(startRgba.rgba1x, targetRgba.rgba1x, eased),
          width2x: targetRgba.width2x,
          height2x: targetRgba.height2x,
          rgba2x: blendTrayRgba(startRgba.rgba2x, targetRgba.rgba2x, eased),
        };
        this.displayedRgba = blended;
        this.applyImage(this.buildImage(encodeTrayPngPair(blended)));
        return;
      }

      const cachedFrame = this.getOrBuildTransitionFrame(
        fromState,
        fromKey,
        nextState,
        nextKey,
        step,
        totalSteps,
      );
      if (interruptedMidAnim && step <= 2) {
        const intro = step / 3;
        const smoothed: TrayRgbaPair = {
          width1x: targetRgba.width1x,
          height1x: targetRgba.height1x,
          rgba1x: blendTrayRgba(
            startRgba.rgba1x,
            cachedFrame.rgba.rgba1x,
            intro,
          ),
          width2x: targetRgba.width2x,
          height2x: targetRgba.height2x,
          rgba2x: blendTrayRgba(
            startRgba.rgba2x,
            cachedFrame.rgba.rgba2x,
            intro,
          ),
        };
        this.displayedRgba = smoothed;
        this.applyImage(this.buildImage(encodeTrayPngPair(smoothed)));
        return;
      }
      this.displayedRgba = cachedFrame.rgba;
      this.applyImage(cachedFrame.image);
    }, stepMs);
  }

  private stopDwellTimer(): void {
    this.pendingKey = null;
    if (this.dwellTimer !== null) {
      clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
  }

  private stopFadeTimer(): void {
    this.activeAnim = null;
    if (this.fadeTimer !== null) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }
}

function isImmediateTrayChange(
  previous: TrayCatIconState,
  next: TrayCatIconState,
): boolean {
  return (
    previous.enabled !== next.enabled ||
    (previous.companionStyle ?? "cat") !== (next.companionStyle ?? "cat") ||
    previous.artStyle !== next.artStyle ||
    previous.glyph !== next.glyph ||
    (previous.catColor ?? "auto") !== (next.catColor ?? "auto") ||
    previous.clipboardProp !== next.clipboardProp ||
    previous.clipboardWeight !== next.clipboardWeight
  );
}

export function blendTrayRgba(
  from: Buffer,
  to: Buffer,
  progress: number,
): Buffer {
  const t = Math.min(1, Math.max(0, progress));
  const invT = 1 - t;
  const length = Math.min(from.length, to.length);
  const out = Buffer.alloc(length);
  for (let i = 0; i < length; i += 4) {
    const a0 = from[i + 3]! / 255;
    const a1 = to[i + 3]! / 255;
    const w0 = a0 * invT;
    const w1 = a1 * t;
    const outA = w0 + w1;
    if (outA <= 1e-4) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
    } else {
      out[i] = Math.min(
        255,
        Math.round((from[i]! * w0 + to[i]! * w1) / outA),
      );
      out[i + 1] = Math.min(
        255,
        Math.round((from[i + 1]! * w0 + to[i + 1]! * w1) / outA),
      );
      out[i + 2] = Math.min(
        255,
        Math.round((from[i + 2]! * w0 + to[i + 2]! * w1) / outA),
      );
      out[i + 3] = Math.min(255, Math.round(outA * 255));
    }
  }
  return out;
}

export function renderTrayCatRgbaPair(
  platform: PlatformName,
  state: TrayCatIconState,
): TrayRgbaPair {
  const width1x = platform === "darwin" ? 22 : 16;
  const height1x = platform === "darwin" ? 20 : 16;
  const width2x = width1x * 2;
  const height2x = height1x * 2;
  return {
    width1x,
    height1x,
    rgba1x: rasterizeTrayCatRgba(width1x, height1x, state),
    width2x,
    height2x,
    rgba2x: rasterizeTrayCatRgba(width2x, height2x, state),
  };
}

export function renderTrayTransitionRgbaPair(
  platform: PlatformName,
  from: TrayCatIconState,
  to: TrayCatIconState,
  progress: number,
): TrayRgbaPair {
  const width1x = platform === "darwin" ? 22 : 16;
  const height1x = platform === "darwin" ? 20 : 16;
  const width2x = width1x * 2;
  const height2x = height1x * 2;
  return {
    width1x,
    height1x,
    rgba1x: rasterizeTrayTransitionRgba(width1x, height1x, from, to, progress),
    width2x,
    height2x,
    rgba2x: rasterizeTrayTransitionRgba(width2x, height2x, from, to, progress),
  };
}

export function encodeTrayPngPair(pair: TrayRgbaPair): TrayPngPair {
  return {
    png1x: encodePng(pair.rgba1x, pair.width1x, pair.height1x),
    png2x: encodePng(pair.rgba2x, pair.width2x, pair.height2x),
  };
}

export function renderTrayCatPngPair(
  platform: PlatformName,
  state: TrayCatIconState,
): TrayPngPair {
  return encodeTrayPngPair(renderTrayCatRgbaPair(platform, state));
}

function artworkMotionAndPhase(
  artworkName: CatArtworkName,
): Readonly<{ motion: "idle" | "walk" | "run"; phaseMs: number }> {
  switch (artworkName) {
    case "idleRise":
    case "idleNeutral":
    case "idleFall":
      return { motion: "idle", phaseMs: 0 };
    case "walkReach":
      return { motion: "walk", phaseMs: 0 };
    case "walkPass":
      return { motion: "walk", phaseMs: 250 };
    case "walkPush":
      return { motion: "walk", phaseMs: 500 };
    case "runCoil":
      return { motion: "run", phaseMs: 0 };
    case "runAir":
      return { motion: "run", phaseMs: 250 };
    case "runLand":
      return { motion: "run", phaseMs: 500 };
  }
}

function lookBackForState(
  direction: TrayLookBackDirection,
): CatIdleLookBackFrame {
  if (direction === "none") {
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
  return {
    phase: "glanceHold",
    progress: 0.5,
    amount: 1,
    headTilt: 0.6,
    tailSway: 0.35,
    directionRight: direction === "right",
    active: true,
    tailActive: true,
  };
}

type RgbaColor = readonly [number, number, number, number];
type Poly = ReadonlyArray<readonly [number, number]>;

// Reports where an icon put the companion, for label measurements.
export type TrayProbe = (info: Readonly<{
  map: (x: number, y: number) => readonly [number, number];
  // The classic Cat's and Copilot's trunk in icon pixels, and what the classic
  // Cat draws over it; rigged icons leave them to their painting.
  torso: readonly Poly[];
  cover?: readonly Poly[];
}>) => void;
type TrayGlyphMetrics = Readonly<{
  centerX: number;
  centerY: number;
  em: number;
}>;

const glyphMetricsCache = new Map<string, TrayGlyphMetrics>();

function smoothstep(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function makeLookBackFrame(
  amount: number,
  directionRight: boolean,
): CatIdleLookBackFrame {
  const clamped = Math.min(1, Math.max(0, amount));
  if (clamped <= 0.02) {
    return lookBackForState("none");
  }
  return {
    phase: "glanceHold",
    progress: 0.5,
    amount: clamped,
    headTilt: 0.6 * clamped,
    tailSway: 0.35 * clamped,
    directionRight,
    active: true,
    tailActive: true,
  };
}

// catRenderPoint applies lookBack in source space before catBodyPoint mirrors X when facingRight === false.
function makeScreenLookBackFrame(
  screenSigned: number,
  idleFacesRight: boolean,
): CatIdleLookBackFrame {
  const localSigned = screenSigned * (idleFacesRight ? 1 : -1);
  return makeLookBackFrame(Math.abs(localSigned), localSigned >= 0);
}

function signedLookBack(direction: TrayLookBackDirection): number {
  if (direction === "right") {
    return 1;
  }
  if (direction === "left") {
    return -1;
  }
  return 0;
}

function squishForWeight(weight?: Exclude<ClipboardWeightTier, "none">): number {
  if (weight === "heavy") {
    return 1;
  }
  if (weight === "medium") {
    return 0.45;
  }
  return 0;
}

function clipboardFrameForState(state: TrayCatIconState): ClipboardComedyFrame {
  if (
    state.enabled &&
    state.clipboardProp !== undefined &&
    state.clipboardWeight !== undefined
  ) {
    return {
      prop: state.clipboardProp,
      weightTier: state.clipboardWeight,
      envelope: 1,
      squish: squishForWeight(state.clipboardWeight),
      bounce: 0,
      wobble: 0,
    };
  }
  return REST_CLIPBOARD_COMEDY_FRAME;
}

function splitIdleNearCommands(commands: readonly CatPathCommand[]): Readonly<{
  tail: readonly CatPathCommand[];
  body: readonly CatPathCommand[];
}> {
  const firstClose = commands.findIndex((cmd) => cmd.type === "close");
  if (firstClose < 0) {
    return { tail: [], body: commands };
  }
  return {
    tail: commands.slice(0, firstClose + 1),
    body: commands.slice(firstClose + 1),
  };
}

function lerpHexColor(fromHex: string, toHex: string, t: number): string {
  const k = Math.min(1, Math.max(0, t));
  const r0 = Number.parseInt(fromHex.slice(1, 3), 16);
  const g0 = Number.parseInt(fromHex.slice(3, 5), 16);
  const b0 = Number.parseInt(fromHex.slice(5, 7), 16);
  const r1 = Number.parseInt(toHex.slice(1, 3), 16);
  const g1 = Number.parseInt(toHex.slice(3, 5), 16);
  const b1 = Number.parseInt(toHex.slice(5, 7), 16);
  const toByte = (v: number) =>
    Math.min(255, Math.max(0, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(r0 + (r1 - r0) * k)}${toByte(g0 + (g1 - g0) * k)}${toByte(b0 + (b1 - b0) * k)}`;
}

function glyphMetricsForTrayState(
  artworkName: CatArtworkName,
  facesRight: boolean,
  glyph: "A" | "한",
  lookBackDirection: TrayLookBackDirection,
  clipboardWeight?: Exclude<ClipboardWeightTier, "none">,
): TrayGlyphMetrics {
  const key = `${artworkName}:${facesRight ? "R" : "L"}:${glyph}:${lookBackDirection}:${clipboardWeight ?? "none"}`;
  const cached = glyphMetricsCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const { motion, phaseMs } = artworkMotionAndPhase(artworkName);
  const lookBack = lookBackForState(lookBackDirection);
  const headingRadians = facesRight ? 0 : Math.PI;
  const bodyHex = catCoatHex(glyph, "auto");
  const farHex = catFarBodyColor(bodyHex);
  const clipboardFrame: ClipboardComedyFrame =
    clipboardWeight !== undefined
      ? {
          prop: "scroll",
          weightTier: clipboardWeight,
          envelope: 1,
          squish: squishForWeight(clipboardWeight),
          bounce: 0,
          wobble: 0,
        }
      : REST_CLIPBOARD_COMEDY_FRAME;
  const viewModel = toViewModel({
    kind: "show",
    sequence: 1,
    observedAtMs: 0,
    bounds: { x: 0, y: 0, width: 66, height: 62 },
    catSizePercent: 100,
    opacityPercent: 100,
    motion,
    facesRight,
    glyph,
    phaseMs,
    cat: {
      bodyColor: bodyHex,
      farBodyColor: farHex,
      haloColor: catGlyphColorForBody(glyph, bodyHex),
      previousGlyph: glyph,
      startleGlyph: glyph,
      sourceTransitionProgress: 1,
      bodyHeadingRadians: headingRadians,
      facingScaleX: 1,
      reducedMotion: false,
      lookBack,
      tail: null,
      transition: {
        active: false,
        progress: 1,
        idleWeight: motion === "idle" ? 1 : 0,
        movingState: motion === "idle" ? "walk" : motion,
        movingPhase: motion === "idle" ? 0 : phaseMs / 750,
        targetIdle: motion === "idle",
        idleLookBack: lookBack,
        idleTail: null,
        micro: {
          canonicalProgress: 0,
          localProgress: 0,
          pawHaunch: 0,
          upperTurn: 0,
          headAlign: 0,
          quarter: 0,
          subphase: 0,
          active: false,
        },
      },
      startle: REST_STARTLE,
      clipboard: clipboardFrame,
    },
  });
  const glyphScaleFactor = motion === "idle" ? 0.98 : 0.88;
  const metrics: TrayGlyphMetrics = {
    centerX: viewModel.glyphs.centerX,
    centerY: viewModel.glyphs.centerY,
    em: viewModel.glyphs.currentFontSize * glyphScaleFactor,
  };
  glyphMetricsCache.set(key, metrics);
  return metrics;
}

export function rasterizeTrayTransitionRgba(
  width: number,
  height: number,
  from: TrayCatIconState,
  to: TrayCatIconState,
  progress: number,
  probe?: TrayProbe,
): Buffer {
  const clamped = Math.min(1, Math.max(0, progress));
  if (clamped <= 0) {
    return rasterizeTrayCatRgba(width, height, from, probe);
  }
  if (clamped >= 1) {
    return rasterizeTrayCatRgba(width, height, to, probe);
  }
  const kind = classifyTrayTransition(from, to);
  if (kind === "fade") {
    return blendTrayRgba(
      rasterizeTrayCatRgba(width, height, from),
      rasterizeTrayCatRgba(width, height, to),
      smoothstep(clamped),
    );
  }
  if (from.companionStyle === "copilot" && to.companionStyle === "copilot") {
    return rasterizeCopilotTrayTransitionRgba(width, height, from, to, clamped, probe);
  }
  if (isRiggedState(from) || isRiggedState(to)) {
    return blendTrayRgba(
      rasterizeTrayCatRgba(width, height, from),
      rasterizeTrayCatRgba(width, height, to),
      smoothstep(clamped),
    );
  }

  const e = smoothstep(clamped);
  const fromMotion = artworkMotionAndPhase(from.artworkName);
  const toMotion = artworkMotionAndPhase(to.artworkName);
  const idlePose = catPose("idle", 0, false);
  const { tail: idleTailCommands, body: idleBodyCommands } =
    splitIdleNearCommands(idlePose.artwork.near);

  let movingMotion: CatMovingState | null = null;
  let movingPhaseMs = 0;
  let movingFacesRight = to.facesRight;
  let movingWeight = 0;
  let idleWeight = 1;
  let idleFacesRight = to.facesRight;
  let idleScaleX = 1;
  let tailScaleX = 1;
  let idleLookBack = lookBackForState("none");
  let activeMovingStateForGlyph: TrayCatIconState | null = null;

  if (
    fromMotion.motion !== "idle" &&
    toMotion.motion !== "idle" &&
    from.facesRight !== to.facesRight
  ) {
    // Moving L <-> Moving R: smooth turn-through-centered-upright silhouette!
    idleWeight = Math.pow(Math.sin(e * Math.PI), 1.85);
    movingWeight = 1 - idleWeight;
    const firstHalf = e < 0.5;
    const active = firstHalf ? fromMotion : toMotion;
    movingMotion = active.motion as CatMovingState;
    movingPhaseMs = active.phaseMs;
    movingFacesRight = firstHalf ? from.facesRight : to.facesRight;
    idleFacesRight = movingFacesRight;
    idleScaleX = 0.94 + 0.06 * (1 - idleWeight);
    tailScaleX = 0;
    const screenSigned =
      (from.facesRight ? 1 : -1) * Math.cos(e * Math.PI) * 0.7;
    idleLookBack = makeScreenLookBackFrame(screenSigned, idleFacesRight);
    activeMovingStateForGlyph = firstHalf ? from : to;
  } else if (fromMotion.motion === "idle" && toMotion.motion === "idle") {
    idleWeight = 1;
    movingWeight = 0;
    if (from.facesRight !== to.facesRight) {
      // Idle L <-> Idle R: tail sweeps cleanly behind body while shoulders & head swivel smoothly across center!
      const firstHalf = e < 0.5;
      idleFacesRight = firstHalf ? from.facesRight : to.facesRight;
      tailScaleX = Math.abs(Math.cos(e * Math.PI));
      idleScaleX = 1 - 0.14 * Math.sin(e * Math.PI);
      const fromScreen =
        signedLookBack(from.lookBackDirection) * (from.facesRight ? 1 : -1);
      const toScreen =
        signedLookBack(to.lookBackDirection) * (to.facesRight ? 1 : -1);
      const baseScreen = fromScreen * (1 - e) + toScreen * e;
      const swivel =
        (from.facesRight ? 1 : -1) * Math.sin(e * 2 * Math.PI) * 0.35;
      const screenSigned = Math.max(
        -1,
        Math.min(1, baseScreen + swivel * (1 - Math.abs(baseScreen))),
      );
      idleLookBack = makeScreenLookBackFrame(screenSigned, idleFacesRight);
    } else {
      // Same-direction idle look-back sweep
      idleFacesRight = to.facesRight;
      tailScaleX = 1;
      idleScaleX = 1;
      const signed =
        signedLookBack(from.lookBackDirection) * (1 - e) +
        signedLookBack(to.lookBackDirection) * e;
      idleLookBack = makeLookBackFrame(Math.abs(signed), signed >= 0);
    }
  } else if (fromMotion.motion === "idle") {
    // Idle -> Moving (same or opposite direction)
    idleWeight = 1 - e;
    movingWeight = e;
    movingMotion = toMotion.motion as CatMovingState;
    movingPhaseMs = toMotion.phaseMs;
    movingFacesRight = to.facesRight;
    idleFacesRight = from.facesRight;
    idleScaleX = 1;
    tailScaleX =
      from.facesRight !== to.facesRight
        ? Math.max(0, 1 - e / 0.45)
        : idleWeight;
    idleLookBack = makeLookBackFrame(
      lookBackForState(from.lookBackDirection).amount * Math.max(0, 1 - e * 2),
      from.lookBackDirection === "right",
    );
    activeMovingStateForGlyph = to;
  } else {
    // Moving -> Idle (same or opposite direction)
    idleWeight = e;
    movingWeight = 1 - e;
    movingMotion = fromMotion.motion as CatMovingState;
    movingPhaseMs = fromMotion.phaseMs;
    movingFacesRight = from.facesRight;
    idleFacesRight = to.facesRight;
    idleScaleX = 1;
    tailScaleX =
      from.facesRight !== to.facesRight
        ? Math.max(0, (e - 0.55) / 0.45)
        : idleWeight;
    idleLookBack = makeLookBackFrame(
      lookBackForState(to.lookBackDirection).amount * Math.max(0, (e - 0.5) * 2),
      to.lookBackDirection === "right",
    );
    activeMovingStateForGlyph = from;
  }

  const movingPose =
    movingMotion !== null ? catPose(movingMotion, movingPhaseMs, false) : null;

  const sameProp =
    from.clipboardProp !== undefined &&
    from.clipboardProp === to.clipboardProp &&
    from.clipboardWeight !== undefined &&
    from.clipboardWeight === to.clipboardWeight;
  const fromSquish = squishForWeight(from.clipboardWeight);
  const toSquish = squishForWeight(to.clipboardWeight);
  const blendedSquish = fromSquish + (toSquish - fromSquish) * e;
  let clipboardFrame: ClipboardComedyFrame = {
    ...REST_CLIPBOARD_COMEDY_FRAME,
    squish: blendedSquish,
  };
  if (
    sameProp &&
    from.clipboardProp !== undefined &&
    from.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: from.clipboardProp,
      weightTier: from.clipboardWeight,
      envelope: 1,
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    from.clipboardProp !== undefined &&
    from.clipboardWeight !== undefined &&
    to.clipboardProp === undefined
  ) {
    // Prop -> none: fade out smoothly over the full transition instead of disappearing abruptly at e = 0.5.
    clipboardFrame = {
      prop: from.clipboardProp,
      weightTier: from.clipboardWeight,
      envelope: Math.max(0, 1 - e),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    from.clipboardProp === undefined &&
    to.clipboardProp !== undefined &&
    to.clipboardWeight !== undefined
  ) {
    // None -> prop: fade in smoothly over the full transition.
    clipboardFrame = {
      prop: to.clipboardProp,
      weightTier: to.clipboardWeight,
      envelope: Math.max(0, e),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    e < 0.5 &&
    from.clipboardProp !== undefined &&
    from.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: from.clipboardProp,
      weightTier: from.clipboardWeight,
      envelope: Math.max(0, 1 - e * 2),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    e >= 0.5 &&
    to.clipboardProp !== undefined &&
    to.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: to.clipboardProp,
      weightTier: to.clipboardWeight,
      envelope: Math.max(0, (e - 0.5) * 2),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  }

  const trFrame: CatTransitionFrame | null =
    idleWeight > 0.001 && movingWeight > 0.001 && movingMotion !== null
      ? {
          active: true,
          progress: idleWeight,
          idleWeight,
          movingState: movingMotion,
          movingPhase: 0,
          targetIdle: true,
          idleLookBack,
          idleTail: null,
          micro: {
            canonicalProgress: 0,
            localProgress: 0,
            pawHaunch: 0,
            upperTurn: 0,
            headAlign: 0,
            quarter: 0,
            subphase: 0,
            active: false,
          },
        }
      : null;

  const farSvgLayers: Poly[][] = [];
  const nearSvgLayers: Poly[][] = [];
  const torsoSvgPolys: Poly[] = [];
  const coverSvgPolys: Poly[] = [];

  if (movingWeight > 0.001 && movingPose !== null) {
    const movHeading = movingFacesRight ? 0 : Math.PI;
    const mapMov = (part: "far" | "near") => (pt: Point): Point => {
      let rendered = catRenderPoint(pt, movingPose, {
        part,
        facingRight: movingFacesRight,
        facingScaleX: 1,
        headingRadians: movHeading,
        lookBack: lookBackForState("none"),
        tail: null,
        startle: REST_STARTLE,
      });
      if (trFrame !== null) {
        rendered = applyCatTransitionPoint(rendered, trFrame, false);
      }
      return catPointToSvg(applyClipboardLoadPoint(rendered, clipboardFrame));
    };
    farSvgLayers.push(
      flattenPath(catRenderedPathData(movingPose.artwork.far, mapMov("far"))),
    );
    nearSvgLayers.push(
      flattenPath(catRenderedPathData(movingPose.artwork.near, mapMov("near"))),
    );
    torsoSvgPolys.push(
      ...flattenPath(catRenderedPathData(movingPose.artwork.torso, mapMov("near"))),
    );
    coverSvgPolys.push(
      ...flattenPath(catRenderedPathData(movingPose.artwork.cover, mapMov("near"))),
    );
  }

  if (idleWeight > 0.001) {
    const idleHeading = idleFacesRight ? 0 : Math.PI;
    const mapIdle = (part: "far" | "near") => (pt: Point): Point => {
      let rendered = catRenderPoint(pt, idlePose, {
        part,
        facingRight: idleFacesRight,
        facingScaleX: idleScaleX,
        headingRadians: idleHeading,
        lookBack: idleLookBack,
        tail: null,
        startle: REST_STARTLE,
      });
      if (trFrame !== null) {
        rendered = applyCatTransitionPoint(rendered, trFrame, true);
      }
      return catPointToSvg(applyClipboardLoadPoint(rendered, clipboardFrame));
    };
    farSvgLayers.push(
      flattenPath(catRenderedPathData(idlePose.artwork.far, mapIdle("far"))),
    );
    nearSvgLayers.push(
      flattenPath(catRenderedPathData(idleBodyCommands, mapIdle("near"))),
    );
    torsoSvgPolys.push(
      ...flattenPath(catRenderedPathData(idlePose.artwork.torso, mapIdle("near"))),
    );
    coverSvgPolys.push(
      ...flattenPath(catRenderedPathData(idlePose.artwork.cover, mapIdle("near"))),
    );
    if (tailScaleX > 0.04 && idleTailCommands.length > 0) {
      nearSvgLayers.push(
        flattenPath(
          catRenderedPathData(idleTailCommands, (pt: Point): Point => {
            const tuckedPt: Point = {
              x: 15 + (pt.x - 15) * tailScaleX,
              y: pt.y,
            };
            let rendered = catRenderPoint(tuckedPt, idlePose, {
              part: "near",
              facingRight: idleFacesRight,
              facingScaleX: idleScaleX,
              headingRadians: idleHeading,
              lookBack: idleLookBack,
              tail: null,
              startle: REST_STARTLE,
            });
            if (trFrame !== null) {
              rendered = applyCatTransitionPoint(rendered, trFrame, true);
            }
            return catPointToSvg(
              applyClipboardLoadPoint(rendered, clipboardFrame),
            );
          }),
        ),
      );
    }
  }

  // Anchor clipboard props cleanly onto the dominant pose (centered idle torso at midpoint!)
  const useIdleForProps = idleWeight >= 0.52 || movingPose === null;
  const propPose = useIdleForProps ? idlePose : movingPose;
  const propFacesRight = useIdleForProps ? idleFacesRight : movingFacesRight;
  const propHeading = propFacesRight ? 0 : Math.PI;
  const rawPropAnchors = sourcePropAnchorsForPose(propPose);
  const mapPropAnchor = (pt: Point): Point => {
    let rendered = catRenderPoint(pt, propPose, {
      part: "near",
      facingRight: propFacesRight,
      facingScaleX: useIdleForProps ? idleScaleX : 1,
      headingRadians: propHeading,
      lookBack: useIdleForProps ? idleLookBack : lookBackForState("none"),
      tail: null,
      startle: REST_STARTLE,
    });
    if (trFrame !== null) {
      rendered = applyCatTransitionPoint(rendered, trFrame, useIdleForProps);
    }
    return catPointToSvg(applyClipboardLoadPoint(rendered, clipboardFrame));
  };
  const propsModel = buildClipboardPropsModel(clipboardFrame, {
    mouth: mapPropAnchor(rawPropAnchors.mouth),
    faceBridge: mapPropAnchor(rawPropAnchors.faceBridge),
    saddle: mapPropAnchor(rawPropAnchors.saddle),
    facesRight: propFacesRight,
    isIdle: useIdleForProps,
  });

  const parcelPolysSvg = propsModel.parcelPath
    ? flattenPath(propsModel.parcelPath)
    : [];
  const primaryPolysSvg = propsModel.primaryPath
    ? flattenPath(propsModel.primaryPath)
    : [];
  const rawBounds = polygonBounds([
    ...farSvgLayers.flat(),
    ...nearSvgLayers.flat(),
    ...parcelPolysSvg,
    ...primaryPolysSvg,
  ]);
  const maxHalfX = Math.max(
    14.8,
    15 - rawBounds.minX + 0.6,
    rawBounds.maxX - 15 + 0.6,
  );
  const bounds = {
    minX: 15 - maxHalfX,
    maxX: 15 + maxHalfX,
    minY: Math.min(3.2, rawBounds.minY - 0.5),
    maxY: Math.max(25.0, rawBounds.maxY + 0.5),
  };
  const marginPx = Math.max(0.8, Math.min(width, height) * 0.04);
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const scale = Math.min(
    (width - marginPx * 2) / spanX,
    (height - marginPx * 2) / spanY,
  );
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const mapPoint = (x: number, y: number): readonly [number, number] => [
    width / 2 + (x - midX) * scale,
    height / 2 + (y - midY) * scale,
  ];
  const mapPolys = (polys: readonly Poly[]): Poly[] =>
    polys.map((poly) => poly.map(([x, y]) => mapPoint(x, y)));

  const farLayersPx = farSvgLayers.map(mapPolys);
  const nearLayersPx = nearSvgLayers.map(mapPolys);
  const trunkPx = mapPolys(torsoSvgPolys);
  const coverPx = mapPolys(coverSvgPolys);
  probe?.({ map: mapPoint, torso: trunkPx, cover: coverPx });
  const allPolysPx = [...farLayersPx.flat(), ...nearLayersPx.flat()];

  const sub = 4;
  const subW = width * sub;
  const subH = height * sub;
  const subPixels = new Float32Array(subW * subH * 4);
  const strokeMask = new Uint8Array(subW * subH);
  const farMask = new Uint8Array(subW * subH);
  const nearMask = new Uint8Array(subW * subH);
  const glyphMask = new Uint8Array(subW * subH);

  const fromBodyHex = catCoatHex(from.glyph, from.catColor ?? "auto");
  const toBodyHex = catCoatHex(to.glyph, to.catColor ?? "auto");
  const bodyHex = lerpHexColor(fromBodyHex, toBodyHex, e);
  const farHex = catFarBodyColor(bodyHex);
  const edgeHex = catEdgeColorForBody(bodyHex);
  const strokeHalfPx = Math.max(0.65, 0.52 * scale);

  // Outer silhouette border underneath opaque union fills -> crisp border, zero internal seams!
  paintStrokedPolygons(strokeMask, subW, subH, sub, allPolysPx, strokeHalfPx);
  compositeMask(subPixels, strokeMask, hexToRgba(edgeHex, 1));

  for (const layer of farLayersPx) {
    paintUnionPolygonsOr(farMask, subW, subH, sub, layer);
  }
  compositeMask(subPixels, farMask, hexToRgba(farHex, 1));

  for (const layer of nearLayersPx) {
    paintUnionPolygonsOr(nearMask, subW, subH, sub, layer);
  }
  compositeMask(subPixels, nearMask, hexToRgba(bodyHex, 1));

  // Crisp upright glyph smoothly gliding along the torso center, on the trunk
  // alone: clear of the head and a tucked paw, and only on pixels mostly trunk.
  const allowed = new Uint8Array(subW * subH);
  paintUnionPolygonsOr(allowed, subW, subH, sub, trunkPx);
  const covered = new Uint8Array(subW * subH);
  paintUnionPolygonsOr(covered, subW, subH, sub, coverPx);
  for (let i = 0; i < allowed.length; i += 1) allowed[i] = allowed[i]! & (covered[i]! ^ 1);
  clearThinPixels(allowed, subW, sub);
  const drawGlyph = (glyph: "A" | "한", alpha: number): void => {
    if (alpha <= 0.02) {
      return;
    }
    const resolveBlendedMetrics = (
      artworkName: CatArtworkName,
      facesRight: boolean,
    ): TrayGlyphMetrics => {
      if (from.clipboardWeight === to.clipboardWeight) {
        return glyphMetricsForTrayState(
          artworkName,
          facesRight,
          glyph,
          "none",
          from.clipboardWeight,
        );
      }
      const fromM = glyphMetricsForTrayState(
        artworkName,
        facesRight,
        glyph,
        "none",
        from.clipboardWeight,
      );
      const toM = glyphMetricsForTrayState(
        artworkName,
        facesRight,
        glyph,
        "none",
        to.clipboardWeight,
      );
      return {
        centerX: fromM.centerX + (toM.centerX - fromM.centerX) * e,
        centerY: fromM.centerY + (toM.centerY - fromM.centerY) * e,
        em: fromM.em + (toM.em - fromM.em) * e,
      };
    };
    const idleMetrics = resolveBlendedMetrics("idleNeutral", idleFacesRight);
    let centerX = idleMetrics.centerX;
    let centerY = idleMetrics.centerY;
    let em = idleMetrics.em;
    if (activeMovingStateForGlyph !== null && movingWeight > 0.001) {
      const movMetrics = resolveBlendedMetrics(
        activeMovingStateForGlyph.artworkName,
        movingFacesRight,
      );
      centerX = movMetrics.centerX * movingWeight + idleMetrics.centerX * idleWeight;
      centerY = movMetrics.centerY * movingWeight + idleMetrics.centerY * idleWeight;
      em = movMetrics.em * movingWeight + idleMetrics.em * idleWeight;
    }
    const glyphCommands = glyph === "A" ? LATIN_A_VECTOR : KOREAN_HAN_VECTOR;
    const [halfW, halfH] = GLYPH_HALF[glyph];
    const fit = fitLabel(
      iconRegion(torsoSvgPolys, coverSvgPolys),
      { x: centerX, y: centerY },
      { halfW: halfW * em, halfH: halfH * em, dx: 0, dy: 0 },
    );
    const glyphSvg = catRenderedPathData(glyphCommands, (point: Point) => ({
      x: fit.x + point.x * em * fit.scale,
      y: fit.y + point.y * em * fit.scale,
    }));
    const glyphPolys = mapPolys(flattenPath(glyphSvg));
    glyphMask.fill(0);
    paintFilledPolygonsOr(glyphMask, subW, subH, sub, glyphPolys);
    keepWithin(glyphMask, allowed);
    compositeMask(
      subPixels,
      glyphMask,
      hexToRgba(catGlyphColorForBody(glyph, bodyHex), alpha),
    );
  };

  if (from.glyph === to.glyph) {
    if (from.glyph === "A" || from.glyph === "한") {
      drawGlyph(from.glyph, 1);
    }
  } else {
    if (e < 0.5 && (from.glyph === "A" || from.glyph === "한")) {
      drawGlyph(from.glyph, 1 - e * 2);
    } else if (e >= 0.5 && (to.glyph === "A" || to.glyph === "한")) {
      drawGlyph(to.glyph, (e - 0.5) * 2);
    }
  }

  if (propsModel.opacity > 0.02) {
    const propAlpha = Math.min(1, Math.max(0, propsModel.opacity));
    const propEdgeRgba = hexToRgba("#2B3442", propAlpha);
    const propMask = strokeMask;
    if (propsModel.parcelPath) {
      const parcelPolys = mapPolys(parcelPolysSvg);
      paintFilledPolygons(propMask, subW, subH, sub, parcelPolys);
      compositeMask(
        subPixels,
        propMask,
        hexToRgba(propsModel.parcelFill, propAlpha),
      );
      if (propsModel.parcelDetailPath) {
        paintFilledPolygons(
          propMask,
          subW,
          subH,
          sub,
          mapPolys(flattenPath(propsModel.parcelDetailPath)),
        );
        compositeMask(
          subPixels,
          propMask,
          hexToRgba(propsModel.parcelDetailFill, propAlpha),
        );
      }
      paintStrokedPolygons(
        propMask,
        subW,
        subH,
        sub,
        parcelPolys,
        strokeHalfPx * 0.85,
      );
      compositeMask(subPixels, propMask, propEdgeRgba);
    }
    if (propsModel.primaryPath) {
      const primaryPolys = mapPolys(primaryPolysSvg);
      paintFilledPolygons(propMask, subW, subH, sub, primaryPolys);
      compositeMask(
        subPixels,
        propMask,
        hexToRgba(propsModel.primaryFill, propAlpha),
      );
      if (propsModel.detailPath) {
        paintFilledPolygons(
          propMask,
          subW,
          subH,
          sub,
          mapPolys(flattenPath(propsModel.detailPath)),
        );
        compositeMask(
          subPixels,
          propMask,
          hexToRgba(propsModel.detailFill, propAlpha),
        );
      }
      paintStrokedPolygons(
        propMask,
        subW,
        subH,
        sub,
        primaryPolys,
        strokeHalfPx * 0.75,
      );
      compositeMask(subPixels, propMask, propEdgeRgba);
    }
  }

  return downsampleSubPixels(subPixels, width, height, sub);
}

function downsampleSubPixels(
  subPixels: Float32Array,
  width: number,
  height: number,
  sub: number,
  alphaScale = 1,
): Buffer {
  const subW = width * sub;
  const out = Buffer.alloc(width * height * 4);
  const invSamples = 1 / (sub * sub);
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      let pr = 0;
      let pg = 0;
      let pb = 0;
      let pa = 0;
      for (let oy = 0; oy < sub; oy += 1) {
        const rowOffset = ((py * sub + oy) * subW + px * sub) * 4;
        for (let ox = 0; ox < sub; ox += 1) {
          const idx = rowOffset + ox * 4;
          pr += subPixels[idx]!;
          pg += subPixels[idx + 1]!;
          pb += subPixels[idx + 2]!;
          pa += subPixels[idx + 3]!;
        }
      }
      pr *= invSamples;
      pg *= invSamples;
      pb *= invSamples;
      pa *= invSamples;
      const outIdx = (py * width + px) * 4;
      if (pa <= 1e-4) {
        out[outIdx] = 0;
        out[outIdx + 1] = 0;
        out[outIdx + 2] = 0;
        out[outIdx + 3] = 0;
      } else {
        out[outIdx] = Math.min(255, Math.round((pr / pa) * 255));
        out[outIdx + 1] = Math.min(255, Math.round((pg / pa) * 255));
        out[outIdx + 2] = Math.min(255, Math.round((pb / pa) * 255));
        out[outIdx + 3] = Math.min(255, Math.round(pa * alphaScale * 255));
      }
    }
  }
  return out;
}

// The icon reuses the overlay's rig and art style, drawn flat at icon size.
function rasterizeRiggedTrayRgba(
  width: number,
  height: number,
  state: TrayCatIconState,
  species: RigSpecies,
  probe?: TrayProbe,
): Buffer {
  const { motion, phaseMs } = artworkMotionAndPhase(state.artworkName);
  const glyph = state.enabled ? state.glyph : "hidden";
  const isCat = species === "cat";
  const painting = paintCompanion({
    species,
    artStyle: state.artStyle ?? "anime",
    rig: {
      ...stillRig(species, motion, phaseMs),
      facing: state.facesRight ? 1 : -1,
      tail: CURLED_TAIL,
    },
    coat: isCat
      ? catStyleCoat(state.artStyle ?? "anime", state.catColor, catCoatHex(glyph, state.catColor ?? "auto"))
      : state.catColor === undefined || state.catColor === "auto"
        ? null
        : catCoatHex(glyph, state.catColor),
    solidCoat: isCat && isLanguageCoat(state.artStyle ?? "anime", state.catColor),
    ...(isCat ? { clipboard: clipboardFrameForState(state) } : {}),
    flat: true,
  });
  const shapes = painting.ops.map((op) => ({
    op,
    polys: flattenPath(op.path),
  }));

  const bounds = polygonBounds(shapes.flatMap((shape) => shape.polys));
  const margin = Math.max(0.75, Math.min(width, height) * 0.05);
  const scale = Math.min(
    (width - margin * 2) / Math.max(1, bounds.maxX - bounds.minX),
    (height - margin * 2) / Math.max(1, bounds.maxY - bounds.minY),
  );
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const mapPolys = (polys: readonly Poly[]): Poly[] =>
    polys.map((poly) =>
      poly.map(
        ([x, y]) =>
          [
            width / 2 + (x - midX) * scale,
            height / 2 + (y - midY) * scale,
          ] as const,
      ),
    );
  probe?.({
    map: (x, y) => [width / 2 + (x - midX) * scale, height / 2 + (y - midY) * scale],
    torso: [],
  });

  const sub = 4;
  const subW = width * sub;
  const subH = height * sub;
  const subPixels = new Float32Array(subW * subH * 4);
  const mask = new Uint8Array(subW * subH);
  for (const { op, polys } of shapes) {
    if (op.kind === "fill") {
      paintUnionPolygonsOr(mask, subW, subH, sub, mapPolys(polys));
    } else {
      paintStrokedPolygons(
        mask,
        subW,
        subH,
        sub,
        mapPolys(polys),
        Math.max(0.55, (op.width ?? 0.5) * 0.5 * scale),
      );
    }
    compositeMask(subPixels, mask, hexToRgba(op.color, op.alpha ?? 1));
    mask.fill(0);
  }

  if (glyph === "A" || glyph === "한") {
    // At icon size the thin glyph needs a clean patch behind it, fitted to the
    // body like the overlay's label.
    const fit = fitLabel(painting.labelRegion, painting.label, { halfW: 3.5, halfH: 3.3, dx: 0, dy: 0 });
    const allowed = new Uint8Array(subW * subH);
    paintUnionPolygonsOr(allowed, subW, subH, sub, mapPolys(flattenPath(fit.clip)));
    // Icon pixels are large: beside a parcel, one only partly on the body
    // would read as off it.
    if (isCat && state.clipboardProp !== undefined) clearThinPixels(allowed, subW, sub);
    const patch: Poly = Array.from({ length: 25 }, (_unused, i) => {
      const angle = (i / 24) * Math.PI * 2;
      return [
        fit.x + Math.cos(angle) * 3.5 * fit.scale,
        fit.y + Math.sin(angle) * 3.3 * fit.scale,
      ] as const;
    });
    paintUnionPolygonsOr(mask, subW, subH, sub, mapPolys([patch]));
    keepWithin(mask, allowed);
    compositeMask(subPixels, mask, hexToRgba(painting.labelSurface, 1));
    mask.fill(0);
    const em = 6.2 * fit.scale;
    const glyphPath = catRenderedPathData(
      glyph === "A" ? LATIN_A_VECTOR : KOREAN_HAN_VECTOR,
      (point) => ({
        x: fit.x + point.x * em,
        y: fit.y + point.y * em,
      }),
    );
    paintFilledPolygons(mask, subW, subH, sub, mapPolys(flattenPath(glyphPath)));
    keepWithin(mask, allowed);
    compositeMask(
      subPixels,
      mask,
      hexToRgba(catGlyphColorForBody(glyph, painting.labelSurface), 1),
    );
  }

  return downsampleSubPixels(
    subPixels,
    width,
    height,
    sub,
    state.enabled ? 1 : 0.45,
  );
}

export function rasterizeTrayCatRgba(
  width: number,
  height: number,
  state: TrayCatIconState,
  probe?: TrayProbe,
): Buffer {
  if (state.companionStyle === "copilot") {
    return rasterizeCopilotTrayRgba(width, height, state, probe);
  }
  if (isRiggedState(state)) {
    return rasterizeRiggedTrayRgba(
      width,
      height,
      state,
      (state.companionStyle ?? "cat") as RigSpecies,
      probe,
    );
  }
  const { motion, phaseMs } = artworkMotionAndPhase(state.artworkName);
  const pose = catPose(motion, phaseMs, false);
  const lookBack = lookBackForState(state.lookBackDirection);
  const activeGlyph: LanguageGlyph = state.enabled ? state.glyph : "hidden";
  const preset = state.catColor ?? "auto";
  const bodyHex = catCoatHex(activeGlyph, preset);
  const farHex = catFarBodyColor(bodyHex);
  const edgeHex = catEdgeColorForBody(bodyHex);
  const alphaScale = state.enabled ? 1 : 0.45;

  const clipboardFrame = clipboardFrameForState(state);

  const headingRadians = state.facesRight ? 0 : Math.PI;
  const farSvg = catRenderedPathData(pose.artwork.far, (point) =>
    catPointToSvg(
      applyClipboardLoadPoint(
        catRenderPoint(point, pose, {
          part: "far",
          facingRight: state.facesRight,
          facingScaleX: 1,
          headingRadians,
          lookBack,
          tail: null,
          startle: REST_STARTLE,
        }),
        clipboardFrame,
      ),
    ),
  );
  const nearSvg = catRenderedPathData(pose.artwork.near, (point) =>
    catPointToSvg(
      applyClipboardLoadPoint(
        catRenderPoint(point, pose, {
          part: "near",
          facingRight: state.facesRight,
          facingScaleX: 1,
          headingRadians,
          lookBack,
          tail: null,
          startle: REST_STARTLE,
        }),
        clipboardFrame,
      ),
    ),
  );

  const rawAnchors = sourcePropAnchorsForPose(pose);
  const mapTrayAnchor = (point: Point): Point =>
    catPointToSvg(
      applyClipboardLoadPoint(
        catRenderPoint(point, pose, {
          part: "near",
          facingRight: state.facesRight,
          facingScaleX: 1,
          headingRadians,
          lookBack,
          tail: null,
          startle: REST_STARTLE,
        }),
        clipboardFrame,
      ),
    );
  const propsModel = buildClipboardPropsModel(clipboardFrame, {
    mouth: mapTrayAnchor(rawAnchors.mouth),
    faceBridge: mapTrayAnchor(rawAnchors.faceBridge),
    saddle: mapTrayAnchor(rawAnchors.saddle),
    facesRight: state.facesRight,
    isIdle: motion === "idle",
  });

  const farPolysSvg = flattenPath(farSvg);
  const nearPolysSvg = flattenPath(nearSvg);
  const parcelPolysSvg = propsModel.parcelPath
    ? flattenPath(propsModel.parcelPath)
    : [];
  const primaryPolysSvg = propsModel.primaryPath
    ? flattenPath(propsModel.primaryPath)
    : [];
  const rawBounds = polygonBounds([
    ...farPolysSvg,
    ...nearPolysSvg,
    ...parcelPolysSvg,
    ...primaryPolysSvg,
  ]);
  const maxHalfX = Math.max(
    14.8,
    15 - rawBounds.minX + 0.6,
    rawBounds.maxX - 15 + 0.6,
  );
  const bounds = {
    minX: 15 - maxHalfX,
    maxX: 15 + maxHalfX,
    minY: Math.min(3.2, rawBounds.minY - 0.5),
    maxY: Math.max(25.0, rawBounds.maxY + 0.5),
  };
  const marginPx = Math.max(0.8, Math.min(width, height) * 0.04);
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const scale = Math.min(
    (width - marginPx * 2) / spanX,
    (height - marginPx * 2) / spanY,
  );
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const mapPoint = (x: number, y: number): readonly [number, number] => [
    width / 2 + (x - midX) * scale,
    height / 2 + (y - midY) * scale,
  ];
  const mapPolys = (polys: readonly Poly[]): Poly[] =>
    polys.map((poly) => poly.map(([x, y]) => mapPoint(x, y)));

  const farPolys = mapPolys(farPolysSvg);
  const nearPolys = mapPolys(nearPolysSvg);
  // The trunk, and what of the rest is drawn over it, for the label.
  const pathOf = (commands: readonly CatPathCommand[]): string =>
    catRenderedPathData(commands, (point) =>
      catPointToSvg(
        applyClipboardLoadPoint(
          catRenderPoint(point, pose, {
            part: "near",
            facingRight: state.facesRight,
            facingScaleX: 1,
            headingRadians,
            lookBack,
            tail: null,
            startle: REST_STARTLE,
          }),
          clipboardFrame,
        ),
      ),
    );
  const torsoPolys = mapPolys(flattenPath(pathOf(pose.artwork.torso)));
  const coverPolys = mapPolys(flattenPath(pathOf(pose.artwork.cover)));
  probe?.({ map: mapPoint, torso: torsoPolys, cover: coverPolys });
  const sub = 4;
  const subW = width * sub;
  const subH = height * sub;
  const subPixels = new Float32Array(subW * subH * 4);
  const mask = new Uint8Array(subW * subH);

  // Composite all layers at full opacity so opaque fills mask inner stroke halves cleanly,
  // then apply alphaScale uniformly on final downsample (avoids dark alpha-compounded rings when disabled).
  const bodyRgba = hexToRgba(bodyHex, 1);
  const farRgba = hexToRgba(farHex, 1);
  const edgeRgba = hexToRgba(edgeHex, 1);
  const strokeHalfPx = Math.max(0.65, 0.52 * scale);

  // Outer silhouette border underneath opaque body fills — matches desktop renderer and transition frames with zero end-of-turn flash!
  paintStrokedPolygons(
    mask,
    subW,
    subH,
    sub,
    [...farPolys, ...nearPolys],
    strokeHalfPx,
  );
  compositeMask(subPixels, mask, edgeRgba);

  mask.fill(0);
  paintUnionPolygonsOr(mask, subW, subH, sub, farPolys);
  compositeMask(subPixels, mask, farRgba);

  const nearMask = new Uint8Array(subW * subH);
  paintUnionPolygonsOr(nearMask, subW, subH, sub, nearPolys);
  compositeMask(subPixels, nearMask, bodyRgba);

  if (activeGlyph === "A" || activeGlyph === "한") {
    const metrics = glyphMetricsForTrayState(
      state.artworkName,
      state.facesRight,
      activeGlyph,
      state.lookBackDirection,
      state.enabled ? state.clipboardWeight : undefined,
    );
    const glyphCommands =
      activeGlyph === "A" ? LATIN_A_VECTOR : KOREAN_HAN_VECTOR;
    const glyphSvg = catRenderedPathData(glyphCommands, (point: Point) => ({
      x: metrics.centerX + point.x * metrics.em,
      y: metrics.centerY + point.y * metrics.em,
    }));
    const glyphPolys = mapPolys(flattenPath(glyphSvg));
    paintFilledPolygons(mask, subW, subH, sub, glyphPolys);
    const allowed = new Uint8Array(subW * subH);
    paintUnionPolygonsOr(allowed, subW, subH, sub, torsoPolys);
    const covered = new Uint8Array(subW * subH);
    paintUnionPolygonsOr(covered, subW, subH, sub, coverPolys);
    for (let i = 0; i < mask.length; i += 1) {
      mask[i] = mask[i]! & allowed[i]! & (covered[i]! ^ 1);
    }
    compositeMask(
      subPixels,
      mask,
      hexToRgba(catGlyphColorForBody(activeGlyph, bodyHex), 1),
    );
  }

  if (propsModel.opacity > 0) {
    const propEdgeRgba = hexToRgba("#2B3442", 1);
    if (propsModel.parcelPath) {
      const parcelPolys = mapPolys(parcelPolysSvg);
      paintFilledPolygons(mask, subW, subH, sub, parcelPolys);
      compositeMask(
        subPixels,
        mask,
        hexToRgba(propsModel.parcelFill, 1),
      );
      if (propsModel.parcelDetailPath) {
        paintFilledPolygons(
          mask,
          subW,
          subH,
          sub,
          mapPolys(flattenPath(propsModel.parcelDetailPath)),
        );
        compositeMask(
          subPixels,
          mask,
          hexToRgba(propsModel.parcelDetailFill, 1),
        );
      }
      paintStrokedPolygons(
        mask,
        subW,
        subH,
        sub,
        parcelPolys,
        strokeHalfPx * 0.85,
      );
      compositeMask(subPixels, mask, propEdgeRgba);
    }
    if (propsModel.primaryPath) {
      const primaryPolys = mapPolys(primaryPolysSvg);
      paintFilledPolygons(mask, subW, subH, sub, primaryPolys);
      compositeMask(
        subPixels,
        mask,
        hexToRgba(propsModel.primaryFill, 1),
      );
      if (propsModel.detailPath) {
        paintFilledPolygons(
          mask,
          subW,
          subH,
          sub,
          mapPolys(flattenPath(propsModel.detailPath)),
        );
        compositeMask(
          subPixels,
          mask,
          hexToRgba(propsModel.detailFill, 1),
        );
      }
      paintStrokedPolygons(
        mask,
        subW,
        subH,
        sub,
        primaryPolys,
        strokeHalfPx * 0.75,
      );
      compositeMask(subPixels, mask, propEdgeRgba);
    }
  }

  return downsampleSubPixels(subPixels, width, height, sub, alphaScale);
}

function paintUnionPolygonsOr(
  mask: Uint8Array,
  subW: number,
  subH: number,
  sub: number,
  polys: readonly Poly[],
): void {
  for (const poly of polys) {
    paintFilledPolygonsOr(mask, subW, subH, sub, [poly]);
  }
}

// The body an icon's 한/A label must stay on, clear of what is drawn over it.
function iconRegion(body: readonly Poly[], cover: readonly Poly[]): LabelRegion {
  const points = (poly: Poly) => poly.map(([x, y]) => ({ x, y }));
  return (cells) => {
    for (const poly of body) fillCells(cells, points(poly), 0);
    for (const poly of cover) blockShape(cells, points(poly), 0.3);
  };
}

// Keeps a mask to the pixels the label may paint.
function keepWithin(mask: Uint8Array, allowed: Uint8Array): void {
  for (let i = 0; i < mask.length; i += 1) mask[i] = mask[i]! & allowed[i]!;
}

// Clears a supersampled mask's pixels that are less than half covered.
function clearThinPixels(mask: Uint8Array, subW: number, sub: number): void {
  const height = mask.length / subW;
  for (let top = 0; top < height; top += sub) {
    for (let left = 0; left < subW; left += sub) {
      let covered = 0;
      for (let y = top; y < top + sub; y += 1) {
        for (let x = left; x < left + sub; x += 1) covered += mask[y * subW + x]!;
      }
      if (covered * 2 >= sub * sub) continue;
      for (let y = top; y < top + sub; y += 1) mask.fill(0, y * subW + left, y * subW + left + sub);
    }
  }
}

// The half width and height of the icon glyphs per em.
const GLYPH_HALF = { 한: [0.4155, 0.4335], A: [0.3227, 0.3523] } as const;

type CopilotTrayPosePair = Readonly<{
  formA: CopilotFormPose;
  formB: CopilotFormPose;
}>;

function copilotTrayPoseForState(
  state: TrayCatIconState,
  squishOverride?: number,
): CopilotTrayPosePair {
  const { motion } = artworkMotionAndPhase(state.artworkName);
  const dir = state.facesRight ? 1 : -1;
  let formA: CopilotFormPose;
  let formB: CopilotFormPose;

  if (motion === "idle") {
    const look = signedLookBack(state.lookBackDirection);
    const lookNest = Math.abs(look) * 0.32;
    formA = {
      cx: COPILOT_CENTER_X - COPILOT_REST_DX * (1 - lookNest * 0.45) + look * 0.55,
      cy: COPILOT_CENTER_Y - COPILOT_REST_DY,
      scaleX: 1 + lookNest * 0.08,
      scaleY: 1 + lookNest * 0.06,
      rotateRad: look * 0.1,
      skewK: COPILOT_SKEW_K,
    };
    formB = {
      cx: COPILOT_CENTER_X + COPILOT_REST_DX * (1 - lookNest * 0.55) + look * 0.35,
      cy: COPILOT_CENTER_Y + COPILOT_REST_DY,
      scaleX: 1 - lookNest * 0.14,
      scaleY: 1 - lookNest * 0.14,
      rotateRad: look * 0.1,
      skewK: COPILOT_SKEW_K,
    };
  } else if (motion === "walk") {
    formA = {
      cx: COPILOT_CENTER_X - COPILOT_REST_DX * 1.12 * dir,
      cy: COPILOT_CENTER_Y - COPILOT_REST_DY - 0.55,
      scaleX: 1.03,
      scaleY: 0.96,
      rotateRad: dir * 0.11,
      skewK: COPILOT_SKEW_K * dir + dir * 0.04,
    };
    formB = {
      cx: COPILOT_CENTER_X + COPILOT_REST_DX * 1.12 * dir,
      cy: COPILOT_CENTER_Y + COPILOT_REST_DY + 0.25,
      scaleX: 1.02,
      scaleY: 0.97,
      rotateRad: dir * 0.11,
      skewK: COPILOT_SKEW_K * dir + dir * 0.04,
    };
  } else {
    // Run: streamlined tandem sprint
    formA = {
      cx: COPILOT_CENTER_X - (COPILOT_REST_DX + 1.35) * dir,
      cy: COPILOT_CENTER_Y - COPILOT_REST_DY * 0.72 - 0.45,
      scaleX: 1.07,
      scaleY: 0.91,
      rotateRad: dir * 0.19,
      skewK: COPILOT_SKEW_K * dir + dir * 0.1,
    };
    formB = {
      cx: COPILOT_CENTER_X + (COPILOT_REST_DX + 1.35) * dir,
      cy: COPILOT_CENTER_Y + COPILOT_REST_DY * 0.72 - 0.35,
      scaleX: 1.07,
      scaleY: 0.91,
      rotateRad: dir * 0.19,
      skewK: COPILOT_SKEW_K * dir + dir * 0.1,
    };
  }

  const squish = squishOverride ?? squishForWeight(state.clipboardWeight);
  if (squish > 0.001) {
    const sqX = 1 + 0.13 * squish;
    const sqY = 1 - 0.17 * squish;
    const baseGround = 24.0;
    const applySq = (p: CopilotFormPose): CopilotFormPose => ({
      ...p,
      cx: COPILOT_CENTER_X + (p.cx - COPILOT_CENTER_X) * sqX,
      cy: baseGround - (baseGround - p.cy) * sqY,
      scaleX: p.scaleX * sqX,
      scaleY: p.scaleY * sqY,
    });
    formA = applySq(formA);
    formB = applySq(formB);
  }
  return { formA, formB };
}

function lerpCopilotPose(
  a: CopilotFormPose,
  b: CopilotFormPose,
  t: number,
): CopilotFormPose {
  return {
    cx: a.cx + (b.cx - a.cx) * t,
    cy: a.cy + (b.cy - a.cy) * t,
    scaleX: a.scaleX + (b.scaleX - a.scaleX) * t,
    scaleY: a.scaleY + (b.scaleY - a.scaleY) * t,
    rotateRad: a.rotateRad + (b.rotateRad - a.rotateRad) * t,
    skewK: a.skewK + (b.skewK - a.skewK) * t,
  };
}

function parseRgbFloat(hex: string): readonly [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

const COPILOT_RGB_A = Object.freeze([
  parseRgbFloat(COPILOT_GRADIENT_A.start),
  parseRgbFloat(COPILOT_GRADIENT_A.mid),
  parseRgbFloat(COPILOT_GRADIENT_A.end),
] as const);

const COPILOT_RGB_B = Object.freeze([
  parseRgbFloat(COPILOT_GRADIENT_B.start),
  parseRgbFloat(COPILOT_GRADIENT_B.mid),
  parseRgbFloat(COPILOT_GRADIENT_B.end),
] as const);

function compositeLinearGradientMask(
  subPixels: Float32Array,
  mask: Uint8Array,
  subW: number,
  subH: number,
  stops: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = Math.max(1e-6, dx * dx + dy * dy);
  const [c0, c1, c2] = stops;
  for (let sy = 0; sy < subH; sy += 1) {
    const row = sy * subW;
    const py = sy + 0.5;
    for (let sx = 0; sx < subW; sx += 1) {
      const i = row + sx;
      if (mask[i] === 0) {
        continue;
      }
      const px = sx + 0.5;
      const t = Math.min(
        1,
        Math.max(0, ((px - x0) * dx + (py - y0) * dy) / lenSq),
      );
      let r: number;
      let g: number;
      let b: number;
      if (t <= 0.5) {
        const u = t * 2;
        r = c0[0] + (c1[0] - c0[0]) * u;
        g = c0[1] + (c1[1] - c0[1]) * u;
        b = c0[2] + (c1[2] - c0[2]) * u;
      } else {
        const u = (t - 0.5) * 2;
        r = c1[0] + (c2[0] - c1[0]) * u;
        g = c1[1] + (c2[1] - c1[1]) * u;
        b = c1[2] + (c2[2] - c1[2]) * u;
      }
      const idx = i * 4;
      subPixels[idx] = r;
      subPixels[idx + 1] = g;
      subPixels[idx + 2] = b;
      subPixels[idx + 3] = 1;
    }
  }
}

function rasterizeCopilotTrayFrame(
  width: number,
  height: number,
  formA: CopilotFormPose,
  formB: CopilotFormPose,
  facesRight: boolean,
  isIdle: boolean,
  glyphs: ReadonlyArray<Readonly<{ glyph: "A" | "한"; alpha: number }>>,
  clipboardFrame: ClipboardComedyFrame,
  alphaScale: number,
  probe?: TrayProbe,
): Buffer {
  const polyASvg = flattenPath(copilotFormPathData(formA));
  const polyBSvg = flattenPath(copilotFormPathData(formB));

  const dir = facesRight ? 1 : -1;
  const upper = formA.cy <= formB.cy ? formA : formB;
  const lead = facesRight
    ? formB.cx >= formA.cx
      ? formB
      : formA
    : formA.cx <= formB.cx
      ? formA
      : formB;
  const glyphCenterX = COPILOT_CENTER_X + ((formA.cx + formB.cx) / 2 - COPILOT_CENTER_X) * 0.65;
  const glyphCenterY = COPILOT_CENTER_Y + ((formA.cy + formB.cy) / 2 - COPILOT_CENTER_Y) * 0.75;
  const topY = Math.min(
    formA.cy - COPILOT_FORM_HALF_H * formA.scaleY,
    formB.cy - COPILOT_FORM_HALF_H * formB.scaleY,
  );
  const propsModel = buildClipboardPropsModel(clipboardFrame, {
    mouth: {
      x: lead.cx + dir * COPILOT_FORM_HALF_W * lead.scaleX * 0.85,
      y: lead.cy + 0.8,
    },
    faceBridge: {
      x: upper.cx + dir * 0.6,
      y: upper.cy - COPILOT_FORM_HALF_H * upper.scaleY * 0.28,
    },
    saddle: {
      x: glyphCenterX,
      y: topY + 2.2,
    },
    facesRight,
    isIdle,
  });

  const parcelPolysSvg = propsModel.parcelPath
    ? flattenPath(propsModel.parcelPath)
    : [];
  const primaryPolysSvg = propsModel.primaryPath
    ? flattenPath(propsModel.primaryPath)
    : [];
  const rawBounds = polygonBounds([
    ...polyASvg,
    ...polyBSvg,
    ...parcelPolysSvg,
    ...primaryPolysSvg,
  ]);
  const maxHalfX = Math.max(
    13.2,
    15 - rawBounds.minX + 0.6,
    rawBounds.maxX - 15 + 0.6,
  );
  const bounds = {
    minX: 15 - maxHalfX,
    maxX: 15 + maxHalfX,
    minY: Math.min(2.6, rawBounds.minY - 0.5),
    maxY: Math.max(25.4, rawBounds.maxY + 0.5),
  };
  const marginPx = Math.max(0.8, Math.min(width, height) * 0.04);
  const scale = Math.min(
    (width - marginPx * 2) / (bounds.maxX - bounds.minX),
    (height - marginPx * 2) / (bounds.maxY - bounds.minY),
  );
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const mapPoint = (x: number, y: number): readonly [number, number] => [
    width / 2 + (x - midX) * scale,
    height / 2 + (y - midY) * scale,
  ];
  const mapPolys = (polys: readonly Poly[]): Poly[] =>
    polys.map((poly) => poly.map(([x, y]) => mapPoint(x, y)));

  const polyAPx = mapPolys(polyASvg);
  const polyBPx = mapPolys(polyBSvg);
  probe?.({ map: mapPoint, torso: [...polyAPx, ...polyBPx] });

  const sub = 4;
  const subW = width * sub;
  const subH = height * sub;
  const subPixels = new Float32Array(subW * subH * 4);
  const maskA = new Uint8Array(subW * subH);
  const maskB = new Uint8Array(subW * subH);
  const xorA = new Uint8Array(subW * subH);
  const xorB = new Uint8Array(subW * subH);
  const workMask = new Uint8Array(subW * subH);

  paintFilledPolygons(maskA, subW, subH, sub, polyAPx);
  paintFilledPolygons(maskB, subW, subH, sub, polyBPx);

  for (let i = 0; i < maskA.length; i += 1) {
    const a = maskA[i]!;
    const b = maskB[i]!;
    xorA[i] = a === 1 && b === 0 ? 1 : 0;
    xorB[i] = b === 1 && a === 0 ? 1 : 0;
  }

  // Subtle dark outer hairline around the XOR silhouette so light yellow-green/peach edges pop on bright menu bars
  const strokeHalfPx = Math.max(0.45, 0.32 * scale);
  paintStrokedPolygons(
    workMask,
    subW,
    subH,
    sub,
    [...polyAPx, ...polyBPx],
    strokeHalfPx,
  );
  for (let i = 0; i < workMask.length; i += 1) {
    if (maskA[i] === 1 && maskB[i] === 1) {
      workMask[i] = 0;
    }
  }
  compositeMask(subPixels, workMask, [0x1c / 255, 0x26 / 255, 0x36 / 255, 0.36]);

  // Paint Form A (Blue -> Cyan-Teal -> Lime) and Form B (Violet -> Magenta-Rose -> Peach-Orange) gradients
  const aTop = mapPoint(
    formA.cx + COPILOT_FORM_HALF_W * 0.45 * formA.scaleX,
    formA.cy - COPILOT_FORM_HALF_H * 0.9 * formA.scaleY,
  );
  const aBot = mapPoint(
    formA.cx - COPILOT_FORM_HALF_W * 0.7 * formA.scaleX,
    formA.cy + COPILOT_FORM_HALF_H * 0.9 * formA.scaleY,
  );
  compositeLinearGradientMask(
    subPixels,
    xorA,
    subW,
    subH,
    COPILOT_RGB_A,
    aTop[0] * sub,
    aTop[1] * sub,
    aBot[0] * sub,
    aBot[1] * sub,
  );

  const bTop = mapPoint(
    formB.cx + COPILOT_FORM_HALF_W * 0.65 * formB.scaleX,
    formB.cy - COPILOT_FORM_HALF_H * 0.9 * formB.scaleY,
  );
  const bBot = mapPoint(
    formB.cx - COPILOT_FORM_HALF_W * 0.65 * formB.scaleX,
    formB.cy + COPILOT_FORM_HALF_H * 0.9 * formB.scaleY,
  );
  compositeLinearGradientMask(
    subPixels,
    xorB,
    subW,
    subH,
    COPILOT_RGB_B,
    bTop[0] * sub,
    bTop[1] * sub,
    bBot[0] * sub,
    bBot[1] * sub,
  );

  // Crisp upright 한/A centered in the open negative-space window with adaptive
  // white halo, fitted to the two forms like the overlay's label.
  const formPolys = [...polyASvg, ...polyBSvg];
  const inside = new Uint8Array(subW * subH);
  paintUnionPolygonsOr(inside, subW, subH, sub, [...polyAPx, ...polyBPx]);
  for (const entry of glyphs) {
    if (entry.alpha <= 0.02) {
      continue;
    }
    const glyphCommands =
      entry.glyph === "A" ? LATIN_A_VECTOR : KOREAN_HAN_VECTOR;
    const glyphEm = entry.glyph === "A" ? 7.4 : 7.0;
    const haloHalfPx = Math.max(0.5, 0.48 * scale);
    const [halfW, halfH] = GLYPH_HALF[entry.glyph];
    const rim = haloHalfPx / scale;
    const fit = fitLabel(
      iconRegion(formPolys, []),
      { x: glyphCenterX, y: glyphCenterY },
      { halfW: halfW * glyphEm + rim, halfH: halfH * glyphEm + rim, dx: 0, dy: 0 },
    );
    const em = glyphEm * fit.scale;
    const glyphSvg = catRenderedPathData(glyphCommands, (point: Point) => ({
      x: fit.x + point.x * em,
      y: fit.y + point.y * em,
    }));
    const glyphPolys = mapPolys(flattenPath(glyphSvg));
    paintStrokedPolygons(workMask, subW, subH, sub, glyphPolys, haloHalfPx * fit.scale);
    keepWithin(workMask, inside);
    compositeMask(subPixels, workMask, [1, 1, 1, 0.94 * entry.alpha]);
    paintFilledPolygons(workMask, subW, subH, sub, glyphPolys);
    keepWithin(workMask, inside);
    const inkHex = entry.glyph === "한" ? "#8A2454" : "#1A365D";
    compositeMask(subPixels, workMask, hexToRgba(inkHex, entry.alpha));
  }

  // Clipboard trophy props & parcel towers
  if (propsModel.opacity > 0.02) {
    const propAlpha = Math.min(1, Math.max(0, propsModel.opacity));
    const propEdgeRgba = hexToRgba("#2B3442", propAlpha);
    const propStroke = Math.max(0.55, 0.45 * scale);
    if (propsModel.parcelPath) {
      const parcelPolys = mapPolys(parcelPolysSvg);
      paintFilledPolygons(workMask, subW, subH, sub, parcelPolys);
      compositeMask(
        subPixels,
        workMask,
        hexToRgba(propsModel.parcelFill, propAlpha),
      );
      if (propsModel.parcelDetailPath) {
        paintFilledPolygons(
          workMask,
          subW,
          subH,
          sub,
          mapPolys(flattenPath(propsModel.parcelDetailPath)),
        );
        compositeMask(
          subPixels,
          workMask,
          hexToRgba(propsModel.parcelDetailFill, propAlpha),
        );
      }
      paintStrokedPolygons(
        workMask,
        subW,
        subH,
        sub,
        parcelPolys,
        propStroke * 0.85,
      );
      compositeMask(subPixels, workMask, propEdgeRgba);
    }
    if (propsModel.primaryPath) {
      const primaryPolys = mapPolys(primaryPolysSvg);
      paintFilledPolygons(workMask, subW, subH, sub, primaryPolys);
      compositeMask(
        subPixels,
        workMask,
        hexToRgba(propsModel.primaryFill, propAlpha),
      );
      if (propsModel.detailPath) {
        paintFilledPolygons(
          workMask,
          subW,
          subH,
          sub,
          mapPolys(flattenPath(propsModel.detailPath)),
        );
        compositeMask(
          subPixels,
          workMask,
          hexToRgba(propsModel.detailFill, propAlpha),
        );
      }
      paintStrokedPolygons(
        workMask,
        subW,
        subH,
        sub,
        primaryPolys,
        propStroke * 0.75,
      );
      compositeMask(subPixels, workMask, propEdgeRgba);
    }
  }

  return downsampleSubPixels(subPixels, width, height, sub, alphaScale);
}

function rasterizeCopilotTrayRgba(
  width: number,
  height: number,
  state: TrayCatIconState,
  probe?: TrayProbe,
): Buffer {
  const { motion } = artworkMotionAndPhase(state.artworkName);
  const { formA, formB } = copilotTrayPoseForState(state);
  const activeGlyph: LanguageGlyph = state.enabled ? state.glyph : "hidden";
  const glyphs =
    activeGlyph === "A" || activeGlyph === "한"
      ? [{ glyph: activeGlyph, alpha: 1 }]
      : [];
  return rasterizeCopilotTrayFrame(
    width,
    height,
    formA,
    formB,
    state.facesRight,
    motion === "idle",
    glyphs,
    clipboardFrameForState(state),
    state.enabled ? 1 : 0.45,
    probe,
  );
}

function rasterizeCopilotTrayTransitionRgba(
  width: number,
  height: number,
  from: TrayCatIconState,
  to: TrayCatIconState,
  progress: number,
  probe?: TrayProbe,
): Buffer {
  const e = smoothstep(progress);
  const fromSquish = squishForWeight(from.clipboardWeight);
  const toSquish = squishForWeight(to.clipboardWeight);
  const blendedSquish = fromSquish + (toSquish - fromSquish) * e;
  const fromPoses = copilotTrayPoseForState(from, blendedSquish);
  const toPoses = copilotTrayPoseForState(to, blendedSquish);

  let formA = lerpCopilotPose(fromPoses.formA, toPoses.formA, e);
  let formB = lerpCopilotPose(fromPoses.formB, toPoses.formB, e);

  // On direction turns, arc the two Copilot squares smoothly around the upright 한/A pivot!
  if (from.facesRight !== to.facesRight) {
    const arc = Math.sin(e * Math.PI);
    formA = {
      ...formA,
      cy: formA.cy - 1.35 * arc,
      scaleX: formA.scaleX * (1 - 0.1 * arc),
    };
    formB = {
      ...formB,
      cy: formB.cy + 1.35 * arc,
      scaleX: formB.scaleX * (1 - 0.1 * arc),
    };
  }

  const sameProp =
    from.clipboardProp !== undefined &&
    from.clipboardProp === to.clipboardProp &&
    from.clipboardWeight !== undefined &&
    from.clipboardWeight === to.clipboardWeight;
  let clipboardFrame: ClipboardComedyFrame = {
    ...REST_CLIPBOARD_COMEDY_FRAME,
    squish: blendedSquish,
  };
  if (
    sameProp &&
    from.clipboardProp !== undefined &&
    from.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: from.clipboardProp,
      weightTier: from.clipboardWeight,
      envelope: 1,
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    from.clipboardProp !== undefined &&
    from.clipboardWeight !== undefined &&
    to.clipboardProp === undefined
  ) {
    clipboardFrame = {
      prop: from.clipboardProp,
      weightTier: from.clipboardWeight,
      envelope: Math.max(0, 1 - e),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    from.clipboardProp === undefined &&
    to.clipboardProp !== undefined &&
    to.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: to.clipboardProp,
      weightTier: to.clipboardWeight,
      envelope: Math.max(0, e),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    e < 0.5 &&
    from.clipboardProp !== undefined &&
    from.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: from.clipboardProp,
      weightTier: from.clipboardWeight,
      envelope: Math.max(0, 1 - e * 2),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  } else if (
    e >= 0.5 &&
    to.clipboardProp !== undefined &&
    to.clipboardWeight !== undefined
  ) {
    clipboardFrame = {
      prop: to.clipboardProp,
      weightTier: to.clipboardWeight,
      envelope: Math.max(0, (e - 0.5) * 2),
      squish: blendedSquish,
      bounce: 0,
      wobble: 0,
    };
  }

  const glyphs: Array<Readonly<{ glyph: "A" | "한"; alpha: number }>> = [];
  if (from.glyph === to.glyph) {
    if (from.glyph === "A" || from.glyph === "한") {
      glyphs.push({ glyph: from.glyph, alpha: 1 });
    }
  } else {
    if (e < 0.5 && (from.glyph === "A" || from.glyph === "한")) {
      glyphs.push({ glyph: from.glyph, alpha: 1 - e * 2 });
    } else if (e >= 0.5 && (to.glyph === "A" || to.glyph === "한")) {
      glyphs.push({ glyph: to.glyph, alpha: (e - 0.5) * 2 });
    }
  }

  const toMotion = artworkMotionAndPhase(to.artworkName).motion;
  return rasterizeCopilotTrayFrame(
    width,
    height,
    formA,
    formB,
    e < 0.5 ? from.facesRight : to.facesRight,
    toMotion === "idle",
    glyphs,
    clipboardFrame,
    1,
    probe,
  );
}

function paintFilledPolygons(
  mask: Uint8Array,
  subW: number,
  subH: number,
  sub: number,
  polys: readonly Poly[],
): void {
  mask.fill(0);
  paintFilledPolygonsOr(mask, subW, subH, sub, polys);
}

function paintFilledPolygonsOr(
  mask: Uint8Array,
  subW: number,
  subH: number,
  sub: number,
  polys: readonly Poly[],
): void {
  const crossings: Array<{ x: number; dir: number }> = [];
  for (let sy = 0; sy < subH; sy += 1) {
    const y = (sy + 0.5) / sub;
    crossings.length = 0;
    for (const poly of polys) {
      for (let i = 0; i < poly.length - 1; i += 1) {
        const [x0, y0] = poly[i]!;
        const [x1, y1] = poly[i + 1]!;
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          const x = x0 + ((y - y0) * (x1 - x0)) / (y1 - y0);
          crossings.push({ x, dir: y1 > y0 ? 1 : -1 });
        }
      }
    }
    if (crossings.length < 2) {
      continue;
    }
    crossings.sort((a, b) => a.x - b.x);
    let winding = 0;
    const rowStart = sy * subW;
    for (let i = 0; i < crossings.length - 1; i += 1) {
      winding += crossings[i]!.dir;
      if (winding !== 0) {
        const startX = Math.max(
          0,
          Math.ceil(crossings[i]!.x * sub - 0.5),
        );
        const endX = Math.min(
          subW - 1,
          Math.floor(crossings[i + 1]!.x * sub - 0.5),
        );
        for (let sx = startX; sx <= endX; sx += 1) {
          mask[rowStart + sx] = 1;
        }
      }
    }
  }
}

function paintStrokedPolygons(
  mask: Uint8Array,
  subW: number,
  subH: number,
  sub: number,
  polys: readonly Poly[],
  halfWidthPx: number,
): void {
  mask.fill(0);
  const radiusSub = halfWidthPx * sub;
  const radiusSq = radiusSub * radiusSub;
  for (const poly of polys) {
    for (let i = 0; i < poly.length - 1; i += 1) {
      const ax = poly[i]![0] * sub;
      const ay = poly[i]![1] * sub;
      const bx = poly[i + 1]![0] * sub;
      const by = poly[i + 1]![1] * sub;
      const minSx = Math.max(0, Math.floor(Math.min(ax, bx) - radiusSub));
      const maxSx = Math.min(
        subW - 1,
        Math.ceil(Math.max(ax, bx) + radiusSub),
      );
      const minSy = Math.max(0, Math.floor(Math.min(ay, by) - radiusSub));
      const maxSy = Math.min(
        subH - 1,
        Math.ceil(Math.max(ay, by) + radiusSub),
      );
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      for (let sy = minSy; sy <= maxSy; sy += 1) {
        const py = sy + 0.5;
        const rowStart = sy * subW;
        for (let sx = minSx; sx <= maxSx; sx += 1) {
          if (mask[rowStart + sx] === 1) {
            continue;
          }
          const px = sx + 0.5;
          const t =
            lenSq > 1e-9
              ? Math.max(
                  0,
                  Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq),
                )
              : 0;
          const distX = px - (ax + t * dx);
          const distY = py - (ay + t * dy);
          if (distX * distX + distY * distY <= radiusSq) {
            mask[rowStart + sx] = 1;
          }
        }
      }
    }
  }
}

function compositeMask(
  subPixels: Float32Array,
  mask: Uint8Array,
  color: RgbaColor,
): void {
  const [r, g, b, a] = color;
  const pr = r * a;
  const pg = g * a;
  const pb = b * a;
  const invA = 1 - a;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] === 0) {
      continue;
    }
    const idx = i * 4;
    subPixels[idx] = pr + subPixels[idx]! * invA;
    subPixels[idx + 1] = pg + subPixels[idx + 1]! * invA;
    subPixels[idx + 2] = pb + subPixels[idx + 2]! * invA;
    subPixels[idx + 3] = a + subPixels[idx + 3]! * invA;
  }
}

function hexToRgba(hex: string, alpha: number): RgbaColor {
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
    alpha,
  ];
}

function flattenPath(d: string): Poly[] {
  const tokens = d.match(/[MLCZ]|-?\d+(?:\.\d+)?/gi) ?? [];
  let index = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  const polys: Array<Array<readonly [number, number]>> = [];
  let current: Array<readonly [number, number]> = [];
  while (index < tokens.length) {
    const command = tokens[index++]!;
    if (command === "M") {
      if (current.length > 0) {
        polys.push(current);
      }
      cx = sx = Number(tokens[index++]);
      cy = sy = Number(tokens[index++]);
      current = [[cx, cy]];
    } else if (command === "L") {
      cx = Number(tokens[index++]);
      cy = Number(tokens[index++]);
      current.push([cx, cy]);
    } else if (command === "C") {
      const x1 = Number(tokens[index++]);
      const y1 = Number(tokens[index++]);
      const x2 = Number(tokens[index++]);
      const y2 = Number(tokens[index++]);
      const x = Number(tokens[index++]);
      const y = Number(tokens[index++]);
      for (let step = 1; step <= 14; step += 1) {
        const t = step / 14;
        const mt = 1 - t;
        current.push([
          mt * mt * mt * cx +
            3 * mt * mt * t * x1 +
            3 * mt * t * t * x2 +
            t * t * t * x,
          mt * mt * mt * cy +
            3 * mt * mt * t * y1 +
            3 * mt * t * t * y2 +
            t * t * t * y,
        ]);
      }
      cx = x;
      cy = y;
    } else if (command === "Z") {
      current.push([sx, sy]);
      polys.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    polys.push(current);
  }
  return polys;
}

function polygonBounds(polys: readonly Poly[]): Readonly<{
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}> {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const poly of polys) {
    for (const [x, y] of poly) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return { minX, maxX, minY, maxY };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const payload = Buffer.concat([name, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(payload));
  return Buffer.concat([length, payload, crc]);
}

export function encodePng(
  rgba: Buffer,
  width: number,
  height: number,
): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const target = y * (width * 4 + 1);
    scanlines[target] = 0;
    rgba.copy(scanlines, target + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(scanlines)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
