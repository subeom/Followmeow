// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { describe, expect, it } from "vitest";
import { ART_STYLES, RIG_SPECIES } from "../../src/domain/companion-art";
import {
  CLASSIC_CHOICE,
  COPILOT_CHOICE,
  currentChoiceId,
  galleryRows,
  GRID_STYLES,
  MODEL_CHOICE,
} from "../../src/domain/gallery";
import { applySettingsPatch, defaultSettings } from "../../src/domain/settings";

describe("companion gallery", () => {
  it("marks the classic Cat on a fresh install", () => {
    expect(currentChoiceId(defaultSettings("darwin"))).toBe(CLASSIC_CHOICE.id);
  });

  it("applies every tile and marks exactly that one", () => {
    const tiles = [
      CLASSIC_CHOICE,
      COPILOT_CHOICE,
      MODEL_CHOICE,
      ...galleryRows().flatMap((row) => row.choices),
    ];
    // The 3D model is one tile for the Cat, not a column for every animal.
    expect(tiles).toHaveLength(3 + RIG_SPECIES.length * GRID_STYLES.length);
    expect(GRID_STYLES).toEqual(ART_STYLES.filter((style) => style !== "model"));
    expect(new Set(tiles.map((tile) => tile.id)).size).toBe(tiles.length);
    // Each choice is applied on top of the previous one, as clicks are.
    let settings = defaultSettings("darwin");
    for (const tile of [...tiles, CLASSIC_CHOICE]) {
      const result = applySettingsPatch(settings, tile.patch, "darwin");
      expect(result.warnings, tile.id).toEqual([]);
      settings = result.settings;
      expect(currentChoiceId(settings), tile.label).toBe(tile.id);
    }
  });

  it("marks the drawn style for an animal left on classic", () => {
    const settings = { ...defaultSettings("darwin"), companionStyle: "fox" as const };
    expect(currentChoiceId(settings)).toBe("fox:anime");
  });
});
