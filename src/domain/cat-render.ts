// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Cat composition helpers are independently reexpressed from Deskflow
// v2.0.32, commit 6755739860769c57861d2ac964dff03d340056d4. See
// artwork/source/deskflow-v2.0.32/NOTICE.md.

import {
  CAT_ARTWORK,
  CAT_BODY_COLORS,
  type CatArtwork,
  type CatArtworkName,
  type CatPathCommand,
  type CatRect,
} from "./cat-artwork";
import {
  applyCatIdleLookBackPoint,
  applyCatIdleRearTailPoint,
  applyCatIdleTailPoint,
  type CatIdleLookBackFrame,
  type CatIdleTailFrame,
} from "./cat-idle";
import {
  applyCatStartlePoint,
  type CatStartleFrame,
} from "./cat-startle";
import type { CatTransitionFrame } from "./cat-transition";
import type {
  CatColorPreset,
  LanguageGlyph,
  MotionState,
  Point,
} from "./types";

const MOTION_FRAME_MS = 250;

export type CatPose = Readonly<{
  artworkName: CatArtworkName;
  artwork: CatArtwork;
  silhouetteBounds: CatRect;
  torsoBounds: CatRect;
  headBounds: CatRect;
  frontPawBounds: CatRect;
  rearPawBounds: CatRect;
  innerLanguageBounds: CatRect;
  torsoExpansion: number;
}>;

export type CatRenderPointOptions = Readonly<{
  part: "near" | "far";
  facingRight: boolean;
  facingScaleX: number;
  headingRadians: number;
  lookBack: CatIdleLookBackFrame;
  tail: CatIdleTailFrame | null;
  startle: CatStartleFrame;
}>;

export type CatGlyphLayout = CatRect;

export function catPose(
  motion: MotionState,
  phaseMs: number,
  reducedMotion: boolean,
): CatPose {
  const actualMotion = reducedMotion
    ? "idle"
    : motion;
  const artworkName = selectArtworkName(actualMotion, phaseMs);
  const artwork = CAT_ARTWORK[artworkName];
  const idle = artworkName.startsWith("idle");
  const labelCenterX =
    artwork.languageBounds.x + artwork.languageBounds.width / 2;
  const labelCenterY =
    artwork.languageBounds.y + artwork.languageBounds.height / 2;
  const innerLanguageBounds = Object.freeze({
    x: labelCenterX - 4,
    y: labelCenterY - 3.5,
    width: 8,
    height: 7,
  });
  const torsoExpansion = idle ? 1.5 : actualMotion === "walk" ? 1.2 : 1.5;
  const torsoWidth = idle ? 11 : actualMotion === "walk" ? 12 : 13;
  const torsoHeight = idle ? 10 : 8;
  const silhouetteBounds = Object.freeze({
    x: artwork.silhouetteBounds.x,
    y: artwork.silhouetteBounds.y - torsoExpansion,
    width: artwork.silhouetteBounds.width,
    height: artwork.silhouetteBounds.height + torsoExpansion * 2,
  });
  const torsoBounds = Object.freeze({
    x: labelCenterX - torsoWidth / 2,
    y: labelCenterY - torsoHeight / 2,
    width: torsoWidth,
    height: torsoHeight,
  });
  const headBounds = idle
    ? Object.freeze({ x: 9.5, y: 12.5, width: 12.5, height: 9 })
    : Object.freeze({
        x: silhouetteBounds.x + silhouetteBounds.width * 0.72,
        y: silhouetteBounds.y + silhouetteBounds.height * 0.35,
        width: silhouetteBounds.width * 0.28,
        height: silhouetteBounds.height * 0.65,
      });
  const frontPawBounds = idle
    ? Object.freeze({ x: 17, y: 2.7, width: 3.8, height: 2.2 })
    : Object.freeze({
        x: silhouetteBounds.x + silhouetteBounds.width * 0.64,
        y: silhouetteBounds.y,
        width: silhouetteBounds.width * 0.18,
        height: Math.min(silhouetteBounds.height, 3),
      });
  const rearPawBounds = idle
    ? Object.freeze({ x: 10, y: 2.7, width: 3.2, height: 2.2 })
    : Object.freeze({
        x: silhouetteBounds.x + silhouetteBounds.width * 0.2,
        y: silhouetteBounds.y,
        width: silhouetteBounds.width * 0.18,
        height: Math.min(silhouetteBounds.height, 3),
      });
  return Object.freeze({
    artworkName,
    artwork,
    silhouetteBounds,
    torsoBounds,
    headBounds,
    frontPawBounds,
    rearPawBounds,
    innerLanguageBounds,
    torsoExpansion,
  });
}

const CAT_PRESET_BODY_HEX: Readonly<
  Record<Exclude<CatColorPreset, "auto">, string>
> = Object.freeze({
  snow: "#F5F6F8",
  ginger: "#F6C177",
  blue: "#A8BAC7",
  cream: "#EFE2CC",
  peach: "#F5CBD3",
  lavender: "#D8CFE8",
  mint: "#C7E3D7",
  charcoal: "#2F3542",
});

export function catCoatHex(
  glyph: LanguageGlyph,
  preset: CatColorPreset = "auto",
): string {
  return preset === "auto" ? bodyColor(glyph) : CAT_PRESET_BODY_HEX[preset];
}

export function isDarkCatCoat(bodyHex: string): boolean {
  const [r, g, b] = parseHex(bodyHex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.38;
}

export function catEdgeColorForBody(bodyHex: string): string {
  return isDarkCatCoat(bodyHex) ? "#718096" : "#44505f";
}

export function catGlyphColorForBody(
  glyph: LanguageGlyph,
  bodyHex: string,
): string {
  if (isDarkCatCoat(bodyHex)) {
    return glyph === "A" ? "#DCE6F2" : "#F6B8D0";
  }
  return catGlyphColor(glyph);
}

export function catBodyColor(
  glyph: LanguageGlyph,
  progress: number,
  previousGlyph: LanguageGlyph,
  preset: CatColorPreset = "auto",
): string {
  const from = catCoatHex(previousGlyph, preset);
  const to = catCoatHex(glyph === "hidden" ? previousGlyph : glyph, preset);
  return catBodyColorBlend(from, to, progress);
}

export function catBodyColorBlend(
  from: string,
  to: string,
  progress: number,
): string {
  const amount = clampFinite(progress, 0, 1);
  const fromRgb = parseHex(from);
  const toRgb = parseHex(to);
  return `#${fromRgb
    .map((channel, index) =>
      Math.round(channel + (toRgb[index]! - channel) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

export function catGlyphColor(glyph: LanguageGlyph): string {
  return glyph === "A" ? "#30425A" : "#884E62";
}

export type CatLabelPreference = Readonly<{
  pointSize: number;
  minimumPointSize: number;
}>;

export type CatGlyphInkMetrics = Readonly<{
  inkWidthPerEm: number;
  inkHeightPerEm: number;
  centralBaselineOffsetPerEm: number;
}>;

export function catGlyphInkMetrics(
  glyph: Exclude<LanguageGlyph, "hidden">,
): CatGlyphInkMetrics {
  return glyph === "한"
    ? {
        inkWidthPerEm: 0.831,
        inkHeightPerEm: 0.867,
        centralBaselineOffsetPerEm: 0.0185,
      }
    : {
        inkWidthPerEm: 0.646,
        inkHeightPerEm: 0.705,
        centralBaselineOffsetPerEm: -0.0256,
      };
}

export function catLabelPreference(
  glyph: Exclude<LanguageGlyph, "hidden">,
  motion: MotionState,
): CatLabelPreference {
  if (glyph === "한") {
    switch (motion) {
      case "run":
        return { pointSize: 6.1, minimumPointSize: 5.8 };
      case "walk":
        return { pointSize: 6.4, minimumPointSize: 6 };
      case "idle":
        return { pointSize: 6.8, minimumPointSize: 6.3 };
    }
  }
  return motion === "run"
    ? { pointSize: 7.6, minimumPointSize: 7 }
    : { pointSize: 8, minimumPointSize: 7.2 };
}

export function catTransitionLabelPreference(
  glyph: Exclude<LanguageGlyph, "hidden">,
  transition: Pick<
    CatTransitionFrame,
    "active" | "idleWeight" | "movingState" | "targetIdle"
  >,
): CatLabelPreference {
  const moving = catLabelPreference(glyph, transition.movingState);
  if (!transition.active) {
    return catLabelPreference(
      glyph,
      transition.targetIdle ? "idle" : transition.movingState,
    );
  }
  const idle = catLabelPreference(glyph, "idle");
  const idleWeight = clampFinite(transition.idleWeight, 0, 1);
  return {
    pointSize:
      moving.pointSize +
      (idle.pointSize - moving.pointSize) * idleWeight,
    minimumPointSize:
      moving.minimumPointSize +
      (idle.minimumPointSize - moving.minimumPointSize) * idleWeight,
  };
}

export function catFarBodyColor(bodyColor: string): string {
  return isDarkCatCoat(bodyColor)
    ? mixHex(bodyColor, "#12161F", 0.28)
    : mixHex(bodyColor, CAT_BODY_COLORS.edge, 0.18);
}

export function catGlyphLayout(
  pose: CatPose,
  scalePercent: number,
): CatGlyphLayout {
  const scale = clampFinite(scalePercent, 50, 150) / 100;
  return Object.freeze({
    x: pose.innerLanguageBounds.x * scale,
    y: pose.innerLanguageBounds.y * scale,
    width: pose.innerLanguageBounds.width * scale,
    height: pose.innerLanguageBounds.height * scale,
  });
}

export function catRenderPoint(
  point: Point,
  pose: CatPose,
  options: CatRenderPointOptions,
): Point {
  const isIdle = pose.artworkName.startsWith("idle");
  let next =
    options.part === "near" || isIdle
      ? applyCatRoundedFacePoint(point, pose)
      : point;
  next = isIdle
    ? applyCatIdleLookBackPoint(next, options.lookBack)
    : next;
  if (options.part === "near") {
    next = applyCatTorsoPoint(next, pose);
    if (options.tail !== null) {
      next = applyCatIdleTailPoint(next, options.tail);
    }
    if (isIdle && options.lookBack.tailActive) {
      next = applyCatIdleRearTailPoint(next, options.lookBack);
    }
  } else if (isIdle) {
    next = applyCatIdleRearTailPoint(next, options.lookBack);
  }
  next = applyCatStartlePoint(next, options.startle, options.part === "near");
  if (options.part === "near" && isIdle && options.startle.active) {
    next = applyIdleRearStartlePoint(next, options.startle);
  }
  return catBodyPoint(
    next,
    options.facingRight,
    options.facingScaleX,
    options.headingRadians,
  );
}

export function catBodyPoint(
  point: Point,
  facingRight: boolean,
  facingScaleX: number,
  headingRadians: number,
): Point {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    !Number.isFinite(facingScaleX) ||
    facingScaleX < 0 ||
    !Number.isFinite(headingRadians)
  ) {
    return point;
  }
  const mirroredX = facingRight ? point.x : 30 - point.x;
  const scaledX = 15 + (mirroredX - 15) * facingScaleX;
  const relativeHeading = visualLeanRadians(
    headingRadians,
    facingRight,
  );
  const cosine = Math.cos(relativeHeading);
  const sine = Math.sin(relativeHeading);
  const x = scaledX - 15;
  const y = point.y - 14;
  return {
    x: 15 + x * cosine - y * sine,
    y: 14 + x * sine + y * cosine,
  };
}

export function catRenderedPathData(
  commands: readonly CatPathCommand[],
  transform: (point: Point) => Point,
): string {
  return commands
    .map((command) => {
      switch (command.type) {
        case "move": {
          const point = transform({ x: command.x, y: command.y });
          return `M ${point.x.toFixed(5)} ${point.y.toFixed(5)}`;
        }
        case "line": {
          const point = transform({ x: command.x, y: command.y });
          return `L ${point.x.toFixed(5)} ${point.y.toFixed(5)}`;
        }
        case "cubic": {
          const control1 = transform({ x: command.x1, y: command.y1 });
          const control2 = transform({ x: command.x2, y: command.y2 });
          const point = transform({ x: command.x, y: command.y });
          return (
            `C ${control1.x.toFixed(5)} ${control1.y.toFixed(5)} ` +
            `${control2.x.toFixed(5)} ${control2.y.toFixed(5)} ` +
            `${point.x.toFixed(5)} ${point.y.toFixed(5)}`
          );
        }
        case "close":
          return "Z";
      }
    })
    .join(" ");
}

function selectArtworkName(
  motion: MotionState,
  phaseMs: number,
): CatArtworkName {
  if (motion === "idle") {
    return "idleNeutral";
  }
  const finitePhase = Number.isFinite(phaseMs) ? Math.max(0, phaseMs) : 0;
  const index = Math.floor(finitePhase / MOTION_FRAME_MS) % 3;
  if (motion === "walk") {
    return (["walkReach", "walkPass", "walkPush"] as const)[index]!;
  }
  return (["runCoil", "runAir", "runLand"] as const)[index]!;
}

function applyCatTorsoPoint(point: Point, pose: CatPose): Point {
  if (
    pose.torsoExpansion <= 0 ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    return point;
  }
  const centerX =
    pose.innerLanguageBounds.x + pose.innerLanguageBounds.width / 2;
  const centerY =
    pose.innerLanguageBounds.y + pose.innerLanguageBounds.height / 2;
  const dx = Math.abs(point.x - centerX);
  const dy = point.y - centerY;
  const verticalDistance = Math.abs(dy);
  if (
    dx >= 6.5 ||
    verticalDistance <= 0.1 ||
    verticalDistance >= 4
  ) {
    return point;
  }
  const xWeight = 1 - smoothRange(4.5, 6.5, dx);
  const growWeight = smoothRange(0.1, 1.2, verticalDistance);
  const fadeWeight = 1 - smoothRange(3.5, 4, verticalDistance);
  return {
    ...point,
    y:
      point.y +
      (dy < 0 ? -1 : 1) *
        pose.torsoExpansion *
        xWeight *
        growWeight *
        fadeWeight,
  };
}

function applyCatRoundedFacePoint(
  point: Point,
  pose: CatPose,
): Point {
  if (!pose.artworkName.startsWith("idle")) {
    const bounds = pose.headBounds;
    const language = pose.innerLanguageBounds;
    const padding = 0.25;
    if (
      point.x < bounds.x ||
      point.x > bounds.x + bounds.width * 1.05 ||
      point.y < bounds.y ||
      point.y > bounds.y + bounds.height ||
      (
        point.x >= language.x - padding &&
        point.x <= language.x + language.width + padding &&
        point.y >= language.y - padding &&
        point.y <= language.y + language.height + padding
      )
    ) {
      return point;
    }
    const normalizedX = (point.x - bounds.x) / bounds.width;
    const normalizedY = (point.y - bounds.y) / bounds.height;
    const muzzleWidth = smoothstep((normalizedX - 0.2) / 0.8);
    const earTop = smoothstep((normalizedY - 0.78) / 0.22);
    return {
      x: point.x - 0.45 * muzzleWidth,
      y: point.y - 0.35 * earTop,
    };
  }
  return point;
}

function applyIdleRearStartlePoint(
  point: Point,
  frame: CatStartleFrame,
): Point {
  if (!frame.active) {
    return point;
  }
  const headWeight = smoothstep((point.y - 12) / 7.5);
  const centerWeight =
    1 - smoothstep(Math.abs(point.x - 15) / 7);
  return {
    ...point,
    y: point.y + frame.dorsalLift * 0.5 * headWeight * centerWeight,
  };
}

function visualLeanRadians(
  headingRadians: number,
  facingRight: boolean,
): number {
  const relative = normalizeAngle(
    facingRight ? headingRadians : headingRadians - Math.PI,
  );
  const maximum = (20 * Math.PI) / 180;
  return Math.min(maximum, Math.max(-maximum, relative));
}

function normalizeAngle(angle: number): number {
  let normalized = angle % (2 * Math.PI);
  if (normalized > Math.PI) {
    normalized -= 2 * Math.PI;
  } else if (normalized < -Math.PI) {
    normalized += 2 * Math.PI;
  }
  return normalized;
}

function bodyColor(glyph: LanguageGlyph): string {
  return glyph === "A" ? CAT_BODY_COLORS.latin : CAT_BODY_COLORS.korean;
}

function parseHex(color: string): [number, number, number] {
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

function mixHex(from: string, to: string, amount: number): string {
  const fromRgb = parseHex(from);
  const toRgb = parseHex(to);
  const progress = clampFinite(amount, 0, 1);
  return `#${fromRgb
    .map((channel, index) =>
      Math.round(channel + (toRgb[index]! - channel) * progress)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

function smoothRange(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) {
    return value < edge0 ? 0 : 1;
  }
  return smoothstep((value - edge0) / (edge1 - edge0));
}

function smoothstep(value: number): number {
  const clamped = clampFinite(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function clampFinite(
  value: number,
  minimum: number,
  maximum: number,
): number {
  if (!Number.isFinite(value)) {
    return minimum;
  }
  return Math.min(maximum, Math.max(minimum, value));
}
