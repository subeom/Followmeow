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
  EMPTY_CAT_PROPS_MODEL,
  applyClipboardLoadPoint,
  buildClipboardPropsModel,
  sourcePropAnchorsForPose,
  type CatPropAnchors,
  type CatPropsRenderModel,
} from "../domain/cat-props";
import type { ClipboardComedyFrame } from "../domain/clipboard-comedy";
import { buildCopilotGeometryFrame } from "../domain/copilot-motion";
import type {
  ArtStyle,
  RigSpecies,
} from "../domain/companion-art";
import {
  catBodyPoint,
  catEdgeColorForBody,
  catGlyphInkMetrics,
  catGlyphColorForBody,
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
  type CatTransitionFrame,
} from "../domain/cat-transition";
import type {
  CompanionStyle,
  MotionState,
  Point,
  RenderFrame,
} from "../domain/types";

const CAT_SVG_VERTICAL_OFFSET = 28;
const CAT_PIVOT = Object.freeze({ x: 15, y: 14 });
const CAT_SVG_PIVOT = catPointToSvg(CAT_PIVOT);
// Middle of the ground the paws stand on, in artwork coordinates.
const CAT_GROUND = Object.freeze({ x: 15, y: 4.3 });

export type CopilotRenderModel = Readonly<{
  active: boolean;
  formAPath: string;
  formBPath: string;
  auraAlpha: number;
  auraScale: number;
}>;

export type AlternateCompanionRenderModel = Readonly<{
  active: boolean;
  species: RigSpecies | null;
  artStyle: ArtStyle;
  motion: MotionState;
  facesRight: boolean;
  // A chosen coat colour; null keeps the species' own colours.
  coat: string | null;
  // Clipboard comedy props, for the Cat.
  clipboard: ClipboardComedyFrame | null;
  startled: boolean;
  reducedMotion: boolean;
}>;

export const EMPTY_COPILOT_RENDER_MODEL: CopilotRenderModel = Object.freeze({
  active: false,
  formAPath: "",
  formBPath: "",
  auraAlpha: 0,
  auraScale: 1,
});

const EMPTY_ALTERNATE_COMPANION: AlternateCompanionRenderModel =
  Object.freeze({
    active: false,
    species: null,
    artStyle: "anime",
    motion: "idle",
    facesRight: true,
    coat: null,
    clipboard: null,
    startled: false,
    reducedMotion: false,
  });

export type RenderViewModel = Readonly<{
  visible: boolean;
  companionStyle: CompanionStyle;
  movingFarPath: string;
  movingNearPath: string;
  // The classic Cat's muscle lines, drawn over its fill.
  movingDetailPath: string;
  idleFarPath: string;
  idleNearPath: string;
  movingOpacity: number;
  idleOpacity: number;
  edgeColor: string;
  haloPath: string;
  bodyColor: string;
  farBodyColor: string;
  haloColor: string;
  haloTransform: string;
  haloAlpha: number;
  copilot: CopilotRenderModel;
  alternate: AlternateCompanionRenderModel;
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
    previousBaselineY: number;
    currentBaselineY: number;
    centerX: number;
    centerY: number;
    width: number;
    height: number;
    clipPath: string;
  }>;
  props: CatPropsRenderModel;
  width: number;
  height: number;
  opacity: number;
}>;

const HIDDEN_MODEL: RenderViewModel = {
  visible: false,
  companionStyle: "cat",
  movingFarPath: "",
  movingNearPath: "",
  movingDetailPath: "",
  idleFarPath: "",
  idleNearPath: "",
  movingOpacity: 0,
  idleOpacity: 0,
  edgeColor: "#44505f",
  haloPath: "",
  bodyColor: CAT_BODY_COLORS.korean,
  farBodyColor: "#D3D6DA",
  haloColor: "#884E62",
  haloTransform:
    `translate(${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y}) scale(1) ` +
    `translate(${-CAT_SVG_PIVOT.x} ${-CAT_SVG_PIVOT.y})`,
  haloAlpha: 0,
  copilot: EMPTY_COPILOT_RENDER_MODEL,
  alternate: EMPTY_ALTERNATE_COMPANION,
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
    previousBaselineY: 14,
    currentBaselineY: 14,
    centerX: 15,
    centerY: 14,
    width: 8,
    height: 7,
    clipPath: "",
  },
  props: EMPTY_CAT_PROPS_MODEL,
  width: 66,
  height: 62,
  opacity: 1,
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

  const companionStyle: CompanionStyle = frame.companionStyle ?? "cat";
  if (companionStyle === "copilot") {
    return toCopilotViewModel(frame);
  }
  // The Cat uses its classic art unless a rig style is sent with it.
  if (companionStyle !== "cat" || frame.artStyle !== undefined) {
    return toRiggedViewModel(frame, companionStyle);
  }

  const edgeColor = catEdgeColorForBody(frame.cat.bodyColor);
  const geometry = renderCatGeometry(frame);
  const haloTransform =
    `translate(${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y}) ` +
    `scale(${formatNumber(frame.cat.startle.haloScale)}) ` +
    `translate(${-CAT_SVG_PIVOT.x} ${-CAT_SVG_PIVOT.y})`;
  return {
    visible: true,
    companionStyle: "cat",
    movingFarPath: geometry.movingFarPath,
    movingNearPath: geometry.movingNearPath,
    movingDetailPath: geometry.movingDetailPath,
    idleFarPath: geometry.idleFarPath,
    idleNearPath: geometry.idleNearPath,
    movingOpacity: geometry.movingOpacity,
    idleOpacity: geometry.idleOpacity,
    edgeColor,
    haloPath: geometry.haloPath,
    bodyColor: frame.cat.bodyColor,
    farBodyColor: frame.cat.farBodyColor,
    haloColor: frame.cat.haloColor,
    haloTransform,
    haloAlpha: frame.cat.startle.active
      ? frame.cat.startle.haloAlpha
      : 0,
    copilot: EMPTY_COPILOT_RENDER_MODEL,
    alternate: EMPTY_ALTERNATE_COMPANION,
    glyphs: renderGlyphModel(frame, geometry),
    props: buildClipboardPropsModel(
      frame.cat.clipboard,
      geometry.propAnchors,
    ),
    width: frame.bounds.width,
    height: frame.bounds.height,
    opacity: frame.opacityPercent / 100,
  };
}

// The rigged companions are drawn on their own canvas, including the 한/A
// label, so this only carries what the performance needs.
function toRiggedViewModel(
  frame: Extract<RenderFrame, { kind: "show" }>,
  species: RigSpecies,
): RenderViewModel {
  const current: "" | "A" | "한" =
    frame.glyph === "hidden" ? "" : frame.glyph;
  const previous: "" | "A" | "한" =
    frame.cat.previousGlyph === "hidden" ? "" : frame.cat.previousGlyph;
  const progress = clamp(frame.cat.sourceTransitionProgress, 0, 1);
  const same = previous === current;
  // The Cat's coat follows the input language; others keep their own colours
  // unless one was chosen.
  const isCat = species === "cat";

  return {
    ...HIDDEN_MODEL,
    visible: true,
    companionStyle: species,
    alternate: {
      active: true,
      species,
      artStyle: frame.artStyle ?? "anime",
      motion: frame.motion,
      facesRight: frame.facesRight,
      coat:
        !isCat && (frame.catColor === undefined || frame.catColor === "auto")
          ? null
          : frame.cat.bodyColor,
      clipboard: isCat ? frame.cat.clipboard : null,
      startled: frame.cat.startle.active,
      reducedMotion: frame.cat.reducedMotion,
    },
    glyphs: {
      ...HIDDEN_MODEL.glyphs,
      previous,
      current,
      previousOpacity: previous === "" || same ? 0 : 1 - progress,
      currentOpacity: current === "" ? 0 : same ? 1 : progress,
    },
    width: frame.bounds.width,
    height: frame.bounds.height,
    opacity: frame.opacityPercent / 100,
  };
}

function copilotGlyphColor(glyph: "" | "A" | "한"): string {
  return glyph === "한" ? "#8A2454" : "#1A365D";
}

function toCopilotViewModel(
  frame: Extract<RenderFrame, { kind: "show" }>,
): RenderViewModel {
  const idleWeight = frame.cat.transition.active
    ? frame.cat.transition.idleWeight
    : frame.motion === "idle"
      ? 1
      : 0;
  const geom = buildCopilotGeometryFrame({
    motion: frame.motion,
    phaseMs: frame.phaseMs,
    observedAtMs: frame.observedAtMs,
    facesRight: frame.facesRight,
    facingScaleX: frame.cat.facingScaleX,
    bodyHeadingRadians: frame.cat.bodyHeadingRadians,
    idleWeight,
    startleProgress: frame.cat.startle.progress,
    startleActive: frame.cat.startle.active,
    reducedMotion: frame.cat.reducedMotion,
    clipboard: frame.cat.clipboard,
  });

  const current: "" | "A" | "한" = frame.glyph === "hidden" ? "" : frame.glyph;
  const previous: "" | "A" | "한" =
    frame.cat.previousGlyph === "hidden" ? "" : frame.cat.previousGlyph;
  const progress = Math.min(1, Math.max(0, frame.cat.sourceTransitionProgress));
  const same = previous === current;
  const currentOpacity = current === "" ? 0 : same ? 1 : progress;
  const previousOpacity =
    previous === "" || same || progress >= 1 ? 0 : 1 - progress;
  const fontFor = (g: "" | "A" | "한"): number =>
    g === "" ? 0 : (g === "한" ? 6.3 : 6.9) * geom.glyphScale;
  const baselineOffset = (g: "" | "A" | "한"): number =>
    g === "한" ? 0.2 : 0.35;

  return {
    visible: true,
    companionStyle: "copilot",
    movingFarPath: "",
    movingNearPath: "",
    movingDetailPath: "",
    idleFarPath: "",
    idleNearPath: "",
    movingOpacity: 0,
    idleOpacity: 0,
    edgeColor: "#44505f",
    haloPath: "",
    bodyColor: frame.cat.bodyColor,
    farBodyColor: frame.cat.farBodyColor,
    haloColor: frame.cat.haloColor,
    haloTransform:
      `translate(${CAT_SVG_PIVOT.x} ${CAT_SVG_PIVOT.y}) ` +
      `scale(${formatNumber(geom.auraScale)}) ` +
      `translate(${-CAT_SVG_PIVOT.x} ${-CAT_SVG_PIVOT.y})`,
    haloAlpha: 0,
    copilot: {
      active: true,
      formAPath: geom.formAPath,
      formBPath: geom.formBPath,
      auraAlpha: geom.auraAlpha,
      auraScale: geom.auraScale,
    },
    alternate: EMPTY_ALTERNATE_COMPANION,
    glyphs: {
      previous,
      current,
      previousOpacity,
      currentOpacity,
      previousColor: copilotGlyphColor(previous),
      currentColor: copilotGlyphColor(current),
      previousFontSize: fontFor(previous),
      currentFontSize: fontFor(current),
      previousMinimumFontSize: 4,
      currentMinimumFontSize: 4,
      previousBaselineY: geom.glyphCenterY + baselineOffset(previous),
      currentBaselineY: geom.glyphCenterY + baselineOffset(current),
      centerX: geom.glyphCenterX,
      centerY: geom.glyphCenterY,
      width: 18,
      height: 18,
      clipPath: "M -4 -4 L 34 -4 L 34 32 L -4 32 Z",
    },
    props: buildClipboardPropsModel(frame.cat.clipboard, {
      mouth: geom.anchors.mouth,
      faceBridge: geom.anchors.faceBridge,
      saddle: geom.anchors.saddle,
      facesRight: frame.facesRight,
      isIdle: frame.motion === "idle",
    }),
    width: frame.bounds.width,
    height: frame.bounds.height,
    opacity: frame.opacityPercent / 100,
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

type CatGeometry = Readonly<{
  movingFarPath: string;
  movingNearPath: string;
  movingDetailPath: string;
  idleFarPath: string;
  idleNearPath: string;
  movingOpacity: number;
  idleOpacity: number;
  haloPath: string;
  glyphCenterX: number;
  glyphCenterY: number;
  glyphMargin: number;
  glyphClipPath: string;
  opaqueNearPaths: readonly string[];
  propAnchors: CatPropAnchors;
}>;

// The drawn side view sits down up to this idle weight, then the seated rear
// view takes over.
const SEATED_SWAP = 0.55;

// One drawing is visible at a time: the walking or sitting side view, or the
// rear idle art. A slight narrowing around the handover reads as a turn.
function renderCatGeometry(
  frame: Extract<RenderFrame, { kind: "show" }>,
): CatGeometry {
  const { transition, clipboard } = frame.cat;
  const idleWeight = transition.active
    ? clamp(transition.idleWeight, 0, 1)
    : frame.motion === "idle"
      ? 1
      : 0;
  const side = idleWeight < SEATED_SWAP;
  const movingMotion = transition.active
    ? transition.movingState
    : frame.motion;
  const pose = side
    ? catPose(
        movingMotion,
        transition.movingPhase * 750,
        false,
        smoothstep(idleWeight / SEATED_SWAP),
      )
    : catPose("idle", 0, false);
  const settle = !transition.active
    ? { x: 1, y: 1 }
    : side
      ? {
          x: 1 - 0.08 * smoothstep((idleWeight - 0.35) / (SEATED_SWAP - 0.35)),
          y: 1,
        }
      : {
          x: 0.9 + 0.1 * smoothstep((idleWeight - SEATED_SWAP) / 0.25),
          y:
            1.08 -
            0.08 * smoothstep((idleWeight - SEATED_SWAP) / (1 - SEATED_SWAP)),
        };
  const options: Omit<CatRenderPointOptions, "part"> = {
    facingRight: frame.facesRight,
    facingScaleX: frame.cat.facingScaleX,
    headingRadians: frame.cat.bodyHeadingRadians,
    lookBack: !transition.active
      ? frame.cat.lookBack
      : side
        ? REST_LOOK_BACK
        : transition.idleLookBack,
    tail: !transition.active
      ? frame.cat.tail
      : side
        ? null
        : transition.idleTail,
    startle: frame.cat.startle,
  };
  const near = { ...options, part: "near" } as const;
  const place = (source: Point, pointOptions: CatRenderPointOptions): Point => {
    let point = catRenderPoint(source, pose, pointOptions);
    if (transition.active) {
      point = addMicroOffset(point, source, pose, pointOptions, transition, !side);
      // Written so that a settle of 1 leaves the point exactly where it was.
      point = {
        x: point.x + (point.x - CAT_GROUND.x) * (settle.x - 1),
        y: point.y + (point.y - CAT_GROUND.y) * (settle.y - 1),
      };
    }
    return applyClipboardLoadPoint(point, clipboard);
  };
  const pathFor = (
    commands: readonly CatPathCommand[],
    pointOptions: CatRenderPointOptions,
  ): string =>
    catRenderedPathData(commands, (point) =>
      catPointToSvg(place(point, pointOptions)),
    );

  const farPath = pathFor(pose.artwork.far, { ...options, part: "far" });
  const nearPath = pathFor(pose.artwork.near, near);
  const detailPath =
    pose.artwork.drawn === undefined
      ? ""
      : pathFor(pose.artwork.drawn.detail, near);
  const glyphCenter = catPointToSvg(place(languageCenter(pose), near));
  const anchors = sourcePropAnchorsForPose(pose);
  const mapAnchor = (point: Point): Point => catPointToSvg(place(point, near));
  return {
    movingFarPath: side ? farPath : "",
    movingNearPath: side ? nearPath : "",
    movingDetailPath: detailPath,
    idleFarPath: side ? "" : farPath,
    idleNearPath: side ? "" : nearPath,
    movingOpacity: side ? 1 : 0,
    idleOpacity: side ? 0 : 1,
    haloPath: `${farPath} ${nearPath}`.trim(),
    glyphCenterX: glyphCenter.x,
    glyphCenterY: glyphCenter.y,
    glyphMargin:
      pose.artwork.drawn === undefined
        ? TORSO_GLYPH_INNER_MARGIN
        : DRAWN_GLYPH_INNER_MARGIN,
    glyphClipPath: nearPath,
    opaqueNearPaths: [nearPath],
    propAnchors: {
      mouth: mapAnchor(anchors.mouth),
      faceBridge: mapAnchor(anchors.faceBridge),
      saddle: mapAnchor(anchors.saddle),
      facesRight: frame.facesRight,
      isIdle: !side,
    },
  };
}

function renderGlyphModel(
  frame: Extract<RenderFrame, { kind: "show" }>,
  geometry: Readonly<{
    glyphCenterX: number;
    glyphCenterY: number;
    glyphMargin: number;
    glyphClipPath: string;
    opaqueNearPaths: readonly string[];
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
      : frame.cat.transition.active
        ? catTransitionLabelPreference(
            previous,
            frame.cat.transition,
          )
        : catLabelPreference(previous, frame.motion);
  const currentPreference =
    current === ""
      ? null
      : frame.cat.transition.active
        ? catTransitionLabelPreference(
            current,
            frame.cat.transition,
          )
        : catLabelPreference(current, frame.motion);
  const boxWidth = 8;
  const boxHeight = 7;
  const fitted = fitGlyphsInsideTorso({
    centerX: geometry.glyphCenterX,
    centerY: geometry.glyphCenterY,
    margin: geometry.glyphMargin,
    boxWidth,
    boxHeight,
    opaqueNearPaths: geometry.opaqueNearPaths,
    clipPath: geometry.glyphClipPath,
    previous,
    previousPointSize: previousPreference?.pointSize ?? 0,
    current,
    currentPointSize: currentPreference?.pointSize ?? 0,
  });
  const previousBaselineY =
    previous === ""
      ? fitted.centerY
      : fitted.centerY +
        catGlyphInkMetrics(previous).centralBaselineOffsetPerEm *
          fitted.previousFontSize;
  const currentBaselineY =
    current === ""
      ? fitted.centerY
      : fitted.centerY +
        catGlyphInkMetrics(current).centralBaselineOffsetPerEm *
          fitted.currentFontSize;
  return {
    previous,
    current,
    previousOpacity: previous === "" ? 0 : 1 - progress,
    currentOpacity: current === "" ? 0 : progress,
    previousColor:
      previous === ""
        ? catGlyphColorForBody("A", frame.cat.bodyColor)
        : catGlyphColorForBody(previous, frame.cat.bodyColor),
    currentColor:
      current === ""
        ? catGlyphColorForBody("한", frame.cat.bodyColor)
        : catGlyphColorForBody(current, frame.cat.bodyColor),
    previousFontSize: fitted.previousFontSize,
    currentFontSize: fitted.currentFontSize,
    previousMinimumFontSize:
      previousPreference?.minimumPointSize ?? 0,
    currentMinimumFontSize:
      currentPreference?.minimumPointSize ?? 0,
    previousBaselineY,
    currentBaselineY,
    centerX: fitted.centerX,
    centerY: fitted.centerY,
    width: boxWidth,
    height: boxHeight,
    clipPath: geometry.glyphClipPath,
  };
}

// Small shifts of paws, torso and head that keep a transition from gliding.
function addMicroOffset(
  point: Point,
  sourcePoint: Point,
  pose: CatPose,
  options: CatRenderPointOptions,
  frame: CatTransitionFrame,
  idleEndpoint: boolean,
): Point {
  const micro = applyCatTransitionMicroOffset(
    sourcePoint,
    pose,
    frame.micro,
    idleEndpoint,
  );
  if (Math.abs(micro.x) <= 1e-9 && Math.abs(micro.y) <= 1e-9) {
    return point;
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
    x: point.x + transformedOffset.x - transformedSource.x,
    y: point.y + transformedOffset.y - transformedSource.y,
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

function formatNumber(value: number): string {
  return Number(value.toFixed(5)).toString();
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function smoothstep(value: number): number {
  const clamped = clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

type BoundedPoly = Readonly<{
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  coords: Float64Array;
}>;
type PolygonList = readonly BoundedPoly[];

const TORSO_GLYPH_INNER_MARGIN = 0.54;
// The drawn Cat has a round core under its label, so a tighter fit holds at
// any lean without resizing the label.
const DRAWN_GLYPH_INNER_MARGIN = 0.33;
const CLIP_GLYPH_INNER_MARGIN = 0.24;

function fitGlyphsInsideTorso(input: Readonly<{
  centerX: number;
  centerY: number;
  margin: number;
  boxWidth: number;
  boxHeight: number;
  opaqueNearPaths: readonly string[];
  clipPath: string;
  previous: "" | "A" | "한";
  previousPointSize: number;
  current: "" | "A" | "한";
  currentPointSize: number;
}>): Readonly<{
  centerX: number;
  centerY: number;
  previousFontSize: number;
  currentFontSize: number;
}> {
  if (
    (input.previous === "" && input.current === "") ||
    input.opaqueNearPaths.length === 0 ||
    input.clipPath === ""
  ) {
    return {
      centerX: input.centerX,
      centerY: input.centerY,
      previousFontSize: input.previousPointSize,
      currentFontSize: input.currentPointSize,
    };
  }

  const opaquePolys = input.opaqueNearPaths.map(flattenSvgPath);
  const clipPolys = flattenSvgPath(input.clipPath);
  const boxFit = (
    glyph: "" | "A" | "한",
    pointSize: number,
  ): number => {
    if (glyph === "" || pointSize <= 0) {
      return 0;
    }
    const metrics = catGlyphInkMetrics(glyph);
    const scale = Math.min(
      1,
      input.boxWidth / (pointSize * metrics.inkWidthPerEm),
      input.boxHeight / (pointSize * metrics.inkHeightPerEm),
    );
    return pointSize * scale;
  };

  const basePrevious = boxFit(input.previous, input.previousPointSize);
  const baseCurrent = boxFit(input.current, input.currentPointSize);

  const fitsAt = (
    cx: number,
    cy: number,
    glyph: "" | "A" | "한",
    fontSize: number,
  ): boolean => {
    if (glyph === "" || fontSize <= 0) {
      return true;
    }
    const metrics = catGlyphInkMetrics(glyph);
    const halfWidth = (fontSize * metrics.inkWidthPerEm) / 2;
    const halfHeight = (fontSize * metrics.inkHeightPerEm) / 2;
    for (const ox of [
      -halfWidth - input.margin,
      0,
      halfWidth + input.margin,
    ]) {
      for (const oy of [
        -halfHeight - input.margin,
        0,
        halfHeight + input.margin,
      ]) {
        if (!pointInPolygonUnion(cx + ox, cy + oy, opaquePolys)) {
          return false;
        }
      }
    }
    // The ink's own corners are checked too: a notch between belly and leg can
    // hide between them and the outer margin.
    for (const ox of [
      -halfWidth - CLIP_GLYPH_INNER_MARGIN,
      -halfWidth,
      0,
      halfWidth,
      halfWidth + CLIP_GLYPH_INNER_MARGIN,
    ]) {
      for (const oy of [
        -halfHeight - CLIP_GLYPH_INNER_MARGIN,
        -halfHeight,
        0,
        halfHeight,
        halfHeight + CLIP_GLYPH_INNER_MARGIN,
      ]) {
        if (!pointInSinglePolygonList(cx + ox, cy + oy, clipPolys)) {
          return false;
        }
      }
    }
    return true;
  };

  if (
    fitsAt(input.centerX, input.centerY, input.previous, basePrevious) &&
    fitsAt(input.centerX, input.centerY, input.current, baseCurrent)
  ) {
    return {
      centerX: input.centerX,
      centerY: input.centerY,
      previousFontSize: basePrevious,
      currentFontSize: baseCurrent,
    };
  }

  const centered = recenterInsidePolygonList(
    input.centerX,
    input.centerY,
    clipPolys,
    opaquePolys,
  );
  const maxScaleAt = (
    cx: number,
    cy: number,
    glyph: "" | "A" | "한",
    maxFontSize: number,
  ): number => {
    if (glyph === "" || maxFontSize <= 0) {
      return 1;
    }
    if (fitsAt(cx, cy, glyph, maxFontSize)) {
      return 1;
    }
    let low = 0.25;
    let high = 1;
    for (let iteration = 0; iteration < 8; iteration += 1) {
      const mid = (low + high) / 2;
      if (fitsAt(cx, cy, glyph, maxFontSize * mid)) {
        low = mid;
      } else {
        high = mid;
      }
    }
    return low;
  };

  let bestX = centered.x;
  let bestY = centered.y;
  let bestCombinedScale = Math.min(
    maxScaleAt(bestX, bestY, input.previous, basePrevious),
    maxScaleAt(bestX, bestY, input.current, baseCurrent),
  );
  if (bestCombinedScale < 0.92) {
    for (const [dx, dy] of [
      [-0.4, 0],
      [0.4, 0],
      [0, -0.35],
      [0, 0.35],
    ] as const) {
      const cx = centered.x + dx;
      const cy = centered.y + dy;
      if (
        !pointInPolygonUnion(cx, cy, opaquePolys) ||
        !pointInSinglePolygonList(cx, cy, clipPolys)
      ) {
        continue;
      }
      const scale = Math.min(
        maxScaleAt(cx, cy, input.previous, basePrevious),
        maxScaleAt(cx, cy, input.current, baseCurrent),
      );
      if (scale > bestCombinedScale + 1e-4) {
        bestCombinedScale = scale;
        bestX = cx;
        bestY = cy;
      }
    }
  }

  const prevScale = maxScaleAt(bestX, bestY, input.previous, basePrevious);
  const currScale = maxScaleAt(bestX, bestY, input.current, baseCurrent);
  return {
    centerX: bestX,
    centerY: bestY,
    previousFontSize: basePrevious * prevScale,
    currentFontSize: baseCurrent * currScale,
  };
}

function recenterInsidePolygonList(
  x0: number,
  y0: number,
  clipPolys: PolygonList,
  opaquePolys: readonly PolygonList[],
): Point {
  const inside = (x: number, y: number): boolean =>
    pointInSinglePolygonList(x, y, clipPolys) &&
    pointInPolygonUnion(x, y, opaquePolys);
  let minX = x0;
  let maxX = x0;
  for (let step = 0.25; step <= 6; step += 0.25) {
    if (inside(x0 - step, y0)) {
      minX = x0 - step;
    } else {
      break;
    }
  }
  for (let step = 0.25; step <= 6; step += 0.25) {
    if (inside(x0 + step, y0)) {
      maxX = x0 + step;
    } else {
      break;
    }
  }
  const midX = clamp((minX + maxX) / 2, x0 - 1, x0 + 1);

  let minY = y0;
  let maxY = y0;
  for (let step = 0.25; step <= 6; step += 0.25) {
    if (inside(midX, y0 - step)) {
      minY = y0 - step;
    } else {
      break;
    }
  }
  for (let step = 0.25; step <= 6; step += 0.25) {
    if (inside(midX, y0 + step)) {
      maxY = y0 + step;
    } else {
      break;
    }
  }
  const midY = clamp((minY + maxY) / 2, y0 - 1, y0 + 1);
  return inside(midX, midY) ? { x: midX, y: midY } : { x: x0, y: y0 };
}

function flattenSvgPath(d: string): PolygonList {
  const length = d.length;
  let cursor = 0;
  const skipSpaces = () => {
    while (cursor < length) {
      const code = d.charCodeAt(cursor);
      if (code === 32 || code === 44 || code === 10 || code === 13 || code === 9) {
        cursor += 1;
      } else {
        break;
      }
    }
  };
  const readNumber = (): number => {
    skipSpaces();
    const start = cursor;
    if (cursor < length && (d.charCodeAt(cursor) === 45 || d.charCodeAt(cursor) === 43)) {
      cursor += 1;
    }
    while (cursor < length) {
      const code = d.charCodeAt(cursor);
      if ((code >= 48 && code <= 57) || code === 46) {
        cursor += 1;
      } else {
        break;
      }
    }
    return Number(d.slice(start, cursor));
  };

  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  const polys: BoundedPoly[] = [];
  let points: number[] = [];

  const flushPoly = () => {
    if (points.length < 6) {
      points = [];
      return;
    }
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < points.length; i += 2) {
      const px = points[i]!;
      const py = points[i + 1]!;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    polys.push({
      minX,
      maxX,
      minY,
      maxY,
      coords: Float64Array.from(points),
    });
    points = [];
  };

  while (true) {
    skipSpaces();
    if (cursor >= length) {
      break;
    }
    const command = d[cursor]!;
    cursor += 1;
    if (command === "M") {
      flushPoly();
      cx = sx = readNumber();
      cy = sy = readNumber();
      points.push(cx, cy);
    } else if (command === "L") {
      cx = readNumber();
      cy = readNumber();
      points.push(cx, cy);
    } else if (command === "H") {
      cx = readNumber();
      points.push(cx, cy);
    } else if (command === "V") {
      cy = readNumber();
      points.push(cx, cy);
    } else if (command === "Q") {
      const x1 = readNumber();
      const y1 = readNumber();
      const x = readNumber();
      const y = readNumber();
      for (let step = 1; step <= 6; step += 1) {
        const t = step / 6;
        const mt = 1 - t;
        points.push(
          mt * mt * cx + 2 * mt * t * x1 + t * t * x,
          mt * mt * cy + 2 * mt * t * y1 + t * t * y,
        );
      }
      cx = x;
      cy = y;
    } else if (command === "C") {
      const x1 = readNumber();
      const y1 = readNumber();
      const x2 = readNumber();
      const y2 = readNumber();
      const x = readNumber();
      const y = readNumber();
      for (let step = 1; step <= 6; step += 1) {
        const t = step / 6;
        const mt = 1 - t;
        points.push(
          mt * mt * mt * cx +
            3 * mt * mt * t * x1 +
            3 * mt * t * t * x2 +
            t * t * t * x,
          mt * mt * mt * cy +
            3 * mt * mt * t * y1 +
            3 * mt * t * t * y2 +
            t * t * t * y,
        );
      }
      cx = x;
      cy = y;
    } else if (command === "Z" || command === "z") {
      points.push(sx, sy);
      flushPoly();
    }
  }
  flushPoly();
  return polys;
}

// Nonzero winding, like the SVG fill: overlapping subpaths stay opaque.
function pointInSinglePolygonList(
  px: number,
  py: number,
  polys: PolygonList,
): boolean {
  let winding = 0;
  for (let p = 0; p < polys.length; p += 1) {
    const poly = polys[p]!;
    if (
      px < poly.minX ||
      px > poly.maxX ||
      py < poly.minY ||
      py > poly.maxY
    ) {
      continue;
    }
    const coords = poly.coords;
    const count = coords.length;
    for (let i = 0, j = count - 2; i < count; j = i, i += 2) {
      const xi = coords[i]!;
      const yi = coords[i + 1]!;
      const xj = coords[j]!;
      const yj = coords[j + 1]!;
      if (
        yi > py !== yj > py &&
        px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi
      ) {
        winding += yi > yj ? 1 : -1;
      }
    }
  }
  return winding !== 0;
}

function pointInPolygonUnion(
  px: number,
  py: number,
  groups: readonly PolygonList[],
): boolean {
  for (const group of groups) {
    if (pointInSinglePolygonList(px, py, group)) {
      return true;
    }
  }
  return false;
}
