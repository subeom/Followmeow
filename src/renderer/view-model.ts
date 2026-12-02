// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  CAT_BODY_COLORS,
  type CatPathCommand,
} from "../domain/cat-artwork";
import type {
  CatIdleLookBackFrame,
  CatIdleTailFrame,
} from "../domain/cat-idle";
import {
  catBodyPoint,
  catGlyphColor,
  catLabelPreference,
  catPose,
  catRenderedPathData,
  catRenderPoint,
  catTransitionLabelPreference,
  type CatPose,
  type CatRenderPointOptions,
} from "../domain/cat-render";
import type { CatStartleFrame } from "../domain/cat-startle";
import {
  applyCatTransitionMicroOffset,
  applyCatTransitionPoint,
  type CatTransitionFrame,
} from "../domain/cat-transition";
import type { Point, RenderFrame } from "../domain/types";

const CAT_SVG_VERTICAL_OFFSET = 24;
const CAT_PIVOT = Object.freeze({ x: 15, y: 14 });
const CAT_SVG_PIVOT = catPointToSvg(CAT_PIVOT);

export type RenderViewModel = Readonly<{
  visible: boolean;
  movingFarPath: string;
  movingNearPath: string;
  idleFarPath: string;
  idleNearPath: string;
  movingOpacity: number;
  idleOpacity: number;
  bridgePath: string;
  transitionEdgePath: string;
  haloPath: string;
  bodyColor: string;
  farBodyColor: string;
  haloColor: string;
  bodyTransform: string;
  haloTransform: string;
  haloAlpha: number;
  glyph: "" | "A" | "한";
  glyphLeftPercent: number;
  glyphTopPercent: number;
  glyphScale: number;
  glyphs: Readonly<{
    previous: "" | "A" | "한";
    current: "" | "A" | "한";
    previousOpacity: number;
    currentOpacity: number;
    previousColor: string;
    currentColor: string;
    previousFontSize: number;
    currentFontSize: number;
    previousMinimumFontSize: number;
    currentMinimumFontSize: number;
    centerX: number;
    centerY: number;
    width: number;
    height: number;
    clipPath: string;
  }>;
  width: number;
  height: number;
  opacity: number;
  tiltDegrees: number;
}>;

const HIDDEN_MODEL: RenderViewModel = {
  visible: false,
  movingFarPath: "",
  movingNearPath: "",
  idleFarPath: "",
  idleNearPath: "",
  movingOpacity: 0,
  idleOpacity: 0,
  bridgePath: "",
  transitionEdgePath: "",
  haloPath: "",
  bodyColor: CAT_BODY_COLORS.korean,
  farBodyColor: "#D3D6DA",
  haloColor: "#884E62",
  bodyTransform: `rotate(0 ${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y})`,
  haloTransform:
    `translate(${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y}) scale(1) ` +
    `translate(${-CAT_SVG_PIVOT.x} ${-CAT_SVG_PIVOT.y})`,
  haloAlpha: 0,
  glyph: "",
  glyphLeftPercent: 50,
  glyphTopPercent: 50,
  glyphScale: 1,
  glyphs: {
    previous: "",
    current: "",
    previousOpacity: 0,
    currentOpacity: 0,
    previousColor: "#30425A",
    currentColor: "#884E62",
    previousFontSize: 0,
    currentFontSize: 0,
    previousMinimumFontSize: 0,
    currentMinimumFontSize: 0,
    centerX: 15,
    centerY: 14,
    width: 8,
    height: 7,
    clipPath: "",
  },
  width: 144,
  height: 96,
  opacity: 1,
  tiltDegrees: 0,
};

const REST_LOOK_BACK: CatIdleLookBackFrame = Object.freeze({
  phase: "rearHold",
  progress: 0,
  amount: 0,
  headTilt: 0,
  tailSway: 0,
  directionRight: true,
  active: false,
  tailActive: false,
});

export function toViewModel(frame: RenderFrame): RenderViewModel {
  if (frame.kind === "hide") {
    return HIDDEN_MODEL;
  }

  const geometry = renderCatGeometry(frame);
  const haloTransform =
    `translate(${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y}) ` +
    `scale(${formatNumber(frame.cat.startle.haloScale)}) ` +
    `translate(${-CAT_SVG_PIVOT.x} ${-CAT_SVG_PIVOT.y})`;
  return {
    visible: true,
    movingFarPath: geometry.movingFarPath,
    movingNearPath: geometry.movingNearPath,
    idleFarPath: geometry.idleFarPath,
    idleNearPath: geometry.idleNearPath,
    movingOpacity: geometry.movingOpacity,
    idleOpacity: geometry.idleOpacity,
    bridgePath: geometry.bridgePath,
    transitionEdgePath: geometry.transitionEdgePath,
    haloPath: geometry.haloPath,
    bodyColor: frame.cat.bodyColor,
    farBodyColor: frame.cat.farBodyColor,
    haloColor: frame.cat.haloColor,
    bodyTransform:
      `rotate(${formatNumber(frame.tiltDegrees)} ${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y})`,
    haloTransform,
    haloAlpha: frame.cat.startle.active
      ? frame.cat.startle.haloAlpha
      : 0,
    glyph: frame.glyph === "hidden" ? "" : frame.glyph,
    glyphLeftPercent: geometry.glyphLeftPercent,
    glyphTopPercent: geometry.glyphTopPercent,
    glyphScale: geometry.glyphScale,
    glyphs: renderGlyphModel(frame, geometry),
    width: frame.bounds.width,
    height: frame.bounds.height,
    opacity: frame.opacityPercent / 100,
    tiltDegrees: frame.tiltDegrees,
  };
}

export function catPointToSvg(point: Point): Point {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return point;
  }
  return {
    x: point.x,
    y: CAT_SVG_VERTICAL_OFFSET - point.y,
  };
}

function renderCatGeometry(
  frame: Extract<RenderFrame, { kind: "show" }>,
): Readonly<{
  movingFarPath: string;
  movingNearPath: string;
  idleFarPath: string;
  idleNearPath: string;
  movingOpacity: number;
  idleOpacity: number;
  bridgePath: string;
  transitionEdgePath: string;
  haloPath: string;
  glyphLeftPercent: number;
  glyphTopPercent: number;
  glyphScale: number;
  glyphCenterX: number;
  glyphCenterY: number;
  glyphClipPath: string;
}> {
  const normalMotion =
    frame.motion === "turn" ? "walk" : frame.motion;
  const normalPose = catPose(normalMotion, frame.phaseMs, false);
  const baseOptions = {
    facingRight: frame.facesRight,
    facingScaleX: frame.cat.facingScaleX,
    headingRadians: frame.cat.bodyHeadingRadians,
    lookBack: frame.cat.lookBack,
    tail: frame.cat.tail,
    startle: frame.cat.startle,
  } satisfies Omit<CatRenderPointOptions, "part">;

  if (!frame.cat.transition.active) {
    const farPath = renderedPath(
      normalPose.artwork.far,
      normalPose,
      { ...baseOptions, part: "far" },
    );
    const nearPath = renderedPath(
      normalPose.artwork.near,
      normalPose,
      { ...baseOptions, part: "near" },
    );
    const glyphCenter = catBodyPoint(
      languageCenter(normalPose),
      frame.facesRight,
      frame.cat.facingScaleX,
      frame.cat.bodyHeadingRadians,
    );
    const isIdle = frame.motion === "idle";
    const fullPath = `${farPath} ${nearPath}`.trim();
    return {
      movingFarPath: isIdle ? "" : farPath,
      movingNearPath: isIdle ? "" : nearPath,
      idleFarPath: isIdle ? farPath : "",
      idleNearPath: isIdle ? nearPath : "",
      movingOpacity: isIdle ? 0 : 1,
      idleOpacity: isIdle ? 1 : 0,
      bridgePath: "",
      transitionEdgePath: "",
      haloPath: fullPath,
      glyphCenterX: catPointToSvg(glyphCenter).x,
      glyphCenterY: catPointToSvg(glyphCenter).y,
      glyphClipPath: nearPath,
      ...glyphPlacement(catPointToSvg(glyphCenter), 1),
    };
  }

  const movingPose = catPose(
    frame.cat.transition.movingState,
    frame.cat.transition.movingPhase * 750,
    false,
  );
  const idlePose = catPose("idle", 0, false);
  const transitionStartle = frame.cat.startle;
  const movingOptions = {
    ...baseOptions,
    lookBack: REST_LOOK_BACK,
    tail: null,
    startle: transitionStartle,
  };
  const idleOptions = {
    ...baseOptions,
    lookBack: frame.cat.transition.idleLookBack,
    tail: frame.cat.transition.idleTail,
    startle: transitionStartle,
  };
  const movingFar = renderedTransitionPath(
    movingPose.artwork.far,
    movingPose,
    { ...movingOptions, part: "far" },
    frame.cat.transition,
    false,
  );
  const movingNear = renderedTransitionPath(
    movingPose.artwork.near,
    movingPose,
    { ...movingOptions, part: "near" },
    frame.cat.transition,
    false,
  );
  const idleFar = renderedTransitionPath(
    idlePose.artwork.far,
    idlePose,
    { ...idleOptions, part: "far" },
    frame.cat.transition,
    true,
  );
  const idleNear = renderedTransitionPath(
    idlePose.artwork.near,
    idlePose,
    { ...idleOptions, part: "near" },
    frame.cat.transition,
    true,
  );
  const movingCenter = transitionEndpointPoint(
    languageCenter(movingPose),
    movingPose,
    { ...movingOptions, part: "near" },
    frame.cat.transition,
    false,
  );
  const idleCenter = transitionEndpointPoint(
    languageCenter(idlePose),
    idlePose,
    { ...idleOptions, part: "near" },
    frame.cat.transition,
    true,
  );
  const idleWeight = clamp(
    frame.cat.transition.idleWeight,
    0,
    1,
  );
  const glyphCenter = {
    x: movingCenter.x + (idleCenter.x - movingCenter.x) * idleWeight,
    y: movingCenter.y + (idleCenter.y - movingCenter.y) * idleWeight,
  };
  const svgGlyphCenter = catPointToSvg(glyphCenter);
  const glyphScale =
    1 - 0.1 * Math.sin(Math.PI * idleWeight);
  const intermediate =
    idleWeight > 1e-9 && idleWeight < 1 - 1e-9;
  const bridgePath = intermediate
    ? roundedRectPath(
        svgGlyphCenter.x - 5.5,
        svgGlyphCenter.y - 5,
        11,
        10,
        3,
      )
    : "";
  const unionPath = [
    movingFar,
    movingNear,
    idleFar,
    idleNear,
    bridgePath,
  ].filter(Boolean).join(" ");
  return {
    movingFarPath: movingFar,
    movingNearPath: movingNear,
    idleFarPath: idleFar,
    idleNearPath: idleNear,
    movingOpacity: 1 - idleWeight,
    idleOpacity: idleWeight,
    bridgePath,
    transitionEdgePath: intermediate ? unionPath : "",
    haloPath: unionPath,
    glyphCenterX: svgGlyphCenter.x,
    glyphCenterY: svgGlyphCenter.y,
    glyphClipPath:
      idleWeight <= 1e-9
        ? movingNear
        : idleWeight >= 1 - 1e-9
          ? idleNear
          : bridgePath,
    ...glyphPlacement(svgGlyphCenter, glyphScale),
  };
}

function renderGlyphModel(
  frame: Extract<RenderFrame, { kind: "show" }>,
  geometry: Readonly<{
    glyphCenterX: number;
    glyphCenterY: number;
    glyphScale: number;
    glyphClipPath: string;
  }>,
): RenderViewModel["glyphs"] {
  const progress = frame.cat.reducedMotion
    ? 1
    : Math.min(
        1,
        Math.max(0, frame.cat.sourceTransitionProgress),
      );
  const current =
    frame.glyph === "hidden" ? "" : frame.glyph;
  const previous =
    current === "" ||
    frame.cat.previousGlyph === "hidden" ||
    frame.cat.previousGlyph === frame.glyph
      ? ""
      : frame.cat.previousGlyph;
  const previousPreference =
    previous === ""
      ? null
      : catTransitionLabelPreference(
          previous,
          frame.cat.transition,
        );
  const currentPreference =
    current === ""
      ? null
      : catTransitionLabelPreference(
          current,
          frame.cat.transition,
        );
  return {
    previous,
    current,
    previousOpacity: previous === "" ? 0 : 1 - progress,
    currentOpacity: current === "" ? 0 : progress,
    previousColor:
      previous === "" ? "#30425A" : catGlyphColor(previous),
    currentColor:
      current === "" ? "#884E62" : catGlyphColor(current),
    previousFontSize: previousPreference?.pointSize ?? 0,
    currentFontSize: currentPreference?.pointSize ?? 0,
    previousMinimumFontSize:
      previousPreference?.minimumPointSize ?? 0,
    currentMinimumFontSize:
      currentPreference?.minimumPointSize ?? 0,
    centerX: geometry.glyphCenterX,
    centerY: geometry.glyphCenterY,
    width: 8 * geometry.glyphScale,
    height: 7 * geometry.glyphScale,
    clipPath: geometry.glyphClipPath,
  };
}

function renderedPath(
  commands: readonly CatPathCommand[],
  pose: CatPose,
  options: CatRenderPointOptions,
): string {
  return catRenderedPathData(commands, (point) =>
    catPointToSvg(catRenderPoint(point, pose, options)),
  );
}

function renderedTransitionPath(
  commands: readonly CatPathCommand[],
  pose: CatPose,
  options: CatRenderPointOptions,
  frame: CatTransitionFrame,
  idleEndpoint: boolean,
): string {
  return catRenderedPathData(commands, (point) =>
    catPointToSvg(
      transitionEndpointPoint(
        point,
        pose,
        options,
        frame,
        idleEndpoint,
      ),
    ),
  );
}

function transitionEndpointPoint(
  sourcePoint: Point,
  pose: CatPose,
  options: CatRenderPointOptions,
  frame: CatTransitionFrame,
  idleEndpoint: boolean,
): Point {
  const endpoint = applyCatTransitionPoint(
    catRenderPoint(sourcePoint, pose, options),
    frame,
    idleEndpoint,
  );
  const micro = applyCatTransitionMicroOffset(
    sourcePoint,
    pose,
    frame.micro,
    idleEndpoint,
  );
  if (Math.abs(micro.x) <= 1e-9 && Math.abs(micro.y) <= 1e-9) {
    return endpoint;
  }
  const transformedSource = catBodyPoint(
    sourcePoint,
    options.facingRight,
    options.facingScaleX,
    options.headingRadians,
  );
  const transformedOffset = catBodyPoint(
    {
      x: sourcePoint.x + micro.x,
      y: sourcePoint.y + micro.y,
    },
    options.facingRight,
    options.facingScaleX,
    options.headingRadians,
  );
  return {
    x: endpoint.x + transformedOffset.x - transformedSource.x,
    y: endpoint.y + transformedOffset.y - transformedSource.y,
  };
}

function languageCenter(pose: CatPose): Point {
  return {
    x:
      pose.innerLanguageBounds.x +
      pose.innerLanguageBounds.width / 2,
    y:
      pose.innerLanguageBounds.y +
      pose.innerLanguageBounds.height / 2,
  };
}

function glyphPlacement(
  center: Point,
  glyphScale: number,
): Readonly<{
  glyphLeftPercent: number;
  glyphTopPercent: number;
  glyphScale: number;
}> {
  return {
    glyphLeftPercent: ((center.x + 4) / 38) * 100,
    glyphTopPercent: ((center.y + 1) / 24) * 100,
    glyphScale,
  };
}

function roundedRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const right = x + width;
  const bottom = y + height;
  return [
    `M ${formatNumber(x + radius)} ${formatNumber(y)}`,
    `H ${formatNumber(right - radius)}`,
    `Q ${formatNumber(right)} ${formatNumber(y)} ${formatNumber(right)} ${formatNumber(y + radius)}`,
    `V ${formatNumber(bottom - radius)}`,
    `Q ${formatNumber(right)} ${formatNumber(bottom)} ${formatNumber(right - radius)} ${formatNumber(bottom)}`,
    `H ${formatNumber(x + radius)}`,
    `Q ${formatNumber(x)} ${formatNumber(bottom)} ${formatNumber(x)} ${formatNumber(bottom - radius)}`,
    `V ${formatNumber(y + radius)}`,
    `Q ${formatNumber(x)} ${formatNumber(y)} ${formatNumber(x + radius)} ${formatNumber(y)}`,
    "Z",
  ].join(" ");
}

function formatNumber(value: number): string {
  return Number(value.toFixed(5)).toString();
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
