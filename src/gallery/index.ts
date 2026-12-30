// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The companion gallery: live thumbnails of every look, the current one marked,
// one click to apply. Only the hovered, focused and current tiles move, and
// none of them under Reduce motion.

import { catCoatHex } from "../domain/cat-render";
import { ART_STYLE_LABELS, catStyleCoat, isLanguageCoat, type ArtStyle, type RigSpecies } from "../domain/companion-art";
import {
  CLASSIC_CHOICE,
  COPILOT_CHOICE,
  currentChoiceId,
  galleryRows,
  GRID_STYLES,
  MODEL_CHOICE,
  type GalleryChoice,
} from "../domain/gallery";
import type { SettingsSnapshot } from "../domain/settings";
import type { AppSettings } from "../domain/types";
import { CompanionStage } from "../renderer/companion-canvas";
import type { SettingsBridge } from "../settings/index";
import { classicModel, previewSvg } from "./previews";

// Pixels per second the previews pretend to travel while walking in place.
const PREVIEW_SPEED = 36;
const FRAME_MS = 33;

type Tile = Readonly<{
  choice: GalleryChoice;
  button: HTMLButtonElement;
  // Draws one still pose.
  rest: (settings: AppSettings) => void;
  // Draws the walk at time ms.
  move: (settings: AppSettings, ms: number) => void;
}>;

function element<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  className: string,
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function rigTile(
  document: Document,
  choice: GalleryChoice,
  species: RigSpecies,
  artStyle: ArtStyle,
  [width, height]: readonly [number, number] = [88, 82],
): Tile {
  const button = element(document, "button", "tile");
  const canvas = element(document, "canvas", "preview");
  button.append(canvas);
  const stage = new CompanionStage(canvas);
  let x = 0;
  let last: number | null = null;
  const draw = (settings: AppSettings, ms: number, walking: boolean): void => {
    const coat =
      species !== "cat"
        ? settings.catColor === "auto"
          ? null
          : catCoatHex("한", settings.catColor)
        : catStyleCoat(artStyle, settings.catColor, catCoatHex("한", settings.catColor));
    x += walking && last !== null ? ((ms - last) / 1000) * PREVIEW_SPEED : 0;
    last = walking ? ms : null;
    stage.update(
      {
        species,
        artStyle,
        motion: walking ? "walk" : "idle",
        facesRight: true,
        x,
        y: 0,
        width,
        height,
        coat,
        solidCoat: species === "cat" && isLanguageCoat(artStyle, settings.catColor),
        startled: false,
        reducedMotion: !walking,
        glyphs: [{ text: "한", opacity: 1 }],
      },
      ms,
    );
    stage.tick(ms);
  };
  return {
    choice,
    button,
    rest: (settings) => draw(settings, 0, false),
    move: (settings, ms) => draw(settings, ms, true),
  };
}

function classicTile(
  document: Document,
  choice: GalleryChoice,
  companion: "cat" | "copilot",
): Tile {
  const button = element(document, "button", "tile featured-tile");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 30 28");
  svg.setAttribute("class", "preview");
  button.append(svg);
  const draw = (settings: AppSettings, ms: number, idle: boolean): void => {
    svg.innerHTML = previewSvg(classicModel(companion, settings, ms, idle), `preview-${companion}`);
  };
  return {
    choice,
    button,
    rest: (settings) => draw(settings, 0, true),
    move: (settings, ms) => draw(settings, ms, false),
  };
}

export async function mountGallery(
  document: Document,
  bridge: SettingsBridge = window.followmeowSettings,
): Promise<void> {
  const featured = document.querySelector<HTMLElement>("#featured");
  const grid = document.querySelector<HTMLElement>("#looks");
  const status = document.querySelector<HTMLElement>("#gallery-status");
  if (featured === null || grid === null || status === null) {
    throw new Error("Followmeow gallery DOM is incomplete");
  }
  const view = document.defaultView;
  let snapshot: SettingsSnapshot = await bridge.getSnapshot();

  const tiles: Tile[] = [];
  // Rows of tiles, for arrow-key movement.
  const layout: Tile[][] = [];
  const named = (tile: Tile, title: string, note = ""): Tile => {
    tile.button.type = "button";
    tile.button.dataset.choice = tile.choice.id;
    tile.button.setAttribute("aria-label", note === "" ? title : `${title} (${note})`);
    tile.button.title = tile.choice.label;
    tiles.push(tile);
    return tile;
  };

  const classic = named(classicTile(document, CLASSIC_CHOICE, "cat"), CLASSIC_CHOICE.label, "default");
  classic.button.append(
    element(document, "span", "caption", CLASSIC_CHOICE.label),
    element(document, "span", "badge", "Default"),
  );
  const copilot = named(classicTile(document, COPILOT_CHOICE, "copilot"), COPILOT_CHOICE.label);
  copilot.button.append(element(document, "span", "caption", COPILOT_CHOICE.label));
  const model = named(rigTile(document, MODEL_CHOICE, "cat", "model", [165, 154]), MODEL_CHOICE.label);
  model.button.classList.add("featured-tile", "model-tile");
  model.button.append(element(document, "span", "caption", MODEL_CHOICE.label));
  featured.append(classic.button, copilot.button, model.button);
  layout.push([classic, copilot, model]);

  grid.append(element(document, "span", "corner"));
  for (const artStyle of GRID_STYLES) {
    grid.append(element(document, "span", "column-heading", ART_STYLE_LABELS[artStyle]));
  }
  for (const row of galleryRows()) {
    grid.append(element(document, "span", "row-heading", row.label));
    layout.push(
      row.choices.map((choice, i) => {
        const tile = named(rigTile(document, choice, row.species, GRID_STYLES[i]!), choice.label);
        grid.append(tile.button);
        return tile;
      }),
    );
  }

  const visible = new Set<Tile>();
  let hovered: Tile | null = null;
  let focused: Tile | null = null;
  let current: Tile | null = null;
  const moving = new Set<Tile>();
  let loop: number | null = null;
  let lastFrame = 0;

  const still = (): boolean =>
    snapshot.settings.motionPolicy === "reduced" ||
    view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  const wanted = (): Set<Tile> =>
    new Set(
      still()
        ? []
        : [hovered, focused, current].filter(
            (tile): tile is Tile => tile !== null && visible.has(tile),
          ),
    );

  const animate = (ms: number): void => {
    loop = null;
    if (ms - lastFrame >= FRAME_MS) {
      lastFrame = ms;
      for (const tile of moving) {
        tile.move(snapshot.settings, ms);
      }
    }
    schedule();
  };
  const schedule = (): void => {
    if (loop === null && moving.size > 0 && view) {
      loop = view.requestAnimationFrame(animate);
    }
  };

  // Tiles that stopped moving go back to their still pose.
  const direct = (): void => {
    const next = wanted();
    for (const tile of moving) {
      if (!next.has(tile)) {
        moving.delete(tile);
        tile.rest(snapshot.settings);
      }
    }
    for (const tile of next) {
      moving.add(tile);
    }
    schedule();
  };

  const mark = (): void => {
    const id = currentChoiceId(snapshot.settings);
    current = tiles.find((tile) => tile.choice.id === id) ?? null;
    for (const tile of tiles) {
      tile.button.setAttribute("aria-pressed", String(tile === current));
    }
    direct();
  };

  const tabTo = (target: Tile): void => {
    for (const tile of tiles) {
      tile.button.tabIndex = tile === target ? 0 : -1;
    }
  };

  const choose = async (tile: Tile): Promise<void> => {
    status.textContent = "";
    try {
      const result = await bridge.update(tile.choice.patch);
      if (!result.ok) {
        status.textContent = result.error;
        return;
      }
      snapshot = result.snapshot;
      mark();
      status.textContent = snapshot.settings.enabled
        ? `${tile.choice.label} applied.`
        : `${tile.choice.label} saved. Followmeow is turned off.`;
    } catch {
      status.textContent = "settings-save-failed";
    }
  };

  const Observer = view?.IntersectionObserver;
  const observer = Observer
    ? new Observer((entries) => {
        for (const entry of entries) {
          const tile = tiles.find((t) => t.button === entry.target)!;
          if (entry.isIntersecting) {
            if (!visible.has(tile)) {
              visible.add(tile);
              tile.rest(snapshot.settings);
            }
          } else {
            visible.delete(tile);
          }
        }
        direct();
      })
    : null;

  layout.forEach((row, r) => {
    row.forEach((tile, c) => {
      tile.button.addEventListener("click", () => void choose(tile));
      tile.button.addEventListener("pointerenter", () => {
        hovered = tile;
        direct();
      });
      tile.button.addEventListener("pointerleave", () => {
        hovered = hovered === tile ? null : hovered;
        direct();
      });
      tile.button.addEventListener("focus", () => {
        focused = tile;
        tabTo(tile);
        direct();
      });
      tile.button.addEventListener("blur", () => {
        focused = focused === tile ? null : focused;
        direct();
      });
      tile.button.addEventListener("keydown", (event) => {
        const move: Record<string, [number, number]> = {
          ArrowLeft: [0, -1],
          ArrowRight: [0, 1],
          ArrowUp: [-1, 0],
          ArrowDown: [1, 0],
        };
        const step = move[event.key];
        if (step === undefined) {
          return;
        }
        event.preventDefault();
        const nextRow = layout[r + step[0]] ?? row;
        const next = nextRow[Math.max(0, Math.min(nextRow.length - 1, c + step[1]))]!;
        next.button.focus();
      });
    });
  });

  mark();
  tabTo(current ?? classic);
  for (const tile of tiles) {
    if (observer) {
      observer.observe(tile.button);
    } else {
      visible.add(tile);
      tile.rest(snapshot.settings);
    }
  }
  direct();

  bridge.onSnapshot((next) => {
    const previous = snapshot.settings;
    snapshot = next;
    mark();
    // A new coat or motion preference redraws the still pictures.
    if (
      previous.catColor !== next.settings.catColor ||
      previous.motionPolicy !== next.settings.motionPolicy
    ) {
      for (const tile of visible) {
        if (!moving.has(tile)) {
          tile.rest(next.settings);
        }
      }
    }
  });
}

if (typeof window !== "undefined" && window.followmeowSettings) {
  void mountGallery(document);
}
