// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import type {
  ClipboardComedyFrame,
  ClipboardProp,
  ClipboardWeightTier,
} from "./clipboard-comedy";
import type { CatPose } from "./cat-render";
import type { Point } from "./types";

export type CatPropsRenderModel = Readonly<{
  parcelPath: string;
  parcelFill: string;
  parcelDetailPath: string;
  parcelDetailFill: string;
  primaryPath: string;
  primaryFill: string;
  detailPath: string;
  detailFill: string;
  sweatPath: string;
  opacity: number;
}>;

export const EMPTY_CAT_PROPS_MODEL: CatPropsRenderModel = Object.freeze({
  parcelPath: "",
  parcelFill: "#D9A066",
  parcelDetailPath: "",
  parcelDetailFill: "#F4F1DE",
  primaryPath: "",
  primaryFill: "#5DA9E9",
  detailPath: "",
  detailFill: "#F8FAFC",
  sweatPath: "",
  opacity: 0,
});

export type CatPropAnchors = Readonly<{
  mouth: Point;
  faceBridge: Point;
  saddle: Point;
  facesRight: boolean;
  isIdle: boolean;
  // Smaller than 1 for a cat with a small head.
  size?: number;
}>;

export function applyClipboardLoadPoint(
  point: Point,
  clipboard: ClipboardComedyFrame,
): Point {
  if (
    (clipboard.squish <= 1e-6 && clipboard.bounce <= 1e-6) ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    return point;
  }
  const squish = Math.min(1, Math.max(0, clipboard.squish));
  const bounce = Math.min(1, Math.max(0, clipboard.bounce));
  const pivotX = 15;
  const floorY = 3.2;
  const scaleX = 1 + 0.16 * squish - 0.04 * bounce;
  const scaleY = 1 - 0.22 * squish + 0.06 * bounce;
  const liftY = bounce * 1.25;
  return {
    x: pivotX + (point.x - pivotX) * scaleX,
    y: floorY + (point.y - floorY) * scaleY + liftY,
  };
}

export function sourcePropAnchorsForPose(pose: CatPose): Readonly<{
  mouth: Point;
  faceBridge: Point;
  saddle: Point;
}> {
  if (pose.artworkName.startsWith("idle")) {
    return {
      mouth: { x: 19.2, y: 16.0 },
      faceBridge: { x: 15.0, y: 17.6 },
      saddle: { x: 15.0, y: 19.8 },
    };
  }
  return {
    mouth: {
      x: pose.headBounds.x + pose.headBounds.width * 0.92,
      y: pose.headBounds.y + pose.headBounds.height * 0.36,
    },
    faceBridge: {
      x: pose.headBounds.x + pose.headBounds.width * 0.66,
      y: pose.headBounds.y + pose.headBounds.height * 0.6,
    },
    saddle: {
      x: pose.innerLanguageBounds.x + pose.innerLanguageBounds.width * 0.45,
      y: pose.torsoBounds.y + pose.torsoBounds.height * 0.88,
    },
  };
}

export function buildClipboardPropsModel(
  clipboard: ClipboardComedyFrame,
  anchors: CatPropAnchors,
): CatPropsRenderModel {
  if (clipboard.prop === "none" || clipboard.envelope <= 1e-4) {
    return EMPTY_CAT_PROPS_MODEL;
  }

  const dir = anchors.facesRight ? 1 : -1;
  const scale = (0.72 + 0.28 * clipboard.envelope) * (anchors.size ?? 1);
  const parcel = buildParcelGeometry(
    clipboard.weightTier,
    anchors,
    scale,
    clipboard.wobble,
  );
  const trophy = buildTrophyGeometry(
    clipboard.prop,
    anchors,
    dir,
    scale,
  );
  const sweatPath =
    clipboard.weightTier === "heavy"
      ? buildSweatDropPath(
          anchors.faceBridge.x + dir * 3.4,
          anchors.faceBridge.y - 2.6 + Math.abs(clipboard.wobble) * 0.7,
          scale,
        )
      : "";

  return {
    parcelPath: parcel.path,
    parcelFill: parcel.fill,
    parcelDetailPath: parcel.detailPath,
    parcelDetailFill: parcel.detailFill,
    primaryPath: trophy.primaryPath,
    primaryFill: trophy.primaryFill,
    detailPath: trophy.detailPath,
    detailFill: trophy.detailFill,
    sweatPath,
    opacity: Math.min(1, Math.max(0, clipboard.envelope)),
  };
}

function buildParcelGeometry(
  weightTier: ClipboardWeightTier,
  anchors: CatPropAnchors,
  scale: number,
  wobble: number,
): Readonly<{
  path: string;
  fill: string;
  detailPath: string;
  detailFill: string;
}> {
  if (weightTier !== "medium" && weightTier !== "heavy") {
    return {
      path: "",
      fill: "#D9A066",
      detailPath: "",
      detailFill: "#F4F1DE",
    };
  }

  const sx = anchors.saddle.x;
  const sy = anchors.saddle.y + 0.4;
  if (weightTier === "medium") {
    const w = 6.8 * scale;
    const h = 4.4 * scale;
    const shiftX = wobble * 0.35;
    const left = sx - w / 2 + shiftX;
    const top = sy - h;
    const knotY = top;
    return {
      path: rectRoundPath(left, top, w, h, 1.8 * scale),
      fill: "#E07A5F",
      detailPath: [
        `M ${fmt(sx + shiftX)} ${fmt(knotY + 0.3)}`,
        `L ${fmt(sx - 1.7 * scale + shiftX)} ${fmt(knotY - 1.3 * scale)}`,
        `L ${fmt(sx - 0.5 * scale + shiftX)} ${fmt(knotY + 0.2)}`,
        "Z",
        `M ${fmt(sx + shiftX)} ${fmt(knotY + 0.3)}`,
        `L ${fmt(sx + 1.7 * scale + shiftX)} ${fmt(knotY - 1.3 * scale)}`,
        `L ${fmt(sx + 0.5 * scale + shiftX)} ${fmt(knotY + 0.2)}`,
        "Z",
      ].join(" "),
      detailFill: "#F4F1DE",
    };
  }

  const w1 = 9.8 * scale;
  const h1 = 4.8 * scale;
  const w2 = 6.6 * scale;
  const h2 = 3.8 * scale;
  const sway1 = wobble * 0.4;
  const sway2 = wobble * 1.05;
  const box1Left = sx - w1 / 2 + sway1;
  const box1Top = sy - h1;
  const box2Left = sx - w2 / 2 + sway2;
  const box2Top = box1Top - h2 + 0.35;
  const tape1 = rectPath(
    sx - 0.85 * scale + sway1,
    box1Top,
    1.7 * scale,
    h1,
  );
  const tape2 = rectPath(
    sx - 0.7 * scale + sway2,
    box2Top,
    1.4 * scale,
    h2,
  );
  return {
    path: [
      rectRoundPath(box1Left, box1Top, w1, h1, 0.9 * scale),
      rectRoundPath(box2Left, box2Top, w2, h2, 0.8 * scale),
    ].join(" "),
    fill: "#D99B52",
    detailPath: `${tape1} ${tape2}`,
    detailFill: "#FAF0CA",
  };
}

function buildTrophyGeometry(
  prop: Exclude<ClipboardProp, "none">,
  anchors: CatPropAnchors,
  dir: 1 | -1,
  scale: number,
): Readonly<{
  primaryPath: string;
  primaryFill: string;
  detailPath: string;
  detailFill: string;
}> {
  const mx = Math.min(24.5, Math.max(5.5, anchors.mouth.x));
  const my = anchors.mouth.y;
  const bx = Math.min(25.2, Math.max(4.8, anchors.faceBridge.x));
  const by = anchors.faceBridge.y;

  switch (prop) {
    case "fish": {
      const fishMx = Math.min(23.0, Math.max(7.0, anchors.mouth.x));
      const bodyCx = fishMx + dir * 2.4 * scale;
      const bodyCy = my + 0.4 * scale;
      const rx = 2.5 * scale;
      const ry = 1.45 * scale;
      const tailBaseX = bodyCx + dir * rx * 0.85;
      const tailOuterX = tailBaseX + dir * 1.85 * scale;
      const primaryPath = [
        ellipsePath(bodyCx, bodyCy, rx, ry),
        `M ${fmt(tailBaseX)} ${fmt(bodyCy)}`,
        `L ${fmt(tailOuterX)} ${fmt(bodyCy - 1.45 * scale * dir)}`,
        `L ${fmt(tailOuterX)} ${fmt(bodyCy + 1.45 * scale * dir)}`,
        "Z",
      ].join(" ");
      const eyeX = bodyCx - dir * 1.1 * scale;
      const detailPath = ellipsePath(
        eyeX,
        bodyCy - 0.25 * scale,
        0.42 * scale,
        0.42 * scale,
      );
      return {
        primaryPath,
        primaryFill: "#4EA8DE",
        detailPath,
        detailFill: "#F8FAFC",
      };
    }

    case "link": {
      const tipX = mx + dir * 5.2 * scale;
      const tipY = my - 1.1 * scale;
      const backX = mx - dir * 0.2 * scale;
      const primaryPath = [
        `M ${fmt(backX)} ${fmt(my - 0.6 * scale)}`,
        `L ${fmt(tipX)} ${fmt(tipY)}`,
        `L ${fmt(mx + dir * 1.3 * scale)} ${fmt(my + 2.0 * scale)}`,
        "Z",
      ].join(" ");
      const detailPath = [
        `M ${fmt(mx + dir * 0.8 * scale)} ${fmt(my + 0.4 * scale)}`,
        `L ${fmt(tipX)} ${fmt(tipY)}`,
        `L ${fmt(mx + dir * 1.6 * scale)} ${fmt(my + 1.2 * scale)}`,
        "Z",
      ].join(" ");
      return {
        primaryPath,
        primaryFill: "#F8FAFC",
        detailPath,
        detailFill: "#60A5FA",
      };
    }

    case "code": {
      if (anchors.isIdle) {
        const lensW = 2.9 * scale;
        const lensH = 2.1 * scale;
        const gap = 0.7 * scale;
        const leftX = bx - gap / 2 - lensW;
        const rightX = bx + gap / 2;
        const topY = by - lensH / 2;
        const frames = [
          rectRoundPath(leftX, topY, lensW, lensH, 0.55 * scale),
          rectRoundPath(rightX, topY, lensW, lensH, 0.55 * scale),
          rectPath(bx - gap / 2, by - 0.3 * scale, gap, 0.6 * scale),
        ].join(" ");
        const lenses = [
          rectRoundPath(
            leftX + 0.4 * scale,
            topY + 0.35 * scale,
            lensW - 0.8 * scale,
            lensH - 0.7 * scale,
            0.3 * scale,
          ),
          rectRoundPath(
            rightX + 0.4 * scale,
            topY + 0.35 * scale,
            lensW - 0.8 * scale,
            lensH - 0.7 * scale,
            0.3 * scale,
          ),
        ].join(" ");
        return {
          primaryPath: frames,
          primaryFill: "#1E293B",
          detailPath: lenses,
          detailFill: "#BAE6FD",
        };
      }
      const lensW = 2.8 * scale;
      const lensH = 2.2 * scale;
      const lensCenterX = bx + dir * 0.45 * scale;
      const lensLeft = lensCenterX - lensW / 2;
      const lensTop = by - lensH * 0.5;
      const templeEnd = bx - dir * 2.3 * scale;
      const frames = [
        rectRoundPath(lensLeft, lensTop, lensW, lensH, 0.55 * scale),
        rectPath(
          Math.min(templeEnd, lensCenterX),
          by - 0.3 * scale,
          Math.abs(lensCenterX - templeEnd),
          0.55 * scale,
        ),
      ].join(" ");
      const lensPane = rectRoundPath(
        lensLeft + 0.42 * scale,
        lensTop + 0.38 * scale,
        lensW - 0.84 * scale,
        lensH - 0.76 * scale,
        0.3 * scale,
      );
      return {
        primaryPath: frames,
        primaryFill: "#1E293B",
        detailPath: lensPane,
        detailFill: "#BAE6FD",
      };
    }

    case "secret": {
      if (anchors.isIdle) {
        const w = 7.4 * scale;
        const h = 2.3 * scale;
        const left = bx - w / 2;
        const top = by - h / 2;
        const shades = [
          `M ${fmt(left)} ${fmt(top)}`,
          `L ${fmt(left + w)} ${fmt(top)}`,
          `L ${fmt(left + w - 0.6 * scale)} ${fmt(top + h)}`,
          `L ${fmt(bx + 0.4 * scale)} ${fmt(top + h)}`,
          `L ${fmt(bx)} ${fmt(top + h * 0.55)}`,
          `L ${fmt(bx - 0.4 * scale)} ${fmt(top + h)}`,
          `L ${fmt(left + 0.6 * scale)} ${fmt(top + h)}`,
          "Z",
        ].join(" ");
        const glint = [
          `M ${fmt(left + 1.1 * scale)} ${fmt(top + 0.45 * scale)}`,
          `L ${fmt(left + 2.0 * scale)} ${fmt(top + 0.45 * scale)}`,
          `L ${fmt(left + 1.4 * scale)} ${fmt(top + h - 0.45 * scale)}`,
          `L ${fmt(left + 0.7 * scale)} ${fmt(top + h - 0.45 * scale)}`,
          "Z",
        ].join(" ");
        return {
          primaryPath: shades,
          primaryFill: "#0F172A",
          detailPath: glint,
          detailFill: "#F8FAFC",
        };
      }
      const shadeW = 3.8 * scale;
      const shadeH = 2.25 * scale;
      const shadeCenterX = bx + dir * 0.65 * scale;
      const shadeLeft = shadeCenterX - shadeW / 2;
      const shadeTop = by - 1.1 * scale;
      const templeEnd = bx - dir * 2.4 * scale;
      const shades = [
        rectRoundPath(shadeLeft, shadeTop, shadeW, shadeH, 0.45 * scale),
        rectPath(
          Math.min(templeEnd, shadeCenterX),
          by - 0.35 * scale,
          Math.abs(shadeCenterX - templeEnd),
          0.65 * scale,
        ),
      ].join(" ");
      const zipTab = rectRoundPath(
        mx + dir * 0.2 * scale - 0.65 * scale,
        my - 0.35 * scale,
        1.3 * scale,
        1.4 * scale,
        0.3 * scale,
      );
      const sideGlint = [
        `M ${fmt(shadeLeft + 0.75 * scale)} ${fmt(shadeTop + 0.4 * scale)}`,
        `L ${fmt(shadeLeft + 1.45 * scale)} ${fmt(shadeTop + 0.4 * scale)}`,
        `L ${fmt(shadeLeft + 1.0 * scale)} ${fmt(shadeTop + shadeH - 0.4 * scale)}`,
        `L ${fmt(shadeLeft + 0.45 * scale)} ${fmt(shadeTop + shadeH - 0.4 * scale)}`,
        "Z",
      ].join(" ");
      return {
        primaryPath: shades,
        primaryFill: "#0F172A",
        detailPath: `${sideGlint} ${zipTab}`,
        detailFill: "#F8FAFC",
      };
    }

    case "scroll": {
      const cx = mx + dir * 2.1 * scale;
      const cy = my + 0.5 * scale;
      const w = 4.2 * scale;
      const h = 1.9 * scale;
      const scrollBody = rectRoundPath(
        cx - w / 2,
        cy - h / 2,
        w,
        h,
        0.85 * scale,
      );
      const ribbon = rectPath(
        cx - 0.55 * scale,
        cy - h / 2 - 0.15 * scale,
        1.1 * scale,
        h + 0.3 * scale,
      );
      return {
        primaryPath: scrollBody,
        primaryFill: "#FEF3C7",
        detailPath: ribbon,
        detailFill: "#E11D48",
      };
    }
  }
}

function buildSweatDropPath(
  cx: number,
  cy: number,
  scale: number,
): string {
  const r = 1.05 * scale;
  const topY = cy - 1.85 * scale;
  return [
    `M ${fmt(cx)} ${fmt(topY)}`,
    `C ${fmt(cx + r * 1.1)} ${fmt(cy - r * 0.3)} ${fmt(cx + r)} ${fmt(cy + r)} ${fmt(cx)} ${fmt(cy + r)}`,
    `C ${fmt(cx - r)} ${fmt(cy + r)} ${fmt(cx - r * 1.1)} ${fmt(cy - r * 0.3)} ${fmt(cx)} ${fmt(topY)}`,
    "Z",
  ].join(" ");
}

function rectPath(
  x: number,
  y: number,
  width: number,
  height: number,
): string {
  const r = x + width;
  const b = y + height;
  return `M ${fmt(x)} ${fmt(y)} L ${fmt(r)} ${fmt(y)} L ${fmt(r)} ${fmt(b)} L ${fmt(x)} ${fmt(b)} Z`;
}

function rectRoundPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const rad = Math.min(radius, width / 2, height / 2);
  const right = x + width;
  const bottom = y + height;
  const k = rad * 0.55228475;
  return [
    `M ${fmt(x + rad)} ${fmt(y)}`,
    `L ${fmt(right - rad)} ${fmt(y)}`,
    `C ${fmt(right - rad + k)} ${fmt(y)} ${fmt(right)} ${fmt(y + rad - k)} ${fmt(right)} ${fmt(y + rad)}`,
    `L ${fmt(right)} ${fmt(bottom - rad)}`,
    `C ${fmt(right)} ${fmt(bottom - rad + k)} ${fmt(right - rad + k)} ${fmt(bottom)} ${fmt(right - rad)} ${fmt(bottom)}`,
    `L ${fmt(x + rad)} ${fmt(bottom)}`,
    `C ${fmt(x + rad - k)} ${fmt(bottom)} ${fmt(x)} ${fmt(bottom - rad + k)} ${fmt(x)} ${fmt(bottom - rad)}`,
    `L ${fmt(x)} ${fmt(y + rad)}`,
    `C ${fmt(x)} ${fmt(y + rad - k)} ${fmt(x + rad - k)} ${fmt(y)} ${fmt(x + rad)} ${fmt(y)}`,
    "Z",
  ].join(" ");
}

function ellipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): string {
  const kx = rx * 0.55228475;
  const ky = ry * 0.55228475;
  return [
    `M ${fmt(cx + rx)} ${fmt(cy)}`,
    `C ${fmt(cx + rx)} ${fmt(cy + ky)} ${fmt(cx + kx)} ${fmt(cy + ry)} ${fmt(cx)} ${fmt(cy + ry)}`,
    `C ${fmt(cx - kx)} ${fmt(cy + ry)} ${fmt(cx - rx)} ${fmt(cy + ky)} ${fmt(cx - rx)} ${fmt(cy)}`,
    `C ${fmt(cx - rx)} ${fmt(cy - ky)} ${fmt(cx - kx)} ${fmt(cy - ry)} ${fmt(cx)} ${fmt(cy - ry)}`,
    `C ${fmt(cx + kx)} ${fmt(cy - ry)} ${fmt(cx + rx)} ${fmt(cy - ky)} ${fmt(cx + rx)} ${fmt(cy)}`,
    "Z",
  ].join(" ");
}

function fmt(value: number): string {
  return Number(value.toFixed(4)).toString();
}
