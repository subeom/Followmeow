// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The trial 3D cat: a render job for the model renderer, plus what is drawn in
// 2D around it (contact shadow, clipboard props and the label spot).

import type { ClipboardComedyFrame } from "./clipboard-comedy";
import type { DrawOp, Painting } from "./companion-paint";
import { GROUND_Y, type Rig } from "./companion-motion";
import type { ModelCatAsset } from "./model-cat-asset";
import { boneMatrices, poseModelCat, position, skeletonOf, type Point3 } from "./model-cat-pose";
import { n, oval } from "./paint-common";
import { clipboardProps } from "./paint-photo";

// View-box units per model unit; the cat is about half a unit long.
export const MODEL_CAT_SCALE = 34;
const PITCH = 0.13;
// How far it turns its face towards the viewer when side on.
const GLANCE = 0.3;

export type ModelCatJob = Readonly<{
  model: "cat";
  bones: Float32Array;
  sit: number;
  lick: number;
  // Row-major model-to-view rotation.
  view: readonly number[];
  // Changes when the picture would.
  key: number;
}>;

// Facing right shows the right side; turning passes by facing the viewer.
export function modelCatYaw(facing: number): number {
  const clamped = Math.max(-1, Math.min(1, facing));
  return -GLANCE - ((1 - clamped) / 2) * (Math.PI - 2 * GLANCE);
}

function viewMatrix(yaw: number): number[] {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(PITCH);
  const sp = Math.sin(PITCH);
  // Pitch after yaw: a little from above.
  return [cy, 0, sy, sp * sy, cp, -sp * cy, -cp * sy, sp, cp * cy];
}

export function projectModelCat(view: readonly number[], [x, y, z]: Point3): Readonly<{ x: number; y: number }> {
  return {
    x: 15 + (view[0]! * x + view[1]! * y + view[2]! * z) * MODEL_CAT_SCALE,
    y: GROUND_Y - (view[3]! * x + view[4]! * y + view[5]! * z) * MODEL_CAT_SCALE,
  };
}

// Redraws once something moves by about 1/25 view unit, as the Realistic cat does.
function hash(values: Float32Array, extra: readonly number[]): number {
  let out = 2166136261;
  const mix = (value: number): void => {
    out = Math.imul(out ^ Math.round(value * 25 * MODEL_CAT_SCALE), 16777619);
  };
  values.forEach(mix);
  extra.forEach(mix);
  return out >>> 0;
}

export function paintModelCat(
  asset: ModelCatAsset,
  rig: Rig,
  clipboard: ClipboardComedyFrame | undefined,
  bold: number,
): Painting {
  const { pose, sit, lick } = poseModelCat(asset, rig);
  const bones = boneMatrices(asset, pose);
  const view = viewMatrix(modelCatYaw(rig.facing));
  const { index } = skeletonOf(asset);
  const joint = (name: string): Point3 => position(pose, index.get(name)!);
  const between = (a: string, b: string, lift = 0): Point3 => {
    const p = joint(a);
    const q = joint(b);
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + lift, (p[2] + q[2]) / 2];
  };
  const screen = (point: Point3) => projectModelCat(view, point);

  // A soft contact shadow spanning the paws and hips.
  const under = ["r_toe.L", "r_toe.R", "f_toe.L", "f_toe.R", "spine"].map((name) => screen(joint(name)).x);
  const left = Math.min(...under);
  const right = Math.max(...under);
  const centre = (left + right) / 2;
  const half = Math.max(4, (right - left) / 2 + 1.5);
  const lifted = Math.min(1, Math.max(0, joint("spine")[1] - 0.26) * 8);
  const shadow: DrawOp[] = Array.from({ length: 8 }, (_unused, i) => 1.32 - i * 0.11).map((size) => ({
    kind: "fill",
    path: oval(centre, GROUND_Y + 0.35, half * size * (1 - lifted * 0.3), 0.9 * size),
    color: "#1d140f",
    alpha: 0.042 * (1 - lifted * 0.5),
  }));

  const label = screen(between("belly.C", "spine.002"));
  const props =
    clipboard === undefined
      ? []
      : clipboardProps(
          clipboard,
          {
            mouth: screen(between("nose", "jaw")),
            faceBridge: screen(between("ORG-eye.L", "ORG-eye.R")),
            saddle: screen(between("spine.001", "spine.002", 0.065)),
            facesRight: view[0]! > 0,
            isIdle: rig.moveWeight < 0.5,
            // Its head is small; the drawn cats' props would hide the face.
            size: 0.65,
          },
          bold,
        );
  const raster: ModelCatJob = {
    model: "cat",
    bones,
    sit,
    lick,
    view,
    key: hash(bones, [sit, lick, ...view]),
  };
  return {
    label: { x: Number(n(label.x)), y: Number(n(label.y)) },
    labelSurface: "#fbf6ee",
    labelHalo: "rgba(255,250,243,0.72)",
    labelHaloWidth: 0.85,
    // The body is slim: a smaller label at large sizes, readable when small.
    glyphScale: 0.82 + 0.3 * bold,
    ops: shadow,
    raster,
    overlay: props,
  };
}
