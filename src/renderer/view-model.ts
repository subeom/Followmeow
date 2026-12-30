// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  CAT_BODY_COLORS,
  type CatPathCommand,
} from "../domain/cat-artwork";
import { catGaitTail, type CatTailPose } from "../domain/cat-gait";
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
import {
  catStyleCoat,
  isLanguageCoat,
  type ArtStyle,
  type RigSpecies,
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
import {
  blockEdge,
  blockShape,
  fillCells,
  fitLabel,
  pathPolygons,
  type LabelCells,
  type LabelRegion,
} from "../domain/label-fit";
import { headingPitch, pitchTransform, transformPoint } from "../domain/pitch";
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
  // The long-haired Cat's coat shows the language as a solid natural colour.
  solidCoat: boolean;
  // Clipboard comedy props, for the Cat.
  clipboard: ClipboardComedyFrame | null;
  startled: boolean;
  reducedMotion: boolean;
  // Tip toward travel, nose-up positive.
  pitch: number;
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
    solidCoat: false,
    clipboard: null,
    startled: false,
    reducedMotion: false,
    pitch: 0,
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

// tail: the live lag and sway of the classic Cat's tail, when it is animated.
export function toViewModel(frame: RenderFrame, tail?: CatTailPose): RenderViewModel {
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
  const geometry = renderCatGeometry(frame, tail);
  const props = buildClipboardPropsModel(
    frame.cat.clipboard,
    geometry.propAnchors,
  );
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
    glyphs: renderGlyphModel(frame, geometry, props),
    props,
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
          : isCat
            ? catStyleCoat(frame.artStyle ?? "anime", frame.catColor, frame.cat.bodyColor)
            : frame.cat.bodyColor,
      solidCoat: isCat && isLanguageCoat(frame.artStyle ?? "anime", frame.catColor),
      clipboard: isCat ? frame.cat.clipboard : null,
      startled: frame.cat.startle.active,
      reducedMotion: frame.cat.reducedMotion,
      pitch: headingPitch(frame.cat.bodyHeadingRadians),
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

// The heavy Copilot lettering's ink per em, width and height.
const COPILOT_INK = { 한: [0.828, 0.87], A: [0.62, 0.686] } as const;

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
  const props = buildClipboardPropsModel(frame.cat.clipboard, {
    mouth: geom.anchors.mouth,
    faceBridge: geom.anchors.faceBridge,
    saddle: geom.anchors.saddle,
    facesRight: frame.facesRight,
    isIdle: frame.motion === "idle",
  });
  // Both letters with their white outline (0.18 em in the stylesheet) fit
  // together, so a switch never resizes them.
  const letters = (["한", "A"] as const).map((glyph) => {
    const size = fontFor(glyph);
    const ink = catGlyphInkMetrics(glyph);
    const [width, height] = COPILOT_INK[glyph];
    const centre = baselineOffset(glyph) - ink.centralBaselineOffsetPerEm * size;
    return {
      halfW: size * (width / 2 + 0.09),
      top: centre - size * (height / 2 + 0.09),
      bottom: centre + size * (height / 2 + 0.09),
    };
  });
  const top = Math.min(...letters.map((letter) => letter.top));
  const bottom = Math.max(...letters.map((letter) => letter.bottom));
  const label =
    current === "" && previous === ""
      ? { x: geom.glyphCenterX, y: geom.glyphCenterY, scale: 1, clip: "" }
      : fitLabel(
          copilotRegion(geom.formAPath, geom.formBPath, props),
          { x: geom.glyphCenterX, y: geom.glyphCenterY },
          {
            halfW: Math.max(...letters.map((letter) => letter.halfW)),
            halfH: (bottom - top) / 2,
            dx: 0,
            dy: (top + bottom) / 2,
          },
        );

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
      previousFontSize: fontFor(previous) * label.scale,
      currentFontSize: fontFor(current) * label.scale,
      previousMinimumFontSize: 4,
      currentMinimumFontSize: 4,
      previousBaselineY: label.y + baselineOffset(previous) * label.scale,
      currentBaselineY: label.y + baselineOffset(current) * label.scale,
      centerX: label.x,
      centerY: label.y,
      width: 18,
      height: 18,
      clipPath: label.clip,
    },
    props,
    width: frame.bounds.width,
    height: frame.bounds.height,
    opacity: frame.opacityPercent / 100,
  };
}

// Copilot's two forms are its body, the see-through window between them
// included.
function copilotRegion(formA: string, formB: string, props: CatPropsRenderModel): LabelRegion {
  return (cells) => {
    for (const shape of [...pathPolygons(formA), ...pathPolygons(formB)]) fillCells(cells, shape, 0);
    blockProps(cells, props);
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
  torsoPath: string;
  coverPath: string;
  propAnchors: CatPropAnchors;
}>;

// The drawn side view sits down up to this idle weight, then the seated rear
// view takes over.
const SEATED_SWAP = 0.55;

// The classic Cat's trunk on screen, for a frame, and what is drawn over it.
export function catTorsoPath(frame: Extract<RenderFrame, { kind: "show" }>): string {
  return renderCatGeometry(frame).torsoPath;
}

export function catCoverPath(frame: Extract<RenderFrame, { kind: "show" }>): string {
  return renderCatGeometry(frame).coverPath;
}

// One drawing is visible at a time: the walking or sitting side view, or the
// rear idle art. A slight narrowing around the handover reads as a turn.
function renderCatGeometry(
  frame: Extract<RenderFrame, { kind: "show" }>,
  tail?: CatTailPose,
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
  // The drawing is level; the whole of it, label spot and prop anchors
  // included, then tips toward travel.
  const options: Omit<CatRenderPointOptions, "part"> = {
    facingRight: frame.facesRight,
    facingScaleX: frame.cat.facingScaleX,
    headingRadians: frame.facesRight ? 0 : Math.PI,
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
  const tip = pitchTransform(
    "classic",
    "cat",
    headingPitch(frame.cat.bodyHeadingRadians),
    frame.facesRight ? 1 : -1,
  );
  const toSvg = (point: Point): Point => transformPoint(tip, catPointToSvg(point));
  const pathFor = (
    commands: readonly CatPathCommand[],
    pointOptions: CatRenderPointOptions,
  ): string =>
    catRenderedPathData(commands, (point) =>
      toSvg(place(point, pointOptions)),
    );

  const farPath = pathFor(pose.artwork.far, { ...options, part: "far" });
  const drawn = pose.artwork.drawn;
  const nearCommands =
    tail !== undefined && drawn !== undefined && (movingMotion === "walk" || movingMotion === "run")
      ? [
          ...catGaitTail(movingMotion, transition.movingPhase, smoothstep(idleWeight / SEATED_SWAP), tail),
          ...drawn.bodyNear,
        ]
      : pose.artwork.near;
  const nearPath = pathFor(nearCommands, near);
  const detailPath =
    pose.artwork.drawn === undefined
      ? ""
      : pathFor(pose.artwork.drawn.detail, near);
  const glyphCenter = toSvg(place(languageCenter(pose), near));
  const anchors = sourcePropAnchorsForPose(pose);
  const mapAnchor = (point: Point): Point => toSvg(place(point, near));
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
    torsoPath: pathFor(pose.artwork.torso, near),
    coverPath: pathFor(pose.artwork.cover, near),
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
    torsoPath: string;
    coverPath: string;
    movingNearPath: string;
    idleNearPath: string;
  }>,
  props: CatPropsRenderModel,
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
  const preferenceFor = (glyph: "A" | "한") =>
    frame.cat.transition.active
      ? catTransitionLabelPreference(glyph, frame.cat.transition)
      : catLabelPreference(glyph, frame.motion);
  // Each letter's preferred size, within an 8 by 7 box.
  const boxWidth = 8;
  const boxHeight = 7;
  const boxed = (glyph: "A" | "한"): number => {
    const size = preferenceFor(glyph).pointSize;
    const ink = catGlyphInkMetrics(glyph);
    return size * Math.min(1, boxWidth / (size * ink.inkWidthPerEm), boxHeight / (size * ink.inkHeightPerEm));
  };
  // Both letters fit the trunk together, so a switch never resizes them.
  const letters = (["한", "A"] as const).map((glyph) => ({ size: boxed(glyph), ...catGlyphInkMetrics(glyph) }));
  const fitted =
    current === "" && previous === ""
      ? { x: geometry.glyphCenterX, y: geometry.glyphCenterY, scale: 1, clip: "" }
      : fitLabel(
          classicRegion(geometry.torsoPath, geometry.coverPath, `${geometry.movingNearPath} ${geometry.idleNearPath}`, props),
          { x: geometry.glyphCenterX, y: geometry.glyphCenterY },
          {
            halfW: Math.max(...letters.map((l) => (l.size * l.inkWidthPerEm) / 2)),
            halfH: Math.max(...letters.map((l) => (l.size * l.inkHeightPerEm) / 2)),
            dx: 0,
            dy: 0,
          },
        );
  const sizeOf = (glyph: "" | "A" | "한"): number =>
    glyph === "" ? 0 : boxed(glyph) * fitted.scale;
  const baselineOf = (glyph: "" | "A" | "한"): number =>
    glyph === ""
      ? fitted.y
      : fitted.y + catGlyphInkMetrics(glyph).centralBaselineOffsetPerEm * sizeOf(glyph);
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
    previousFontSize: sizeOf(previous),
    currentFontSize: sizeOf(current),
    previousMinimumFontSize:
      previous === "" ? 0 : preferenceFor(previous).minimumPointSize,
    currentMinimumFontSize:
      current === "" ? 0 : preferenceFor(current).minimumPointSize,
    previousBaselineY: baselineOf(previous),
    currentBaselineY: baselineOf(current),
    centerX: fitted.x,
    centerY: fitted.y,
    width: boxWidth,
    height: boxHeight,
    clipPath: fitted.clip,
  };
}

// The drawn trunk, clear of the head, tail and paws over it, the outline along
// the silhouette and the clipboard props.
function classicRegion(
  torsoPath: string,
  coverPath: string,
  silhouettePath: string,
  props: CatPropsRenderModel,
): LabelRegion {
  return (cells) => {
    for (const shape of pathPolygons(torsoPath)) fillCells(cells, shape, 0);
    blockEdge(cells, pathPolygons(silhouettePath), 0.3);
    for (const shape of pathPolygons(coverPath)) blockShape(cells, shape, 0.3);
    blockProps(cells, props);
  };
}

// The clipboard props are drawn over the companion, with an outline.
function blockProps(cells: LabelCells, props: CatPropsRenderModel): void {
  if (props.opacity < 0.15) return;
  for (const path of [props.parcelPath, props.parcelDetailPath, props.primaryPath, props.detailPath, props.sweatPath]) {
    for (const shape of pathPolygons(path)) blockShape(cells, shape, 0.5);
  }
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
