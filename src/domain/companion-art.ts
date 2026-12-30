// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { CAT_BODY_COLORS } from "./cat-artwork";
import { catBodyColorBlend } from "./cat-render";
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

// The long-haired Cat looks are warm white; in auto colour they show the
// language instead, 한 white and A the classic Cat's blue-grey, as solid coats.
export const LONG_WHITE = "#F7F5F2";

export function isLanguageCoat(artStyle: ArtStyle, preset: CatColorPreset | undefined): boolean {
  return (artStyle === "photo" || artStyle === "model") && (preset === undefined || preset === "auto");
}

export function catStyleCoat(
  artStyle: ArtStyle,
  preset: CatColorPreset | undefined,
  coat: string,
): string {
  if (!isLanguageCoat(artStyle, preset)) {
    return coat;
  }
  // The coat is the 한/A body colour, blended during a switch; the long coats
  // take the same share of their own blue-grey.
  return catBodyColorBlend(LONG_WHITE, CAT_BODY_COLORS.latin, latinShare(coat));
}

// How far from the 한 body colour toward the A body colour a colour is.
function latinShare(coat: string): number {
  const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const [from, to, at] = [CAT_BODY_COLORS.korean, CAT_BODY_COLORS.latin, coat].map(rgb);
  const span = to!.map((v, k) => v - from![k]!);
  const along = at!.reduce((sum, v, k) => sum + (v - from![k]!) * span[k]!, 0);
  return along / span.reduce((sum, v) => sum + v * v, 0);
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
