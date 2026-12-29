// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// What the gallery offers: the classic Cat (the default) and Copilot, then
// every companion in every drawn style, one choice per tile.

import {
  ALTERNATE_COMPANIONS,
  ART_STYLE_LABELS,
  ART_STYLES,
  COMPANION_LABELS,
  rigArtStyle,
  RIG_SPECIES,
  type ArtStyle,
  type RigSpecies,
} from "./companion-art";
import type { SettingsPatch } from "./settings";
import type { AppSettings } from "./types";

export type GalleryChoice = Readonly<{
  id: string;
  label: string;
  patch: SettingsPatch;
}>;

export type GalleryRow = Readonly<{
  species: RigSpecies;
  label: string;
  // In GRID_STYLES order.
  choices: readonly GalleryChoice[];
}>;

export const CLASSIC_CHOICE: GalleryChoice = Object.freeze<GalleryChoice>({
  id: "classic",
  label: "Classic Cat",
  patch: { companionStyle: "cat", artStyle: "classic" },
});

export const COPILOT_CHOICE: GalleryChoice = Object.freeze<GalleryChoice>({
  id: "copilot",
  label: "Copilot (2026)",
  // Copilot has its own art; the chosen style stays for the others.
  patch: { companionStyle: "copilot" },
});

// The tile for the trial 3D cat, shown beside the Classic Cat.
export const MODEL_CHOICE: GalleryChoice = Object.freeze<GalleryChoice>({
  id: "cat:model",
  label: "3D Cat (trial)",
  patch: { companionStyle: "cat", artStyle: "model" },
});

// Styles with a column in the grid; the 3D model is the Cat's alone.
export const GRID_STYLES = ART_STYLES.filter((style) => style !== "model");

export function speciesLabel(species: RigSpecies): string {
  return species === "cat" ? "Cat" : COMPANION_LABELS[species];
}

export const choiceId = (species: RigSpecies, artStyle: ArtStyle): string =>
  `${species}:${artStyle}`;

export function galleryRows(): GalleryRow[] {
  return RIG_SPECIES.map((species) => ({
    species,
    label: speciesLabel(species),
    choices: GRID_STYLES.map((artStyle) => ({
      id: choiceId(species, artStyle),
      label: `${speciesLabel(species)}, ${ART_STYLE_LABELS[artStyle]}`,
      patch: { companionStyle: species, artStyle },
    })),
  }));
}

// The tile showing what the overlay draws now.
export function currentChoiceId(settings: AppSettings): string {
  const companion = settings.companionStyle;
  if (companion === "copilot") {
    return COPILOT_CHOICE.id;
  }
  const species = companion === "cat" ? "cat" : (ALTERNATE_COMPANIONS.find((s) => s === companion) ?? "cat");
  const artStyle = rigArtStyle(species, settings.artStyle);
  return artStyle === null ? CLASSIC_CHOICE.id : choiceId(species, artStyle);
}
