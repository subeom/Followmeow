// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  DISPLAY_MARGIN_DIP,
  OVERLAY_SIZE,
  type DisplaySnapshot,
  type Point,
  type Size,
  type CursorPlacement,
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

export function desiredOverlayOriginForPlacement(
  cursor: Point,
  heading: Point,
  size: Size,
  gap: number,
  placement: Exclude<CursorPlacement, "auto">,
): Point {
  if (placement === "topLeft") {
    return {
      x: cursor.x - gap - size.width,
      y: cursor.y - gap - size.height,
    };
  }
  if (placement === "topRight") {
    return { x: cursor.x + gap, y: cursor.y - gap - size.height };
  }
  if (placement === "bottomLeft") {
    return { x: cursor.x - gap - size.width, y: cursor.y + gap };
  }
  if (placement === "bottomRight") {
    return { x: cursor.x + gap, y: cursor.y + gap };
  }
  return desiredOverlayOrigin(cursor, heading, size, gap);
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
    origin.x + size.width <= cursor.x - gap ||
    origin.y >= cursor.y + gap ||
    origin.y + size.height <= cursor.y - gap
  );
}

function clearOfCursorHorizontally(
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
  placement: CursorPlacement = "auto",
  allowVerticalClearance = false,
): Point | null {
  if (!isFinitePoint(origin) || !isFinitePoint(cursor)) {
    return null;
  }

  const request = clampOverlayOrigin(origin, display, size);
  if (request === null) {
    return null;
  }
  const clearsRequested =
    placement === "auto"
      ? allowVerticalClearance
        ? clearOfCursor(request, cursor, gap, size)
        : clearOfCursorHorizontally(request, cursor, gap, size)
      : clearOfCursor(request, cursor, gap, size);
  if (clearsRequested) {
    return request;
  }

  for (const candidateGap of [gap, 0]) {
    if (placement === "auto") {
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
        ...(allowVerticalClearance
          ? [
              clampOverlayOrigin(
                {
                  x: cursor.x - size.width / 2,
                  y: cursor.y - candidateGap - size.height,
                },
                display,
                size,
              ),
              clampOverlayOrigin(
                {
                  x: cursor.x - size.width / 2,
                  y: cursor.y + candidateGap,
                },
                display,
                size,
              ),
            ]
          : []),
      ]
        .filter((candidate): candidate is Point => candidate !== null)
        .filter((candidate) =>
          allowVerticalClearance
            ? clearOfCursor(candidate, cursor, candidateGap, size)
            : clearOfCursorHorizontally(
                candidate,
                cursor,
                candidateGap,
                size,
              ),
        )
        .sort(
          (left, right) =>
            Math.abs(left.x - origin.x) - Math.abs(right.x - origin.x),
        );
      if (candidates[0] !== undefined) {
        return candidates[0];
      }
      continue;
    }
    const quadrantOrigins = [
      {
        placement: "topLeft",
        point: {
          x: cursor.x - candidateGap - size.width,
          y: cursor.y - candidateGap - size.height,
        },
      },
      {
        placement: "topRight",
        point: {
          x: cursor.x + candidateGap,
          y: cursor.y - candidateGap - size.height,
        },
      },
      {
        placement: "bottomLeft",
        point: {
          x: cursor.x - candidateGap - size.width,
          y: cursor.y + candidateGap,
        },
      },
      {
        placement: "bottomRight",
        point: {
          x: cursor.x + candidateGap,
          y: cursor.y + candidateGap,
        },
      },
    ] as const;
    const candidates = quadrantOrigins
      .map(({ placement: candidatePlacement, point }) => ({
        placement: candidatePlacement,
        point: clampOverlayOrigin(point, display, size),
      }))
      .filter(
        (
          candidate,
        ): candidate is {
          placement: Exclude<CursorPlacement, "auto">;
          point: Point;
        } => candidate.point !== null,
      )
      .filter(({ point }) =>
        clearOfCursor(point, cursor, candidateGap, size),
      )
      .sort((left, right) => {
        const preferredDelta =
          Number(right.placement === placement) -
          Number(left.placement === placement);
        if (preferredDelta !== 0) {
          return preferredDelta;
        }
        const leftDistance = Math.hypot(
          left.point.x - origin.x,
          left.point.y - origin.y,
        );
        const rightDistance = Math.hypot(
          right.point.x - origin.x,
          right.point.y - origin.y,
        );
        return leftDistance - rightDistance;
      });
    if (candidates[0] !== undefined) {
      return candidates[0].point;
    }
  }
  return null;
}

export function selectTurnArcCorridor(
  cursor: Point,
  display: DisplaySnapshot,
  size: Size = OVERLAY_SIZE,
  gap: number = FOLLOWER_GAP_DIP,
): "above" | "below" | null {
  if (!isFinitePoint(cursor)) {
    return null;
  }
  const candidates = [
    {
      corridor: "above" as const,
      origin: clampOverlayOrigin(
        {
          x: cursor.x - size.width / 2,
          y: cursor.y - gap - size.height,
        },
        display,
        size,
      ),
      room: Number.POSITIVE_INFINITY,
    },
    {
      corridor: "below" as const,
      origin: clampOverlayOrigin(
        {
          x: cursor.x - size.width / 2,
          y: cursor.y + gap,
        },
        display,
        size,
      ),
      room: Number.POSITIVE_INFINITY,
    },
  ].filter(
    (
      candidate,
    ): candidate is {
      corridor: "above" | "below";
      origin: Point;
      room: number;
    } =>
      candidate.origin !== null &&
      clearOfCursor(candidate.origin, cursor, gap, size),
  );
  if (candidates.length === 0) {
    return null;
  }
  const margin = DISPLAY_MARGIN_DIP;
  const scored = candidates.map((candidate) => ({
    ...candidate,
    room:
      candidate.corridor === "above"
        ? cursor.y -
          gap -
          size.height -
          (display.bounds.y + margin)
        : display.bounds.y +
          display.bounds.height -
          margin -
          size.height -
          (cursor.y + gap),
  }));
  scored.sort((left, right) => right.room - left.room);
  return scored[0]?.corridor ?? null;
}
