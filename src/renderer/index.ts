// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import type { RenderFrame } from "../domain/types";
import { toViewModel } from "./view-model";
import { GlyphTransition } from "./glyph-transition";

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
const body = document.querySelector<SVGGElement>("#cat-body");
const movingFar =
  document.querySelector<SVGPathElement>("#cat-moving-far");
const movingNear =
  document.querySelector<SVGPathElement>("#cat-moving-near");
const idleFar =
  document.querySelector<SVGPathElement>("#cat-idle-far");
const idleNear =
  document.querySelector<SVGPathElement>("#cat-idle-near");
const bridge = document.querySelector<SVGPathElement>("#cat-bridge");
const halo = document.querySelector<SVGPathElement>("#cat-halo");
const transitionEdges = [1, 2, 3].map((index) =>
  document.querySelector<SVGPathElement>(
    `#cat-transition-edge-${index}`,
  ),
);
const glyph = document.querySelector<HTMLElement>("#followmeow-glyph");

if (
  canvas === null ||
  cat === null ||
  body === null ||
  movingFar === null ||
  movingNear === null ||
  idleFar === null ||
  idleNear === null ||
  bridge === null ||
  halo === null ||
  transitionEdges.some((edge) => edge === null) ||
  glyph === null
) {
  throw new Error("Followmeow renderer DOM is incomplete");
}

let lastSequence = -1;
let lastVisualKey: string | null = null;
const glyphTransition = new GlyphTransition(
  glyph,
  window.matchMedia("(prefers-reduced-motion: reduce)").matches,
);
window.followmeow.onFrame((frame) => {
  if (frame.sequence <= lastSequence) {
    return;
  }
  lastSequence = frame.sequence;

  if (frame.kind === "show") {
    glyphTransition.setReducedMotion(frame.cat.reducedMotion);
  }
  const model = toViewModel(frame);
  const visualKey = [
    model.visible ? 1 : 0,
    model.movingFarPath,
    model.movingNearPath,
    model.idleFarPath,
    model.idleNearPath,
    model.movingOpacity,
    model.idleOpacity,
    model.bridgePath,
    model.transitionEdgePath,
    model.bodyColor,
    model.farBodyColor,
    model.bodyTransform,
    model.haloTransform,
    model.haloAlpha,
    model.haloColor,
    frame.kind === "show" ? frame.cat.reducedMotion : false,
    model.glyph,
    model.glyphLeftPercent,
    model.glyphTopPercent,
    model.glyphScale,
    model.width,
    model.height,
    model.opacity,
    model.tiltDegrees,
  ].join(":");
  if (visualKey === lastVisualKey) {
    return;
  }
  lastVisualKey = visualKey;
  canvas.dataset.visible = String(model.visible);
  canvas.dataset.reducedMotion =
    frame.kind === "show" ? String(frame.cat.reducedMotion) : "false";
  canvas.dataset.facing =
    frame.kind === "show" && !frame.facesRight ? "left" : "right";
  canvas.style.width = `${model.width}px`;
  canvas.style.height = `${model.height}px`;
  canvas.style.setProperty("--followmeow-opacity", String(model.opacity));
  cat.style.width = `${model.width}px`;
  cat.style.height = `${model.height}px`;
  setAttribute(body, "transform", model.bodyTransform);
  setAttribute(movingFar, "d", model.movingFarPath);
  setAttribute(movingNear, "d", model.movingNearPath);
  setAttribute(idleFar, "d", model.idleFarPath);
  setAttribute(idleNear, "d", model.idleNearPath);
  setAttribute(bridge, "d", model.bridgePath);
  setAttribute(movingFar, "opacity", String(model.movingOpacity));
  setAttribute(movingNear, "opacity", String(model.movingOpacity));
  setAttribute(idleFar, "opacity", String(model.idleOpacity));
  setAttribute(idleNear, "opacity", String(model.idleOpacity));
  for (const edge of transitionEdges) {
    setAttribute(edge!, "d", model.transitionEdgePath);
  }
  setAttribute(halo, "d", model.haloPath);
  for (const path of [movingNear, idleNear, bridge]) {
    setAttribute(path, "fill", model.bodyColor);
  }
  setAttribute(movingFar, "fill", model.farBodyColor);
  setAttribute(idleFar, "fill", model.farBodyColor);
  setAttribute(halo, "fill", model.haloColor);
  setAttribute(halo, "opacity", String(model.haloAlpha));
  setAttribute(halo, "transform", model.haloTransform);
  const visualScale = model.width / 144;
  glyph.style.left = `${model.glyphLeftPercent}%`;
  glyph.style.top = `${model.glyphTopPercent}%`;
  glyph.style.width = `${28 * visualScale * model.glyphScale}px`;
  glyph.style.fontSize =
    `${17 * visualScale * model.glyphScale}px`;
  glyph.style.lineHeight =
    `${24 * visualScale * model.glyphScale}px`;
  glyphTransition.update(model.glyph);
});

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
