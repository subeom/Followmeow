// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import type {
  CatIdleLookBackFrame,
  CatIdleTailFrame,
} from "./cat-idle";
import type { ClipboardComedyFrame } from "./clipboard-comedy";
import type { ClipboardGagFrame } from "./clipboard-gags";
import type { CatStartleFrame } from "./cat-startle";
import type { CatTransitionFrame } from "./cat-transition";
import {
  ALTERNATE_COMPANIONS,
  type ArtStyle,
  type ArtStyleChoice,
} from "./companion-art";

export const OVERLAY_SIZE = Object.freeze({ width: 66, height: 62 });
export const DISPLAY_MARGIN_DIP = 7;
export const STALE_CURSOR_MS = 250;
export const LANGUAGE_OBSERVATION_MAX_AGE_MS = 3_000;
export const MAX_FRAME_STEPS = 4;
export const SAMPLE_INTERVAL_MS = 16;

export type Point = Readonly<{ x: number; y: number }>;
export type Size = Readonly<{ width: number; height: number }>;
export type Rect = Point & Size;

export function overlaySizeForPercent(catSizePercent: number): Size {
  return {
    width: Math.round((OVERLAY_SIZE.width * catSizePercent) / 100),
    height: Math.round((OVERLAY_SIZE.height * catSizePercent) / 100),
  };
}
export type DisplaySnapshot = Readonly<{
  id: number;
  bounds: Rect;
}>;
export type CursorSample = Readonly<{
  cursor: Point;
  displays: readonly DisplaySnapshot[];
  displayGeneration: number;
  observedAtMs: number;
  sequence: number;
}>;

export type MotionState = "idle" | "walk" | "run";
export type CursorPlacement =
  | "auto"
  | "topLeft"
  | "topRight"
  | "bottomLeft"
  | "bottomRight";
export const CAT_COLOR_PRESETS = [
  "auto",
  "snow",
  "ginger",
  "blue",
  "cream",
  "peach",
  "lavender",
  "mint",
  "charcoal",
] as const;
export type CatColorPreset = (typeof CAT_COLOR_PRESETS)[number];
export const COMPANION_STYLES = [
  "cat",
  "copilot",
  ...ALTERNATE_COMPANIONS,
] as const;
export type CompanionStyle = (typeof COMPANION_STYLES)[number];
export type LanguageGlyph = "hidden" | "A" | "한";
export type LanguageMode = "automatic" | LanguageGlyph;
export type MotionPolicy = "system" | "reduced";
export type PlatformName = "darwin" | "win32";

export type HideReason =
  | "disabled"
  | "waiting-renderer"
  | "stale-cursor"
  | "screen-unknown"
  | "topology-changed"
  | "overlay-unavailable"
  | "quitting";

export type AppSettings = Readonly<{
  enabled: boolean;
  companionStyle: CompanionStyle;
  // Rendering and motion style of the rigged companions, or the classic Cat.
  artStyle: ArtStyleChoice;
  languageMode: LanguageMode;
  followSpeedPercent: number;
  catSizePercent: 50 | 75 | 100 | 125 | 150;
  catColor: CatColorPreset;
  cursorPlacement: CursorPlacement;
  opacityPercent: 50 | 75 | 90 | 100;
  cursorGapDip: 4 | 7 | 10;
  clipboardReaction: boolean;
  showOverFullScreen: boolean;
  launchAtLogin: boolean;
  motionPolicy: MotionPolicy;
}>;

export type CatRenderFrame = Readonly<{
  bodyColor: string;
  farBodyColor: string;
  haloColor: string;
  previousGlyph: LanguageGlyph;
  startleGlyph: LanguageGlyph;
  sourceTransitionProgress: number;
  bodyHeadingRadians: number;
  facingScaleX: number;
  reducedMotion: boolean;
  lookBack: CatIdleLookBackFrame;
  tail: CatIdleTailFrame | null;
  transition: CatTransitionFrame;
  startle: CatStartleFrame;
  clipboard: ClipboardComedyFrame;
}>;

export type RenderFrame =
  | Readonly<{
      kind: "hide";
      sequence: number;
      observedAtMs: number;
      reason: HideReason;
    }>
  | Readonly<{
      kind: "show";
      sequence: number;
      observedAtMs: number;
      bounds: Rect;
      companionStyle?: CompanionStyle;
      // Sent together, only for rigged companions.
      artStyle?: ArtStyle;
      catColor?: CatColorPreset;
      catSizePercent: 50 | 75 | 100 | 125 | 150;
      opacityPercent: 50 | 75 | 90 | 100;
      motion: MotionState;
      facesRight: boolean;
      glyph: LanguageGlyph;
      phaseMs: number;
      cat: CatRenderFrame;
      // A copy routine to play, while one is running.
      gag?: ClipboardGagFrame;
    }>;
