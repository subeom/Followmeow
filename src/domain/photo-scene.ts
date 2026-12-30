// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The realistic style's scene: a 3D model per animal, posed from the same rig
// as the drawn styles, and the camera that looks at it. The ray marcher draws
// it; icons project it flat.

import type { RigSpecies } from "./companion-art";
import { GROUND_Y, type Rig } from "./companion-motion";
import { buildDragon, buildGhost, buildJellyfish, buildRobot } from "./photo-creatures";
import { buildHummingbird, buildOwl, buildPenguin } from "./photo-birds";
import { buildCat } from "./photo-cat";
import { buildAxolotl, buildBunny, buildFox } from "./photo-mammals";
import type { PhotoModel, Vec3 } from "./photo-kit";

export type PhotoScene = PhotoModel &
  Readonly<{
    // Turn about the vertical axis; 0 faces right, pi faces left.
    yaw: number;
  }>;

type Builder = (rig: Rig, tint: string | null, solid?: boolean) => PhotoModel;

const BUILDERS: Readonly<Record<RigSpecies, Builder>> = {
  cat: buildCat,
  fox: buildFox,
  bunny: buildBunny,
  penguin: buildPenguin,
  owl: buildOwl,
  dragon: buildDragon,
  robot: buildRobot,
  ghost: buildGhost,
  jellyfish: buildJellyfish,
  axolotl: buildAxolotl,
  hummingbird: buildHummingbird,
};

// Seen from a little above and a little toward the face.
export const PHOTO_PITCH = 0.12;
export const PHOTO_BASE_YAW = 0.26;
export const PHOTO_PIVOT: Vec3 = [15, GROUND_Y, 0];

export function photoYaw(facing: number): number {
  const turn = (1 - Math.max(-1, Math.min(1, facing))) / 2;
  return PHOTO_BASE_YAW + turn * (Math.PI - 2 * PHOTO_BASE_YAW);
}

// Model to view space: turn about the vertical axis, then tip toward the eye.
export function projectPhoto(point: Vec3, yaw: number): Vec3 {
  const [px, py] = PHOTO_PIVOT;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx = point[0] - px;
  const x = px + dx * c - point[2] * s;
  const z = dx * s + point[2] * c;
  const dy = point[1] - py;
  const cp = Math.cos(PHOTO_PITCH);
  const sp = Math.sin(PHOTO_PITCH);
  return [x, py + dy * cp + z * sp, z * cp - dy * sp];
}

// tint: a chosen coat colour, or null for the animal's natural one; solid: the
// Cat's language coat, that colour without markings.
export function buildPhoto(
  species: RigSpecies,
  rig: Rig,
  tint: string | null,
  solid = false,
): PhotoScene {
  return { ...BUILDERS[species](rig, tint, solid), yaw: photoYaw(rig.facing) };
}
