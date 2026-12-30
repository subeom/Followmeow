// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The seated idle path coordinates are derived from Deskflow v2.0.32, commit
// 6755739860769c57861d2ac964dff03d340056d4. See
// artwork/source/deskflow-v2.0.32/NOTICE.md. The walk and gallop are
// Followmeow's own skeleton drawings (cat-gait.ts).

import { catGaitArtwork } from "./cat-gait";

export type CatPathCommand =
  | Readonly<{ type: "move"; x: number; y: number }>
  | Readonly<{ type: "line"; x: number; y: number }>
  | Readonly<{
      type: "cubic";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }>
  | Readonly<{ type: "close" }>;

export type CatRect = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
}>;

export type CatArtwork = Readonly<{
  near: readonly CatPathCommand[];
  far: readonly CatPathCommand[];
  // The trunk alone, where the 한/A label goes, and what of the rest is drawn
  // over it: the head, and a paw tucked under the belly.
  torso: readonly CatPathCommand[];
  cover: readonly CatPathCommand[];
  silhouetteBounds: CatRect;
  languageBounds: CatRect;
  // Drawn poses also carry their muscle lines and where their parts are.
  drawn?: Readonly<{
    detail: readonly CatPathCommand[];
    // `near` without its tail, for drawing a live one.
    bodyNear: readonly CatPathCommand[];
    headBounds: CatRect;
    torsoBounds: CatRect;
    frontPawBounds: CatRect;
    rearPawBounds: CatRect;
  }>;
}>;

const kCatIdleRearNearCommands = Object.freeze([
  Object.freeze({ type: "move", x: 10, y: 5.3 }),
  Object.freeze({ type: "cubic", x1: 8.5, y1: 4.4, x2: 4.2, y2: 4.3, x: 3.3, y: 6.3 }),
  Object.freeze({ type: "cubic", x1: 2.7, y1: 7.3, x2: 3.2, y2: 8.2, x: 3.8, y: 7.9 }),
  Object.freeze({ type: "cubic", x1: 4.4, y1: 7.4, x2: 4.4, y2: 6.7, x: 5.8, y: 6.1 }),
  Object.freeze({ type: "cubic", x1: 7, y1: 5.6, x2: 8.7, y2: 5.4, x: 10, y: 5.3 }),
  Object.freeze({ type: "close" }),
  Object.freeze({ type: "move", x: 11, y: 5 }),
  Object.freeze({ type: "cubic", x1: 8.8, y1: 4.5, x2: 7.5, y2: 6, x: 7.8, y: 8.6 }),
  Object.freeze({ type: "cubic", x1: 8, y1: 10.6, x2: 9.2, y2: 12.5, x: 10.2, y: 14.2 }),
  Object.freeze({ type: "cubic", x1: 9.8, y1: 15.5, x2: 10, y2: 17.2, x: 11, y: 18 }),
  Object.freeze({ type: "cubic", x1: 10.4, y1: 18.8, x2: 10.2, y2: 20.8, x: 11.5, y: 21 }),
  Object.freeze({ type: "cubic", x1: 12.3, y1: 21.2, x2: 13.1, y2: 19.9, x: 14, y: 19.6 }),
  Object.freeze({ type: "cubic", x1: 14.8, y1: 19.3, x2: 15.5, y2: 19.3, x: 16.3, y: 19.6 }),
  Object.freeze({ type: "cubic", x1: 17.2, y1: 19.9, x2: 18, y2: 21.2, x: 18.8, y: 21 }),
  Object.freeze({ type: "cubic", x1: 20, y1: 20.8, x2: 19.8, y2: 18.8, x: 19.2, y: 18 }),
  Object.freeze({ type: "cubic", x1: 20.2, y1: 17.2, x2: 20.5, y2: 15.5, x: 20.1, y: 14.2 }),
  Object.freeze({ type: "cubic", x1: 21.1, y1: 12.5, x2: 22.1, y2: 10.6, x: 22.2, y: 8.6 }),
  Object.freeze({ type: "cubic", x1: 22.5, y1: 6, x2: 21.2, y2: 4.5, x: 19, y: 5 }),
  Object.freeze({ type: "cubic", x1: 17.8, y1: 4.1, x2: 16.7, y2: 4.3, x: 15.2, y: 5.1 }),
  Object.freeze({ type: "cubic", x1: 13.7, y1: 4.2, x2: 12.4, y2: 4.2, x: 11, y: 5 }),
  Object.freeze({ type: "close" }),
  Object.freeze({ type: "move", x: 11, y: 5.1 }),
  Object.freeze({ type: "cubic", x1: 10.2, y1: 4.4, x2: 10.8, y2: 4, x: 11.7, y: 4.1 }),
  Object.freeze({ type: "cubic", x1: 13.2, y1: 4, x2: 13.5, y2: 4.7, x: 12.4, y: 5.2 }),
  Object.freeze({ type: "close" }),
  Object.freeze({ type: "move", x: 18.2, y: 5.1 }),
  Object.freeze({ type: "cubic", x1: 17.3, y1: 4.3, x2: 18, y2: 3.8, x: 19.2, y: 3.9 }),
  Object.freeze({ type: "cubic", x1: 20.4, y1: 4, x2: 20.8, y2: 4.7, x: 19.6, y: 5.2 }),
  Object.freeze({ type: "close" }),
] as const);

const kCatIdleRearFarCommands = Object.freeze([
  Object.freeze({ type: "move", x: 11, y: 5.3 }),
  Object.freeze({ type: "cubic", x1: 9.9, y1: 4.4, x2: 10.5, y2: 3.6, x: 12.1, y: 3.8 }),
  Object.freeze({ type: "cubic", x1: 13.7, y1: 4, x2: 14, y2: 4.8, x: 12.6, y: 5.3 }),
  Object.freeze({ type: "close" }),
  Object.freeze({ type: "move", x: 18.2, y: 5.3 }),
  Object.freeze({ type: "cubic", x1: 17.2, y1: 4.3, x2: 17.8, y2: 3.6, x: 19.4, y: 3.8 }),
  Object.freeze({ type: "cubic", x1: 21, y1: 4, x2: 21.3, y2: 4.8, x: 19.9, y: 5.3 }),
  Object.freeze({ type: "close" }),
] as const);

// The rear view's tail and paws overlap the bottom of the body, outlined.
const [kCatIdleRearTail = [], , ...kCatIdleRearPaws] = kCatIdleRearNearCommands.reduce<CatPathCommand[][]>(
  (paths, command) => {
    if (command.type === "move") paths.push([]);
    paths.at(-1)?.push(command);
    return paths;
  },
  [],
);

// The rear view's trunk: the body below the neck line, inside the outline above.
const kCatIdleRearTorsoCommands = Object.freeze([
  Object.freeze({ type: "move", x: 11, y: 5 }),
  Object.freeze({ type: "cubic", x1: 8.8, y1: 4.5, x2: 7.5, y2: 6, x: 7.8, y: 8.6 }),
  Object.freeze({ type: "cubic", x1: 8, y1: 10.6, x2: 9.2, y2: 12.5, x: 10.2, y: 14.2 }),
  Object.freeze({ type: "line", x: 20.1, y: 14.2 }),
  Object.freeze({ type: "cubic", x1: 21.1, y1: 12.5, x2: 22.1, y2: 10.6, x: 22.2, y: 8.6 }),
  Object.freeze({ type: "cubic", x1: 22.5, y1: 6, x2: 21.2, y2: 4.5, x: 19, y: 5 }),
  Object.freeze({ type: "cubic", x1: 17.8, y1: 4.1, x2: 16.7, y2: 4.3, x: 15.2, y: 5.1 }),
  Object.freeze({ type: "cubic", x1: 13.7, y1: 4.2, x2: 12.4, y2: 4.2, x: 11, y: 5 }),
  Object.freeze({ type: "close" }),
] as const);

function artwork(
  near: readonly CatPathCommand[],
  far: readonly CatPathCommand[],
  torso: readonly CatPathCommand[],
  silhouetteBounds: CatRect,
  languageBounds: CatRect,
): CatArtwork {
  return Object.freeze({
    near,
    far,
    torso,
    cover: [...kCatIdleRearTail, ...kCatIdleRearPaws.flat()],
    silhouetteBounds: Object.freeze(silhouetteBounds),
    languageBounds: Object.freeze(languageBounds),
  });
}

const idleArtwork = artwork(
  kCatIdleRearNearCommands,
  kCatIdleRearFarCommands,
  kCatIdleRearTorsoCommands,
  { x: 2.7, y: 3.8, width: 19.8, height: 17.4 },
  { x: 10.5, y: 7, width: 9, height: 8 },
);

export const CAT_ARTWORK = Object.freeze({
  idleRise: idleArtwork,
  idleNeutral: idleArtwork,
  idleFall: idleArtwork,
  walkReach: catGaitArtwork("walk", 0),
  walkPass: catGaitArtwork("walk", 1 / 3),
  walkPush: catGaitArtwork("walk", 2 / 3),
  runCoil: catGaitArtwork("run", 0),
  runAir: catGaitArtwork("run", 1 / 3),
  runLand: catGaitArtwork("run", 2 / 3),
});

export type CatArtworkName = keyof typeof CAT_ARTWORK;

export const CAT_BODY_COLORS = Object.freeze({
  korean: "#F2F3F5",
  latin: "#A8BAC7",
  edge: "#44505F",
});

export function catPathData(
  commands: readonly CatPathCommand[],
): string {
  return commands
    .map((command) => {
      switch (command.type) {
        case "move":
          return `M ${command.x} ${command.y}`;
        case "line":
          return `L ${command.x} ${command.y}`;
        case "cubic":
          return `C ${command.x1} ${command.y1} ${command.x2} ${command.y2} ${command.x} ${command.y}`;
        case "close":
          return "Z";
      }
    })
    .join(" ");
}
