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
const far = document.querySelector<SVGPathElement>("#cat-far");
const near = document.querySelector<SVGPathElement>("#cat-near");
const bridge = document.querySelector<SVGPathElement>("#cat-bridge");
const halo = document.querySelector<SVGPathElement>("#cat-halo");
const glyph = document.querySelector<HTMLElement>("#followmeow-glyph");

if (
  canvas === null ||
  cat === null ||
  body === null ||
  far === null ||
  near === null ||
  bridge === null ||
  halo === null ||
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

  const model = toViewModel(frame);
  const visualKey = [
    model.visible ? 1 : 0,
    model.farPath,
    model.nearPath,
    model.bridgePath,
    model.bodyColor,
    model.bodyTransform,
    model.haloTransform,
    model.haloAlpha,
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
  canvas.dataset.facing =
    frame.kind === "show" && !frame.facesRight ? "left" : "right";
  canvas.style.width = `${model.width}px`;
  canvas.style.height = `${model.height}px`;
  canvas.style.setProperty("--followmeow-opacity", String(model.opacity));
  cat.style.width = `${model.width}px`;
  cat.style.height = `${model.height}px`;
  setAttribute(body, "transform", model.bodyTransform);
  setAttribute(far, "d", model.farPath);
  setAttribute(near, "d", model.nearPath);
  setAttribute(bridge, "d", model.bridgePath);
  setAttribute(halo, "d", model.haloPath);
  for (const path of [far, near, bridge]) {
    setAttribute(path, "fill", model.bodyColor);
  }
  setAttribute(halo, "fill", model.bodyColor);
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
