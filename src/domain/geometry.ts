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

export const FOLLOWER_GAP_DIP = 7;
const CURSOR_CORRIDOR_EPSILON = 0.01;

export type CursorAvoidanceRoute =
  | Readonly<{ kind: "direct" }>
  | Readonly<{
      kind: "waypoint";
      waypoint: Point;
      side: "above" | "below";
    }>
  | Readonly<{ kind: "unavailable" }>;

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
      ? clearOfCursorHorizontally(request, cursor, gap, size)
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
      ]
        .filter((candidate): candidate is Point => candidate !== null)
        .filter((candidate) =>
          clearOfCursorHorizontally(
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

export function facesRightTowardCursor(
  origin: Point,
  cursor: Point,
  size: Size,
  preferredFacesRight: boolean,
): boolean {
  if (
    !isFinitePoint(origin) ||
    !isFinitePoint(cursor) ||
    !Number.isFinite(size.width)
  ) {
    return preferredFacesRight;
  }
  const deltaX = cursor.x - (origin.x + size.width / 2);
  return Math.abs(deltaX) <= 0.25
    ? preferredFacesRight
    : deltaX > 0;
}

export function planCursorAvoidanceRoute(
  start: Point,
  target: Point,
  cursor: Point,
  display: DisplaySnapshot,
  size: Size,
  gap: number,
): CursorAvoidanceRoute {
  if (
    !isFinitePoint(start) ||
    !isFinitePoint(target) ||
    !isFinitePoint(cursor) ||
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    !Number.isFinite(gap) ||
    size.width <= 0 ||
    size.height <= 0 ||
    gap < 0
  ) {
    return { kind: "unavailable" };
  }

  const originObstacle = cursorOriginObstacle(cursor, size, gap);
  const startIsClear = clearOfCursorOrigin(start, originObstacle);
  if (!clearOfCursorOrigin(target, originObstacle)) {
    return { kind: "unavailable" };
  }
  if (
    startIsClear &&
    segmentClearOfOriginObstacle(start, target, originObstacle)
  ) {
    return { kind: "direct" };
  }

  const minimum = clampOverlayOrigin(
    {
      x: display.bounds.x - display.bounds.width,
      y: display.bounds.y - display.bounds.height,
    },
    display,
    size,
  );
  const maximum = clampOverlayOrigin(
    {
      x: display.bounds.x + display.bounds.width,
      y: display.bounds.y + display.bounds.height,
    },
    display,
    size,
  );
  if (minimum === null || maximum === null) {
    return { kind: "unavailable" };
  }

  const aboveRoom = originObstacle.top - minimum.y;
  const belowRoom = maximum.y - originObstacle.bottom;
  const sides: readonly CursorCorridorSide[] =
    aboveRoom >= belowRoom
      ? ["above", "below"]
      : ["below", "above"];
  for (const side of sides) {
    const room = side === "above" ? aboveRoom : belowRoom;
    if (room < CURSOR_CORRIDOR_EPSILON) {
      continue;
    }
    const maximumSteps = Math.ceil(room / 0.25);
    const xCandidates = [
      (start.x + target.x) / 2,
      start.x,
      target.x,
      cursor.x - size.width / 2,
      minimum.x,
      maximum.x,
    ]
      .map((x) => Math.min(maximum.x, Math.max(minimum.x, x)))
      .filter(
        (x, index, values) =>
          values.findIndex(
            (candidate) => Math.abs(candidate - x) < 0.25,
          ) === index,
      );
    for (let index = 0; index <= maximumSteps; index += 1) {
      const clearance =
        index === 0
          ? CURSOR_CORRIDOR_EPSILON
          : Math.min(room, index * 0.25);
      const waypointY =
        side === "above"
          ? originObstacle.top - clearance
          : originObstacle.bottom + clearance;
      for (const x of xCandidates) {
        const waypoint = { x, y: waypointY };
        if (
          (side === "above"
            ? waypoint.y <= originObstacle.top
            : waypoint.y >= originObstacle.bottom) &&
          (!startIsClear ||
            segmentClearOfOriginObstacle(
              start,
              waypoint,
              originObstacle,
            )) &&
          segmentClearOfOriginObstacle(waypoint, target, originObstacle)
        ) {
          return { kind: "waypoint", waypoint, side };
        }
      }
    }
  }
  return { kind: "unavailable" };
}

export function overlayOriginClearsCursor(
  origin: Point,
  cursor: Point,
  size: Size,
  gap: number,
): boolean {
  return clearOfCursorOrigin(
    origin,
    cursorOriginObstacle(cursor, size, gap),
  );
}

type CursorCorridorSide = "above" | "below";

type OriginObstacle = Readonly<{
  left: number;
  right: number;
  top: number;
  bottom: number;
}>;

function cursorOriginObstacle(
  cursor: Point,
  size: Size,
  gap: number,
): OriginObstacle {
  return {
    left: cursor.x - gap - size.width,
    right: cursor.x + gap,
    top: cursor.y - gap - size.height,
    bottom: cursor.y + gap,
  };
}

function clearOfCursorOrigin(
  origin: Point,
  obstacle: OriginObstacle,
): boolean {
  return (
    origin.x <= obstacle.left ||
    origin.x >= obstacle.right ||
    origin.y <= obstacle.top ||
    origin.y >= obstacle.bottom
  );
}

function segmentClearOfOriginObstacle(
  start: Point,
  end: Point,
  obstacle: OriginObstacle,
): boolean {
  const inner = {
    left: obstacle.left + CURSOR_CORRIDOR_EPSILON,
    right: obstacle.right - CURSOR_CORRIDOR_EPSILON,
    top: obstacle.top + CURSOR_CORRIDOR_EPSILON,
    bottom: obstacle.bottom - CURSOR_CORRIDOR_EPSILON,
  };
  return !segmentIntersectsRectangle(start, end, inner);
}

function segmentIntersectsRectangle(
  start: Point,
  end: Point,
  rectangle: OriginObstacle,
): boolean {
  let entry = 0;
  let exit = 1;
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const clips: readonly Readonly<[p: number, q: number]>[] = [
    [-deltaX, start.x - rectangle.left],
    [deltaX, rectangle.right - start.x],
    [-deltaY, start.y - rectangle.top],
    [deltaY, rectangle.bottom - start.y],
  ];
  for (const [p, q] of clips) {
    if (Math.abs(p) <= 1e-12) {
      if (q < 0) {
        return false;
      }
      continue;
    }
    const ratio = q / p;
    if (p < 0) {
      if (ratio > exit) {
        return false;
      }
      entry = Math.max(entry, ratio);
    } else {
      if (ratio < entry) {
        return false;
      }
      exit = Math.min(exit, ratio);
    }
  }
  return entry <= exit && exit >= 0 && entry <= 1;
}
