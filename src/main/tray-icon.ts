// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { deflateSync } from "node:zlib";
import {
  CAT_BODY_COLORS,
  type CatArtworkName,
  type CatPathCommand,
} from "../domain/cat-artwork";
import {
  REST_CLIPBOARD_COMEDY_FRAME,
  type ClipboardProp,
  type ClipboardWeightTier,
} from "../domain/clipboard-comedy";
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
import type {
  AppSettings,
  CatColorPreset,
  LanguageGlyph,
  PlatformName,
  Point,
  RenderFrame,
} from "../domain/types";
import { catPointToSvg, toViewModel } from "../renderer/view-model";

export type TrayLookBackDirection = "none" | "left" | "right";

export type TrayCatIconState = Readonly<{
  enabled: boolean;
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
const TRAY_TRANSITION_STEPS = 8;
const TRAY_TRANSITION_STEP_MS = Math.round(
  TRAY_TRANSITION_DURATION_MS / TRAY_TRANSITION_STEPS,
);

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

export function trayIconStateFromSettings(
  settings: AppSettings,
  current?: TrayCatIconState,
): TrayCatIconState {
  if (!settings.enabled) {
    return {
      enabled: false,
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
  return {
    enabled: true,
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

export class TrayIconTransitioner<TImage> {
  private latestState: TrayCatIconState;
  private committedState: TrayCatIconState;
  private committedKey: string;
  private pendingKey: string | null = null;
  private displayedRgba: TrayRgbaPair;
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
      this.startCrossfade(nextState, nextKey);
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
      this.startCrossfade(nextState, nextKey);
    }, TRAY_MOTION_DWELL_MS);
  }

  destroy(): void {
    this.destroyed = true;
    this.stopDwellTimer();
    this.stopFadeTimer();
  }

  private startCrossfade(nextState: TrayCatIconState, nextKey: string): void {
    this.stopFadeTimer();
    this.committedState = nextState;
    this.committedKey = nextKey;

    const targetRgba = this.cache.getRgbaPair(nextState);
    const fromRgba = this.displayedRgba;
    let step = 0;
    this.fadeTimer = setInterval(() => {
      if (this.destroyed) {
        this.stopFadeTimer();
        return;
      }
      step += 1;
      if (step >= TRAY_TRANSITION_STEPS) {
        this.stopFadeTimer();
        this.displayedRgba = targetRgba;
        this.applyImage(this.cache.get(nextState));
        return;
      }
      const progress = step / TRAY_TRANSITION_STEPS;
      const eased = progress * progress * (3 - 2 * progress);
      const blended: TrayRgbaPair = {
        width1x: targetRgba.width1x,
        height1x: targetRgba.height1x,
        rgba1x: blendTrayRgba(fromRgba.rgba1x, targetRgba.rgba1x, eased),
        width2x: targetRgba.width2x,
        height2x: targetRgba.height2x,
        rgba2x: blendTrayRgba(fromRgba.rgba2x, targetRgba.rgba2x, eased),
      };
      this.displayedRgba = blended;
      this.applyImage(this.buildImage(encodeTrayPngPair(blended)));
    }, TRAY_TRANSITION_STEP_MS);
  }

  private stopDwellTimer(): void {
    this.pendingKey = null;
    if (this.dwellTimer !== null) {
      clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
  }

  private stopFadeTimer(): void {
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

export function rasterizeTrayCatRgba(
  width: number,
  height: number,
  state: TrayCatIconState,
): Buffer {
  const { motion, phaseMs } = artworkMotionAndPhase(state.artworkName);
  const pose = catPose(motion, phaseMs, false);
  const lookBack = lookBackForState(state.lookBackDirection);
  const activeGlyph: LanguageGlyph = state.enabled ? state.glyph : "hidden";
  const preset = state.catColor ?? "auto";
  const bodyHex = catCoatHex(activeGlyph, preset);
  const farHex = catFarBodyColor(bodyHex);
  const edgeHex = catEdgeColorForBody(bodyHex);
  const alphaScale = state.enabled ? 1 : 0.45;

  const clipboardFrame =
    state.enabled &&
    state.clipboardProp !== undefined &&
    state.clipboardWeight !== undefined
      ? {
          prop: state.clipboardProp,
          weightTier: state.clipboardWeight,
          envelope: 1,
          squish:
            state.clipboardWeight === "heavy"
              ? 1
              : state.clipboardWeight === "medium"
                ? 0.45
                : 0,
          bounce: 0,
          wobble: 0,
        }
      : REST_CLIPBOARD_COMEDY_FRAME;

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

  const sub = 4;
  const subW = width * sub;
  const subH = height * sub;
  const subPixels = new Float32Array(subW * subH * 4);
  const mask = new Uint8Array(subW * subH);

  const bodyRgba = hexToRgba(bodyHex, alphaScale);
  const farRgba = hexToRgba(farHex, alphaScale);
  const edgeRgba = hexToRgba(edgeHex, alphaScale);
  const strokeHalfPx = Math.max(0.55, 0.42 * scale);

  paintFilledPolygons(mask, subW, subH, sub, farPolys);
  compositeMask(subPixels, mask, farRgba);
  paintStrokedPolygons(mask, subW, subH, sub, farPolys, strokeHalfPx);
  compositeMask(subPixels, mask, edgeRgba);

  paintFilledPolygons(mask, subW, subH, sub, nearPolys);
  compositeMask(subPixels, mask, bodyRgba);

  if (activeGlyph === "A" || activeGlyph === "한") {
    const viewModel = toViewModel({
      kind: "show",
      sequence: 1,
      observedAtMs: 0,
      bounds: { x: 0, y: 0, width: 66, height: 62 },
      catSizePercent: 100,
      opacityPercent: 100,
      motion,
      facesRight: state.facesRight,
      glyph: activeGlyph,
      phaseMs,
      cat: {
        bodyColor: bodyHex,
        farBodyColor: farHex,
        haloColor: catGlyphColorForBody(activeGlyph, bodyHex),
        previousGlyph: activeGlyph,
        startleGlyph: activeGlyph,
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
          movingPhase: 0,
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
    const glyphCommands =
      activeGlyph === "A" ? LATIN_A_VECTOR : KOREAN_HAN_VECTOR;
    const glyphScaleFactor = motion === "idle" ? 0.98 : 0.88;
    const glyphEm = viewModel.glyphs.currentFontSize * glyphScaleFactor;
    const glyphSvg = catRenderedPathData(glyphCommands, (point: Point) => ({
      x: viewModel.glyphs.centerX + point.x * glyphEm,
      y: viewModel.glyphs.centerY + point.y * glyphEm,
    }));
    const glyphPolys = mapPolys(flattenPath(glyphSvg));
    const clipMask = new Uint8Array(subW * subH);
    paintFilledPolygons(clipMask, subW, subH, sub, nearPolys);
    paintFilledPolygons(mask, subW, subH, sub, glyphPolys);
    for (let i = 0; i < mask.length; i += 1) {
      mask[i] = mask[i]! & clipMask[i]!;
    }
    compositeMask(
      subPixels,
      mask,
      hexToRgba(catGlyphColorForBody(activeGlyph, bodyHex), alphaScale),
    );
  }

  paintStrokedPolygons(mask, subW, subH, sub, nearPolys, strokeHalfPx);
  compositeMask(subPixels, mask, edgeRgba);

  if (propsModel.opacity > 0) {
    const propEdgeRgba = hexToRgba("#2B3442", alphaScale);
    if (propsModel.parcelPath) {
      const parcelPolys = mapPolys(parcelPolysSvg);
      paintFilledPolygons(mask, subW, subH, sub, parcelPolys);
      compositeMask(
        subPixels,
        mask,
        hexToRgba(propsModel.parcelFill, alphaScale),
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
          hexToRgba(propsModel.parcelDetailFill, alphaScale),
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
        hexToRgba(propsModel.primaryFill, alphaScale),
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
          hexToRgba(propsModel.detailFill, alphaScale),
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
        out[outIdx + 3] = Math.min(255, Math.round(pa * 255));
      }
    }
  }
  return out;
}

function paintFilledPolygons(
  mask: Uint8Array,
  subW: number,
  subH: number,
  sub: number,
  polys: readonly Poly[],
): void {
  mask.fill(0);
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
