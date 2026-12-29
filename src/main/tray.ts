// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  ALTERNATE_COMPANIONS,
  ART_STYLE_CHOICES,
  ART_STYLE_LABELS,
  CAT_ONLY_STYLES,
  COMPANION_LABELS,
  rigArtStyle,
  type ArtStyleChoice,
} from "../domain/companion-art";
import type {
  AppSettings,
  CatColorPreset,
  CompanionStyle,
  LanguageMode,
  CursorPlacement,
  PlatformName,
} from "../domain/types";

export type TrayAction =
  | { type: "toggle-enabled"; value: boolean }
  | { type: "set-companion-style"; value: CompanionStyle }
  | { type: "set-art-style"; value: ArtStyleChoice }
  | { type: "set-language"; value: LanguageMode }
  | { type: "set-speed"; value: 75 | 100 | 125 | 150 }
  | { type: "set-cat-size"; value: 50 | 75 | 100 | 125 | 150 }
  | { type: "set-cat-color"; value: CatColorPreset }
  | { type: "set-opacity"; value: 50 | 75 | 90 | 100 }
  | { type: "set-cursor-gap"; value: 4 | 7 | 10 }
  | { type: "set-cursor-placement"; value: CursorPlacement }
  | { type: "set-clipboard-reaction"; value: boolean }
  | { type: "set-reduced-motion"; value: boolean }
  | { type: "set-full-screen"; value: boolean }
  | { type: "set-launch-at-login"; value: boolean }
  | { type: "about" }
  | { type: "open-settings" }
  | { type: "open-gallery" }
  | { type: "quit" };

export type TrayMenuEntry = Readonly<{
  label: string;
  type?: "normal" | "checkbox" | "radio" | "separator" | "submenu";
  enabled?: boolean;
  checked?: boolean;
  action?: TrayAction;
  items?: readonly TrayMenuEntry[];
}>;

export function buildTrayMenuModel(
  version: string,
  settings: AppSettings,
  platform: PlatformName,
): TrayMenuEntry[] {
  const languageItems: readonly TrayMenuEntry[] = [
    {
      label: "Automatic",
      type: "radio",
      checked: settings.languageMode === "automatic",
      action: { type: "set-language", value: "automatic" },
    },
    {
      label: "Hidden",
      type: "radio",
      checked: settings.languageMode === "hidden",
      action: { type: "set-language", value: "hidden" },
    },
    {
      label: "A",
      type: "radio",
      checked: settings.languageMode === "A",
      action: { type: "set-language", value: "A" },
    },
    {
      label: "한",
      type: "radio",
      checked: settings.languageMode === "한",
      action: { type: "set-language", value: "한" },
    },
  ];
  const speedItems: readonly TrayMenuEntry[] = (
    [
      ["Calm (75%)", 75],
      ["Normal (100%)", 100],
      ["Playful (125%)", 125],
      ["Quick (150%)", 150],
    ] as const
  ).map(([label, value]) => ({
    label,
    type: "radio",
    checked: settings.followSpeedPercent === value,
    action: { type: "set-speed", value },
  }));
  const sizeItems: readonly TrayMenuEntry[] = (
    [50, 75, 100, 125, 150] as const
  ).map((value) => ({
    label: `${value}%`,
    type: "radio",
    checked: settings.catSizePercent === value,
    action: { type: "set-cat-size", value },
  }));
  const colorItems: readonly TrayMenuEntry[] = (
    [
      ["Auto (한/A)", "auto"],
      ["Snow White", "snow"],
      ["Cheese Ginger", "ginger"],
      ["Russian Blue", "blue"],
      ["Cream Latte", "cream"],
      ["Sakura Peach", "peach"],
      ["Lavender Mist", "lavender"],
      ["Sage Mint", "mint"],
      ["Midnight Black", "charcoal"],
    ] as const
  ).map(([label, value]) => ({
    label,
    type: "radio",
    checked: settings.catColor === value,
    action: { type: "set-cat-color", value },
  }));
  const opacityItems: readonly TrayMenuEntry[] = (
    [50, 75, 90, 100] as const
  ).map((value) => ({
    label: `${value}%`,
    type: "radio",
    checked: settings.opacityPercent === value,
    action: { type: "set-opacity", value },
  }));
  const cursorDistanceItems: readonly TrayMenuEntry[] = (
    [
      ["Close (4)", 4],
      ["Normal (7)", 7],
      ["Far (10)", 10],
    ] as const
  ).map(([label, value]) => ({
    label,
    type: "radio",
    checked: settings.cursorGapDip === value,
    action: { type: "set-cursor-gap", value },
  }));
  const cursorPlacementItems: readonly TrayMenuEntry[] = (
    [
      ["Auto trail", "auto"],
      ["Top left", "topLeft"],
      ["Top right", "topRight"],
      ["Bottom left", "bottomLeft"],
      ["Bottom right", "bottomRight"],
    ] as const
  ).map(([label, value]) => ({
    label,
    type: "radio",
    checked: settings.cursorPlacement === value,
    action: { type: "set-cursor-placement", value },
  }));

  const companionItems: readonly TrayMenuEntry[] = [
    {
      label: "Cat",
      type: "radio",
      checked: settings.companionStyle === "cat",
      action: { type: "set-companion-style", value: "cat" },
    },
    {
      label: "Copilot (2026)",
      type: "radio",
      checked: settings.companionStyle === "copilot",
      action: { type: "set-companion-style", value: "copilot" },
    },
    ...ALTERNATE_COMPANIONS.map((style) => ({
      label: COMPANION_LABELS[style],
      type: "radio" as const,
      checked: settings.companionStyle === style,
      action: { type: "set-companion-style" as const, value: style },
    })),
  ];
  // The rig styles apply to every companion but Copilot; only the Cat also has
  // its classic art and the trial 3D model.
  const companion = settings.companionStyle;
  const shownStyle =
    companion === "copilot"
      ? null
      : (rigArtStyle(companion, settings.artStyle) ?? "classic");
  const artStyleItems: readonly TrayMenuEntry[] = ART_STYLE_CHOICES.map(
    (value) => ({
      label: ART_STYLE_LABELS[value],
      type: "radio",
      checked: shownStyle === value,
      enabled:
        companion !== "copilot" && (!CAT_ONLY_STYLES.includes(value) || companion === "cat"),
      action: { type: "set-art-style", value },
    }),
  );
  const entries: TrayMenuEntry[] = [
    { label: `Followmeow ${version}`, enabled: false },
    {
      label: "Enable Followmeow",
      type: "checkbox",
      checked: settings.enabled,
      action: { type: "toggle-enabled", value: !settings.enabled },
    },
    { label: "separator", type: "separator" },
    { label: "Gallery…", action: { type: "open-gallery" } },
    { label: "Companion", type: "submenu", items: companionItems },
    { label: "Animation style", type: "submenu", items: artStyleItems },
    { label: "Torso label", type: "submenu", items: languageItems },
    { label: "Follow speed", type: "submenu", items: speedItems },
    { label: "Cat size", type: "submenu", items: sizeItems },
    { label: "Cat color", type: "submenu", items: colorItems },
    { label: "Opacity", type: "submenu", items: opacityItems },
    {
      label: "Cursor distance",
      type: "submenu",
      items: cursorDistanceItems,
    },
    {
      label: "Cursor position",
      type: "submenu",
      items: cursorPlacementItems,
    },
    {
      label: "Clipboard comedy",
      type: "checkbox",
      checked: settings.clipboardReaction,
      action: {
        type: "set-clipboard-reaction",
        value: !settings.clipboardReaction,
      },
    },
    {
      label: "Reduce motion",
      type: "checkbox",
      checked: settings.motionPolicy === "reduced",
      action: {
        type: "set-reduced-motion",
        value: settings.motionPolicy !== "reduced",
      },
    },
  ];
  if (platform === "darwin") {
    entries.push({
      label: "Show over full screen",
      type: "checkbox",
      checked: settings.showOverFullScreen,
      action: {
        type: "set-full-screen",
        value: !settings.showOverFullScreen,
      },
    });
  }
  return [
    ...entries,
    {
      label: "Launch at login",
      type: "checkbox",
      checked: settings.launchAtLogin,
      action: {
        type: "set-launch-at-login",
        value: !settings.launchAtLogin,
      },
    },
    { label: "separator", type: "separator" },
    { label: "Settings…", action: { type: "open-settings" } },
    { label: "About Followmeow", action: { type: "about" } },
    { label: "Quit", action: { type: "quit" } },
  ];
}
