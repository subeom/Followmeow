// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  DISPLAY_MARGIN_DIP,
  OVERLAY_SIZE,
  type DisplaySnapshot,
  type Point,
  type Size,
} from "./types";

export const FOLLOWER_GAP_DIP = 34;

function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function findContainingDisplay(
  displays: readonly DisplaySnapshot[],
  point: Point,
): DisplaySnapshot | null {
  if (!isFinitePoint(point)) {
    return null;
  }

  return (
    displays.find(({ bounds }) => {
      return (
        point.x >= bounds.x &&
        point.y >= bounds.y &&
        point.x <= bounds.x + bounds.width &&
        point.y <= bounds.y + bounds.height
      );
    }) ?? null
  );
}

export function desiredOverlayOrigin(
  cursor: Point,
  heading: Point,
  size: Size = OVERLAY_SIZE,
  gap: number = FOLLOWER_GAP_DIP,
): Point {
  if (!isFinitePoint(cursor) || !isFinitePoint(heading)) {
    throw new RangeError("cursor and heading must be finite");
  }
  const length = Math.hypot(heading.x, heading.y);
  const unit =
    Number.isFinite(length) && length > 0.0001
      ? { x: heading.x / length, y: heading.y / length }
      : { x: 1, y: 0 };
  const centerDistance = gap + size.width / 2;

  return {
    x: cursor.x - unit.x * centerDistance - size.width / 2,
    y: cursor.y - unit.y * centerDistance - size.height / 2,
  };
}

export function clampOverlayOrigin(
  origin: Point,
  display: DisplaySnapshot,
  size: Size = OVERLAY_SIZE,
): Point | null {
  if (!isFinitePoint(origin)) {
    return null;
  }

  const { bounds } = display;
  const minimumX = bounds.x + DISPLAY_MARGIN_DIP;
  const maximumX =
    bounds.x + bounds.width - DISPLAY_MARGIN_DIP - size.width;
  const minimumY = bounds.y + DISPLAY_MARGIN_DIP;
  const maximumY =
    bounds.y + bounds.height - DISPLAY_MARGIN_DIP - size.height;

  if (
    ![minimumX, maximumX, minimumY, maximumY].every(Number.isFinite) ||
    minimumX > maximumX ||
    minimumY > maximumY
  ) {
    return null;
  }

  return {
    x: Math.min(Math.max(origin.x, minimumX), maximumX),
    y: Math.min(Math.max(origin.y, minimumY), maximumY),
  };
}

function clearOfCursor(
  origin: Point,
  cursor: Point,
  gap: number,
  size: Size,
): boolean {
  return (
    origin.x >= cursor.x + gap ||
    origin.x + size.width <= cursor.x - gap
  );
}

export function clampOverlayOriginClearOfCursor(
  origin: Point,
  cursor: Point,
  display: DisplaySnapshot,
  size: Size = OVERLAY_SIZE,
  gap: number = FOLLOWER_GAP_DIP,
): Point | null {
  if (!isFinitePoint(origin) || !isFinitePoint(cursor)) {
    return null;
  }

  const request = clampOverlayOrigin(origin, display, size);
  if (request === null) {
    return null;
  }
  if (clearOfCursor(request, cursor, gap, size)) {
    return request;
  }

  for (const candidateGap of [gap, 0]) {
    const candidates = [
      clampOverlayOrigin(
        {
          x: cursor.x - candidateGap - size.width,
          y: request.y,
        },
        display,
        size,
      ),
      clampOverlayOrigin(
        {
          x: cursor.x + candidateGap,
          y: request.y,
        },
        display,
        size,
      ),
    ]
      .filter((candidate): candidate is Point => candidate !== null)
      .filter((candidate) =>
        clearOfCursor(candidate, cursor, candidateGap, size),
      )
      .sort(
        (left, right) =>
          Math.abs(left.x - origin.x) - Math.abs(right.x - origin.x),
      );
    if (candidates[0] !== undefined) {
      return candidates[0];
    }
  }
  return null;
}
