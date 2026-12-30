// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { headingPitch, pitchTransform } from "../domain/pitch";
import type { RenderFrame } from "../domain/types";
import { ClassicTail } from "./classic-tail";
import { CompanionStage } from "./companion-canvas";
import { GagPlayer } from "./gag-player";
import { toViewModel, type RenderViewModel } from "./view-model";

declare global {
  interface Window {
    followmeow: Readonly<{
      ready: () => void;
      onFrame: (listener: (frame: RenderFrame) => void) => () => void;
    }>;
  }
}

const canvas = document.querySelector<HTMLElement>("#followmeow-canvas");
const cat = document.querySelector<SVGSVGElement>("#followmeow-cat");
const movingFar =
  document.querySelector<SVGPathElement>("#cat-moving-far");
const movingNear =
  document.querySelector<SVGPathElement>("#cat-moving-near");
const movingDetail =
  document.querySelector<SVGPathElement>("#cat-moving-detail");
const idleFar =
  document.querySelector<SVGPathElement>("#cat-idle-far");
const idleNear =
  document.querySelector<SVGPathElement>("#cat-idle-near");
const halo = document.querySelector<SVGPathElement>("#cat-halo");
const glyphBodyClip = document.querySelector<SVGPathElement>(
  "#cat-glyph-body-clip-path",
);
const glyphBoxClip = document.querySelector<SVGRectElement>(
  "#cat-glyph-box-clip-rect",
);
const glyphPrevious = document.querySelector<SVGTextElement>(
  "#cat-glyph-previous",
);
const glyphCurrent = document.querySelector<SVGTextElement>(
  "#cat-glyph-current",
);
const propsGroup = document.querySelector<SVGGElement>("#cat-props");
const propParcel = document.querySelector<SVGPathElement>("#cat-prop-parcel");
const propParcelDetail = document.querySelector<SVGPathElement>(
  "#cat-prop-parcel-detail",
);
const propPrimary = document.querySelector<SVGPathElement>(
  "#cat-prop-primary",
);
const propDetail = document.querySelector<SVGPathElement>("#cat-prop-detail");
const propSweat = document.querySelector<SVGPathElement>("#cat-prop-sweat");
const copilotBody = document.querySelector<SVGGElement>("#copilot-body");
const copilotAura = document.querySelector<SVGPathElement>("#copilot-aura");
const copilotFormA = document.querySelector<SVGPathElement>("#copilot-form-a");
const copilotFormB = document.querySelector<SVGPathElement>("#copilot-form-b");
const copilotKnockoutA = document.querySelector<SVGPathElement>(
  "#copilot-knockout-a",
);
const copilotKnockoutB = document.querySelector<SVGPathElement>(
  "#copilot-knockout-b",
);
const riggedCanvas = document.querySelector<HTMLCanvasElement>(
  "#alternate-companion-canvas",
);
const gagLayer = document.querySelector<SVGSVGElement>("#gag-layer");

if (
  canvas === null ||
  cat === null ||
  movingFar === null ||
  movingNear === null ||
  movingDetail === null ||
  idleFar === null ||
  idleNear === null ||
  halo === null ||
  glyphBodyClip === null ||
  glyphBoxClip === null ||
  glyphPrevious === null ||
  glyphCurrent === null ||
  propsGroup === null ||
  propParcel === null ||
  propParcelDetail === null ||
  propPrimary === null ||
  propDetail === null ||
  propSweat === null ||
  copilotBody === null ||
  copilotAura === null ||
  copilotFormA === null ||
  copilotFormB === null ||
  copilotKnockoutA === null ||
  copilotKnockoutB === null ||
  riggedCanvas === null ||
  gagLayer === null
) {
  throw new Error("Followmeow renderer DOM is incomplete");
}

const stage = new CompanionStage(riggedCanvas);
const classicTail = new ClassicTail();
let performing: number | null = null;
const gags = new GagPlayer(gagLayer, [cat, riggedCanvas]);
let gagTick: number | null = null;

let lastSequence = -1;
let lastVisualKey: string | null = null;
window.followmeow.onFrame((frame) => {
  if (frame.sequence <= lastSequence) {
    return;
  }
  lastSequence = frame.sequence;
  const model = toViewModel(frame, classicTail.update(frame, window.performance.now()));
  direct(frame, model);
  clown(frame, model);
  const visualKey = [
    model.visible ? 1 : 0,
    model.companionStyle,
    model.copilot.active ? 1 : 0,
    model.copilot.formAPath,
    model.copilot.formBPath,
    model.copilot.auraAlpha,
    model.copilot.auraScale,
    model.alternate.active ? 1 : 0,
    model.movingFarPath,
    model.movingNearPath,
    model.movingDetailPath,
    model.idleFarPath,
    model.idleNearPath,
    model.movingOpacity,
    model.idleOpacity,
    model.edgeColor,
    model.bodyColor,
    model.farBodyColor,
    model.haloTransform,
    model.haloAlpha,
    model.haloColor,
    frame.kind === "show" ? frame.cat.reducedMotion : false,
    model.glyphs.previous,
    model.glyphs.current,
    model.glyphs.previousOpacity,
    model.glyphs.currentOpacity,
    model.glyphs.previousFontSize,
    model.glyphs.currentFontSize,
    model.glyphs.previousBaselineY,
    model.glyphs.currentBaselineY,
    model.glyphs.centerX,
    model.glyphs.centerY,
    model.glyphs.width,
    model.glyphs.height,
    model.glyphs.clipPath,
    model.props.parcelPath,
    model.props.primaryPath,
    model.props.detailPath,
    model.props.sweatPath,
    model.props.opacity,
    model.width,
    model.height,
    model.opacity,
  ].join(":");
  if (visualKey === lastVisualKey) {
    return;
  }
  lastVisualKey = visualKey;
  canvas.dataset.visible = String(model.visible);
  canvas.dataset.companion = model.companionStyle;
  canvas.dataset.rigged = String(model.alternate.active);
  canvas.dataset.reducedMotion =
    frame.kind === "show" ? String(frame.cat.reducedMotion) : "false";
  canvas.dataset.facing =
    frame.kind === "show" && !frame.facesRight ? "left" : "right";
  canvas.style.width = `${model.width}px`;
  canvas.style.height = `${model.height}px`;
  canvas.style.setProperty("--followmeow-opacity", String(model.opacity));
  cat.style.width = `${model.width}px`;
  cat.style.height = `${model.height}px`;
  setAttribute(movingFar, "d", model.movingFarPath);
  setAttribute(movingNear, "d", model.movingNearPath);
  setAttribute(movingDetail, "d", model.movingDetailPath);
  setAttribute(idleFar, "d", model.idleFarPath);
  setAttribute(idleNear, "d", model.idleNearPath);
  setAttribute(movingFar, "opacity", String(model.movingOpacity));
  setAttribute(movingNear, "opacity", String(model.movingOpacity));
  setAttribute(movingDetail, "opacity", String(model.movingOpacity * 0.75));
  setAttribute(idleFar, "opacity", String(model.idleOpacity));
  setAttribute(idleNear, "opacity", String(model.idleOpacity));
  setAttribute(halo, "d", model.haloPath);
  for (const path of [movingFar, movingNear, movingDetail, idleFar, idleNear]) {
    setAttribute(path, "stroke", model.edgeColor);
  }
  for (const path of [movingNear, idleNear]) {
    setAttribute(path, "fill", model.bodyColor);
  }
  setAttribute(movingFar, "fill", model.farBodyColor);
  setAttribute(idleFar, "fill", model.farBodyColor);
  setAttribute(halo, "fill", model.haloColor);
  setAttribute(halo, "opacity", String(model.haloAlpha));
  setAttribute(halo, "transform", model.haloTransform);
  setAttribute(copilotBody, "opacity", model.copilot.active ? "1" : "0");
  setAttribute(copilotFormA, "d", model.copilot.formAPath);
  setAttribute(copilotFormB, "d", model.copilot.formBPath);
  setAttribute(copilotKnockoutA, "d", model.copilot.formAPath);
  setAttribute(copilotKnockoutB, "d", model.copilot.formBPath);
  const copilotAuraPath = model.copilot.active
    ? `${model.copilot.formAPath} ${model.copilot.formBPath}`.trim()
    : "";
  setAttribute(copilotAura, "d", copilotAuraPath);
  setAttribute(copilotAura, "opacity", String(model.copilot.auraAlpha));
  setAttribute(copilotAura, "transform", model.haloTransform);
  setAttribute(glyphBodyClip, "d", model.glyphs.clipPath);
  setAttribute(
    glyphBoxClip,
    "x",
    String(model.glyphs.centerX - model.glyphs.width / 2),
  );
  setAttribute(
    glyphBoxClip,
    "y",
    String(model.glyphs.centerY - model.glyphs.height / 2),
  );
  setAttribute(glyphBoxClip, "width", String(model.glyphs.width));
  setAttribute(glyphBoxClip, "height", String(model.glyphs.height));
  renderGlyph(
    glyphPrevious,
    model.glyphs.previous,
    model.glyphs.previousOpacity,
    model.glyphs.previousFontSize,
    model.glyphs.previousColor,
    model.glyphs.centerX,
    model.glyphs.previousBaselineY,
  );
  renderGlyph(
    glyphCurrent,
    model.glyphs.current,
    model.glyphs.currentOpacity,
    model.glyphs.currentFontSize,
    model.glyphs.currentColor,
    model.glyphs.centerX,
    model.glyphs.currentBaselineY,
  );
  setAttribute(propsGroup, "opacity", String(model.props.opacity));
  setAttribute(propParcel, "d", model.props.parcelPath);
  setAttribute(propParcel, "fill", model.props.parcelFill);
  setAttribute(propParcelDetail, "d", model.props.parcelDetailPath);
  setAttribute(propParcelDetail, "fill", model.props.parcelDetailFill);
  setAttribute(propPrimary, "d", model.props.primaryPath);
  setAttribute(propPrimary, "fill", model.props.primaryFill);
  setAttribute(propDetail, "d", model.props.detailPath);
  setAttribute(propDetail, "fill", model.props.detailFill);
  setAttribute(propSweat, "d", model.props.sweatPath);
  setAttribute(propSweat, "fill", "#5BC0EB");
});

// Copy routines run on the page's clock, so they stay smooth between frames.
function clown(frame: RenderFrame, model: RenderViewModel): void {
  if (frame.kind === "hide") {
    gags.stop();
    return;
  }
  tipGags(frame, model);
  const playing = gags.update(
    {
      gag: frame.gag ?? null,
      facesRight: frame.facesRight,
      glyph: model.glyphs.current,
      style: model.companionStyle === "copilot" ? "classic" : (frame.artStyle ?? "classic"),
      reducedMotion: frame.cat.reducedMotion,
    },
    window.performance.now(),
  );
  if (playing && gagTick === null) {
    gagTick = window.requestAnimationFrame(clownOn);
  }
}

// The props of a copy routine tip with the companion under them.
function tipGags(
  frame: Extract<RenderFrame, { kind: "show" }>,
  model: RenderViewModel,
): void {
  const species = model.alternate.species;
  const look = species ?? (model.companionStyle === "copilot" ? "copilot" : "classic");
  const [a, b, c, d, e, f] = pitchTransform(
    look,
    model.companionStyle,
    headingPitch(frame.cat.bodyHeadingRadians),
    frame.facesRight ? 1 : -1,
  );
  // The same tip in CSS pixels: the view box sits centred in the overlay.
  const scale = Math.min(model.width / 30, model.height / 28);
  const x = (model.width - 30 * scale) / 2;
  const y = (model.height - 28 * scale) / 2;
  gagLayer!.style.transformOrigin = "0 0";
  gagLayer!.style.transform = `matrix(${a}, ${b}, ${c}, ${d}, ${x - (a * x + c * y) + scale * e}, ${y - (b * x + d * y) + scale * f})`;
}

function clownOn(): void {
  gagTick = gags.tick(window.performance.now())
    ? window.requestAnimationFrame(clownOn)
    : null;
}

// Rigged companions keep acting between frames, so they run their own loop.
function direct(frame: RenderFrame, model: RenderViewModel): void {
  const { species } = model.alternate;
  if (frame.kind === "hide" || species === null) {
    stage.stop();
    rest();
    return;
  }
  const now = window.performance.now();
  stage.update(
    {
      species,
      artStyle: model.alternate.artStyle,
      motion: model.alternate.motion,
      facesRight: model.alternate.facesRight,
      x: frame.bounds.x,
      y: frame.bounds.y,
      width: model.width,
      height: model.height,
      coat: model.alternate.coat,
      solidCoat: model.alternate.solidCoat,
      ...(model.alternate.clipboard === null
        ? {}
        : { clipboard: model.alternate.clipboard }),
      startled: model.alternate.startled,
      reducedMotion: model.alternate.reducedMotion,
      pitch: model.alternate.pitch,
      glyphs: [
        { text: model.glyphs.previous, opacity: model.glyphs.previousOpacity },
        { text: model.glyphs.current, opacity: model.glyphs.currentOpacity },
      ],
    },
    now,
  );
  stage.tick(now);
  if (model.alternate.reducedMotion) {
    rest();
  } else if (performing === null) {
    performing = window.requestAnimationFrame(perform);
  }
}

function perform(): void {
  stage.tick(window.performance.now());
  performing = window.requestAnimationFrame(perform);
}

function rest(): void {
  if (performing !== null) {
    window.cancelAnimationFrame(performing);
    performing = null;
  }
}

function renderGlyph(
  element: SVGTextElement,
  glyph: "" | "A" | "한",
  opacity: number,
  fontSize: number,
  fill: string,
  x: number,
  y: number,
): void {
  setAttribute(element, "x", String(x));
  setAttribute(element, "y", String(y));
  setAttribute(element, "font-size", String(fontSize));
  setAttribute(element, "fill", fill);
  setAttribute(element, "opacity", String(opacity));
  if (element.textContent !== glyph) {
    element.textContent = glyph;
  }
}

function setAttribute(
  element: SVGElement,
  name: string,
  value: string,
): void {
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

window.followmeow.ready();
