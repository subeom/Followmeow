// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import type { CatColorPreset } from "./types";

export const ALTERNATE_COMPANIONS = [
  "fox",
  "bunny",
  "penguin",
  "owl",
  "dragon",
  "robot",
  "ghost",
  "jellyfish",
  "axolotl",
  "hummingbird",
] as const;

export type AlternateCompanionStyle =
  (typeof ALTERNATE_COMPANIONS)[number];

export function isAlternateCompanion(
  style: string | undefined,
): style is AlternateCompanionStyle {
  return (ALTERNATE_COMPANIONS as readonly (string | undefined)[]).includes(
    style,
  );
}

// Everything drawn by the procedural rig; Cat also keeps its classic art.
export const RIG_SPECIES = ["cat", ...ALTERNATE_COMPANIONS] as const;

export type RigSpecies = (typeof RIG_SPECIES)[number];

export const COMPANION_LABELS: Readonly<
  Record<AlternateCompanionStyle, string>
> = Object.freeze({
  fox: "Fox",
  bunny: "Bunny",
  penguin: "Penguin",
  owl: "Owl",
  dragon: "Dragon",
  robot: "Robot",
  ghost: "Ghost",
  jellyfish: "Jellyfish",
  axolotl: "Axolotl",
  hummingbird: "Hummingbird",
});

export const ART_STYLES = ["anime", "clay", "scifi", "watercolor", "oil", "photo", "model"] as const;

export type ArtStyle = (typeof ART_STYLES)[number];

// The long-haired Cat looks are warm white unless a colour is chosen.
export const LONG_WHITE = "#F7F5F2";

export function catStyleCoat(
  artStyle: ArtStyle,
  preset: CatColorPreset | undefined,
  coat: string,
): string {
  const longHaired = artStyle === "photo" || artStyle === "model";
  return longHaired && (preset === undefined || preset === "auto") ? LONG_WHITE : coat;
}

// The 3D cat model is offered for the Cat only.
export const CAT_ONLY_STYLES: readonly ArtStyleChoice[] = ["classic", "model"];

// The classic Cat leads: it is the default look.
export const ART_STYLE_CHOICES = ["classic", ...ART_STYLES] as const;

export type ArtStyleChoice = (typeof ART_STYLE_CHOICES)[number];

export const ART_STYLE_LABELS: Readonly<Record<ArtStyleChoice, string>> =
  Object.freeze({
    classic: "Classic Cat (default)",
    anime: "Anime / Manga",
    clay: "Claymation",
    scifi: "Sci-Fi Hologram",
    watercolor: "Watercolor",
    oil: "Oil Painting",
    photo: "Realistic",
    model: "3D Cat",
  });

// The rig style a companion is drawn in, or null when it uses its own art.
export function rigArtStyle(
  companion: string,
  choice: ArtStyleChoice,
): ArtStyle | null {
  if (companion === "copilot") {
    return null;
  }
  if (choice === "classic") {
    return companion === "cat" ? null : "anime";
  }
  if (choice === "model" && companion !== "cat") {
    return "photo";
  }
  return choice;
}
