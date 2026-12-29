// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Stand-in overlay frames and SVG for the gallery's classic Cat and Copilot
// tiles, built with the same view model the overlay draws from.

import { REST_CLIPBOARD_COMEDY_FRAME } from "../domain/clipboard-comedy";
import { catCoatHex } from "../domain/cat-render";
import type { AppSettings, CatRenderFrame, RenderFrame } from "../domain/types";
import { toViewModel, type RenderViewModel } from "../renderer/view-model";

const REST_LOOK_BACK = {
  phase: "rearHold",
  progress: 0,
  amount: 0,
  headTilt: 0,
  tailSway: 0,
  directionRight: true,
  active: false,
  tailActive: false,
} as const;

function catFrame(settings: AppSettings, idle: boolean, phase: number): CatRenderFrame {
  const bodyColor = catCoatHex("한", settings.catColor);
  return {
    bodyColor,
    farBodyColor: catCoatHex("hidden", settings.catColor),
    haloColor: "#884E62",
    previousGlyph: "한",
    startleGlyph: "hidden",
    sourceTransitionProgress: 1,
    bodyHeadingRadians: 0,
    facingScaleX: 1,
    reducedMotion: false,
    lookBack: REST_LOOK_BACK,
    tail: null,
    transition: {
      active: false,
      progress: 1,
      idleWeight: idle ? 1 : 0,
      movingState: "walk",
      movingPhase: phase,
      targetIdle: idle,
      micro: {
        canonicalProgress: 1,
        localProgress: 0,
        pawHaunch: 0,
        upperTurn: 0,
        headAlign: 0,
        quarter: 0,
        subphase: 0,
        active: false,
      },
      idleLookBack: REST_LOOK_BACK,
      idleTail: null,
    },
    startle: {
      active: false,
      progress: 0,
      recoilOffsetX: 0,
      horizontalScale: 1,
      dorsalLift: 0,
      haloScale: 1,
      haloAlpha: 0,
    },
    clipboard: REST_CLIPBOARD_COMEDY_FRAME,
  };
}

// An overlay frame at time ms: walking in place, or resting when idle.
export function previewFrame(
  companion: "cat" | "copilot",
  settings: AppSettings,
  ms: number,
  idle: boolean,
): RenderFrame {
  return {
    kind: "show",
    sequence: 1,
    observedAtMs: ms,
    bounds: { x: 0, y: 0, width: 66, height: 62 },
    companionStyle: companion,
    catColor: settings.catColor,
    catSizePercent: 100,
    opacityPercent: 100,
    motion: idle ? "idle" : "walk",
    facesRight: true,
    glyph: "한",
    phaseMs: ms,
    cat: catFrame(settings, idle, ((ms / 1000) * 2.4) % 1),
  };
}

const path = (d: string, attributes: string): string =>
  d === "" ? "" : `<path d="${d}" ${attributes}/>`;

// The classic Cat and Copilot as the overlay styles them. ids keeps gradient
// and mask references unique on the page.
export function previewSvg(model: RenderViewModel, ids: string): string {
  const edge = model.edgeColor;
  const moving = `stroke="${edge}" stroke-width="1.1" paint-order="stroke" stroke-linejoin="round" stroke-linecap="round"`;
  const resting = `stroke="${edge}" stroke-width="0.55" stroke-linejoin="round" stroke-linecap="round"`;
  const g = model.glyphs;
  const copilot = model.copilot.active;
  const label =
    g.current === ""
      ? ""
      : `<text x="${g.centerX}" y="${g.currentBaselineY}" font-family="Apple SD Gothic Neo, Malgun Gothic, sans-serif" font-weight="${copilot ? 700 : 600}" font-size="${g.currentFontSize}" fill="${g.currentColor}" text-anchor="middle" dominant-baseline="central"${copilot ? ` stroke="rgba(255,255,255,0.94)" stroke-width="${g.currentFontSize * 0.18}" paint-order="stroke"` : ""}>${g.current}</text>`;
  const gradient = (name: string, from: [string, string], stops: string[]): string =>
    `<linearGradient id="${ids}-${name}" x1="${from[0]}" y1="${from[1]}" x2="14%" y2="92%">` +
    stops.map((color, i) => `<stop offset="${i * 50}%" stop-color="${color}"/>`).join("") +
    `</linearGradient>`;
  const mask = (name: string, knockout: string): string =>
    `<mask id="${ids}-${name}" maskUnits="userSpaceOnUse" x="-12" y="-12" width="54" height="52">` +
    `<rect x="-12" y="-12" width="54" height="52" fill="#fff"/>${path(knockout, 'fill="#000"')}</mask>`;
  const body = copilot
    ? `<defs>${gradient("a", ["62%", "4%"], ["#139FF5", "#3CB7B5", "#C0D332"])}` +
      `${gradient("b", ["84%", "6%"], ["#A04DE8", "#EB5792", "#FDA659"])}` +
      `${mask("ma", model.copilot.formBPath)}${mask("mb", model.copilot.formAPath)}</defs>` +
      path(model.copilot.formAPath, `fill="url(#${ids}-a)" mask="url(#${ids}-ma)"`) +
      path(model.copilot.formBPath, `fill="url(#${ids}-b)" mask="url(#${ids}-mb)"`)
    : path(model.movingFarPath, `fill="${model.farBodyColor}" ${moving} opacity="${model.movingOpacity}"`) +
      path(model.movingNearPath, `fill="${model.bodyColor}" ${moving} opacity="${model.movingOpacity}"`) +
      path(model.movingDetailPath, `fill="none" stroke="${edge}" stroke-width="0.4" stroke-linecap="round" opacity="${model.movingOpacity * 0.75}"`) +
      path(model.idleFarPath, `fill="${model.farBodyColor}" ${resting} opacity="${model.idleOpacity}"`) +
      path(model.idleNearPath, `fill="${model.bodyColor}" ${resting} opacity="${model.idleOpacity}"`);
  return body + label;
}

export function classicModel(
  companion: "cat" | "copilot",
  settings: AppSettings,
  ms: number,
  idle: boolean,
): RenderViewModel {
  return toViewModel(previewFrame(companion, settings, ms, idle));
}
