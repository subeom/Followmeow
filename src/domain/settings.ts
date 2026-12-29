// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  CAT_COLOR_PRESETS,
  COMPANION_STYLES,
  type AppSettings,
  type CatColorPreset,
  type CompanionStyle,
  type LanguageMode,
  type MotionPolicy,
  type CursorPlacement,
  type PlatformName,
} from "./types";
import { ART_STYLE_CHOICES, type ArtStyleChoice } from "./companion-art";

export type SettingsDecodeResult = Readonly<{
  settings: AppSettings;
  warnings: readonly string[];
}>;

export type SettingsPatch = Partial<AppSettings>;

export type SettingsSnapshot = Readonly<{
  settings: AppSettings;
  platform: PlatformName;
}>;

export type SettingsUpdateResult =
  | Readonly<{ ok: true; snapshot: SettingsSnapshot }>
  | Readonly<{ ok: false; error: string }>;

const KNOWN_KEYS = [
  "enabled",
  "companionStyle",
  "artStyle",
  "languageMode",
  "followSpeedPercent",
  "catSizePercent",
  "catColor",
  "cursorPlacement",
  "opacityPercent",
  "cursorGapDip",
  "clipboardReaction",
  "showOverFullScreen",
  "launchAtLogin",
  "motionPolicy",
] as const;
const LANGUAGE_MODES: readonly LanguageMode[] = [
  "automatic",
  "hidden",
  "A",
  "한",
];
const CURSOR_PLACEMENTS: readonly CursorPlacement[] = [
  "auto",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
];

export function defaultSettings(platform: PlatformName): AppSettings {
  return {
    enabled: true,
    companionStyle: "cat",
    artStyle: "classic",
    languageMode: "automatic",
    followSpeedPercent: 100,
    catSizePercent: 50,
    catColor: "auto",
    cursorPlacement: "auto",
    opacityPercent: 100,
    cursorGapDip: 7,
    clipboardReaction: true,
    showOverFullScreen: platform === "darwin",
    launchAtLogin: false,
    motionPolicy: "system",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const SETTINGS_VERSION = 2;

// Builds before version 2 saved the old default style whether or not anyone
// had chosen it, so an unversioned "anime" takes the new default. Any other
// stored style was a deliberate choice and stays.
export function migrateStoredSettings(value: unknown): unknown {
  if (!isRecord(value)) {
    return value;
  }
  const { settingsVersion, ...stored } = value;
  return settingsVersion === undefined && stored.artStyle === "anime"
    ? { ...stored, artStyle: "classic" }
    : stored;
}

export function decodeSettings(
  value: unknown,
  platform: PlatformName,
): SettingsDecodeResult {
  const defaults = defaultSettings(platform);
  if (!isRecord(value)) {
    return { settings: defaults, warnings: ["invalid-json"] };
  }

  const warnings: string[] = [];
  const known = new Set<string>(KNOWN_KEYS);
  for (const key of Object.keys(value).sort()) {
    if (!known.has(key)) {
      warnings.push(`unknown-key:${key}`);
    }
  }

  let enabled = defaults.enabled;
  if (typeof value.enabled === "boolean") {
    enabled = value.enabled;
  } else if ("enabled" in value) {
    warnings.push("invalid-key:enabled");
  }

  let companionStyle = defaults.companionStyle;
  if (COMPANION_STYLES.includes(value.companionStyle as CompanionStyle)) {
    companionStyle = value.companionStyle as CompanionStyle;
  } else if ("companionStyle" in value) {
    warnings.push("invalid-key:companionStyle");
  }

  let artStyle = defaults.artStyle;
  if (ART_STYLE_CHOICES.includes(value.artStyle as ArtStyleChoice)) {
    artStyle = value.artStyle as ArtStyleChoice;
  } else if ("artStyle" in value) {
    warnings.push("invalid-key:artStyle");
  }

  let languageMode = defaults.languageMode;
  if (LANGUAGE_MODES.includes(value.languageMode as LanguageMode)) {
    languageMode = value.languageMode as LanguageMode;
  } else if ("languageMode" in value) {
    warnings.push("invalid-key:languageMode");
  }

  let followSpeedPercent = defaults.followSpeedPercent;
  if (
    typeof value.followSpeedPercent === "number" &&
    Number.isInteger(value.followSpeedPercent) &&
    value.followSpeedPercent >= 75 &&
    value.followSpeedPercent <= 150
  ) {
    followSpeedPercent = value.followSpeedPercent;
  } else if ("followSpeedPercent" in value) {
    warnings.push("invalid-key:followSpeedPercent");
  }

  let catSizePercent = defaults.catSizePercent;
  if (
    typeof value.catSizePercent === "number" &&
    [50, 75, 100, 125, 150].includes(value.catSizePercent)
  ) {
    catSizePercent = value.catSizePercent as AppSettings["catSizePercent"];
  } else if ("catSizePercent" in value) {
    warnings.push("invalid-key:catSizePercent");
  }

  let catColor = defaults.catColor;
  if (CAT_COLOR_PRESETS.includes(value.catColor as CatColorPreset)) {
    catColor = value.catColor as CatColorPreset;
  } else if ("catColor" in value) {
    warnings.push("invalid-key:catColor");
  }

  let cursorPlacement = defaults.cursorPlacement;
  if (
    CURSOR_PLACEMENTS.includes(value.cursorPlacement as CursorPlacement)
  ) {
    cursorPlacement = value.cursorPlacement as CursorPlacement;
  } else if ("cursorPlacement" in value) {
    warnings.push("invalid-key:cursorPlacement");
  }

  let cursorGapDip = defaults.cursorGapDip;
  const legacyCursorGaps = new Map<number, AppSettings["cursorGapDip"]>([
    [24, 4],
    [34, 7],
    [48, 10],
  ]);
  if (
    typeof value.cursorGapDip === "number" &&
    [4, 7, 10].includes(value.cursorGapDip)
  ) {
    cursorGapDip = value.cursorGapDip as AppSettings["cursorGapDip"];
  } else if (
    typeof value.cursorGapDip === "number" &&
    legacyCursorGaps.has(value.cursorGapDip)
  ) {
    cursorGapDip = legacyCursorGaps.get(value.cursorGapDip)!;
  } else if ("cursorGapDip" in value) {
    warnings.push("invalid-key:cursorGapDip");
  }

  let opacityPercent = defaults.opacityPercent;
  if (
    typeof value.opacityPercent === "number" &&
    [50, 75, 90, 100].includes(value.opacityPercent)
  ) {
    opacityPercent = value.opacityPercent as AppSettings["opacityPercent"];
  } else if ("opacityPercent" in value) {
    warnings.push("invalid-key:opacityPercent");
  }

  let showOverFullScreen = defaults.showOverFullScreen;
  if (typeof value.showOverFullScreen === "boolean") {
    showOverFullScreen = value.showOverFullScreen;
  } else if ("showOverFullScreen" in value) {
    warnings.push("invalid-key:showOverFullScreen");
  }

  let clipboardReaction = defaults.clipboardReaction;
  if (typeof value.clipboardReaction === "boolean") {
    clipboardReaction = value.clipboardReaction;
  } else if ("clipboardReaction" in value) {
    warnings.push("invalid-key:clipboardReaction");
  }

  let launchAtLogin = defaults.launchAtLogin;
  if (typeof value.launchAtLogin === "boolean") {
    launchAtLogin = value.launchAtLogin;
  } else if ("launchAtLogin" in value) {
    warnings.push("invalid-key:launchAtLogin");
  }

  let motionPolicy = defaults.motionPolicy;
  if (value.motionPolicy === "system" || value.motionPolicy === "reduced") {
    motionPolicy = value.motionPolicy as MotionPolicy;
  } else if ("motionPolicy" in value) {
    warnings.push("invalid-key:motionPolicy");
  }

  return {
    settings: {
      enabled,
      companionStyle,
      artStyle,
      languageMode,
      followSpeedPercent,
      catSizePercent,
      catColor,
      cursorPlacement,
      opacityPercent,
      cursorGapDip,
      clipboardReaction,
      showOverFullScreen,
      launchAtLogin,
      motionPolicy,
    },
    warnings,
  };
}

export function applySettingsPatch(
  current: AppSettings,
  patch: unknown,
  platform: PlatformName,
): SettingsDecodeResult {
  // One key at a time, except a gallery look: a companion with its style.
  const keys = isRecord(patch) ? Object.keys(patch) : [];
  const look =
    keys.length === 2 && keys.includes("companionStyle") && keys.includes("artStyle");
  if (!isRecord(patch) || (keys.length !== 1 && !look)) {
    return { settings: current, warnings: ["invalid-patch"] };
  }
  return decodeSettings({ ...current, ...patch }, platform);
}
