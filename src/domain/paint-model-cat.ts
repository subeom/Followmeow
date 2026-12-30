// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The 3D cat: a render job for the model renderer, plus what is drawn in
// 2D around it (contact shadow, clipboard props and the label spot).

import type { ClipboardComedyFrame } from "./clipboard-comedy";
import { LONG_WHITE } from "./companion-art";
import type { DrawOp, Painting } from "./companion-paint";
import { GROUND_Y, type Rig } from "./companion-motion";
import { blockOps, labelFootprint, type LabelCells, type LabelRegion } from "./label-fit";
import type { ModelCatAsset, ModelMesh } from "./model-cat-asset";
import { boneMatrices, eyesOpen, poseModelCat, position, skeletonOf, type Point3 } from "./model-cat-pose";
import { n, oval } from "./paint-common";
import { clipboardProps } from "./paint-photo";

// View-box units per model unit; the cat is about half a unit long.
export const MODEL_CAT_SCALE = 34;
const PITCH = 0.13;
// How far it turns its face towards the viewer when side on.
const GLANCE = 0.3;
const HALO_WIDTH = 0.85;

export type ModelCatJob = Readonly<{
  model: "cat";
  bones: Float32Array;
  sit: number;
  lick: number;
  // Row-major model-to-view rotation.
  view: readonly number[];
  // The coat's lag trail (8 x 3) and the plume's own trailing (3).
  fur: Float32Array;
  // How strongly the white coat is shaded; more when drawn small.
  shade: number;
  // How open the eyes are: 1 relaxed, 0 closed, over 1 wide.
  eyes: number;
  // The coat's colour over white, channel by channel; 1 keeps it white.
  dye: readonly [number, number, number];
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

// The trunk's joints, and the upper legs and neck that run into it; the head,
// lower legs and tail hang from others.
const TRUNK_JOINTS = /^(spine(\.00[123])?|belly\.C|Breast\.C|pelvis\.|shoulder\.)/;
const JOINED_JOINTS = /^((thigh|upper_arm)\.|spine\.00[45]$)/;
// The meshes that can cover the trunk; the fur around them is not solid.
const COVERING = ["body", "ears", "whiskers", "tongue"];

// What a vertex belongs to.
const OTHER = 0;
const TRUNK = 1;
const JOINED = 2;

type Surface = Readonly<{ mesh: ModelMesh; part: Uint8Array; points: Float32Array }>;

// Which part each vertex belongs to, and room for its position, per asset.
const surfaces = new WeakMap<ModelCatAsset, readonly Surface[]>();

function surfacesOf(asset: ModelCatAsset): readonly Surface[] {
  let found = surfaces.get(asset);
  if (found === undefined) {
    const jointPart = asset.joints.map((name) =>
      TRUNK_JOINTS.test(name) ? TRUNK : JOINED_JOINTS.test(name) ? JOINED : OTHER,
    );
    found = asset.meshes
      .filter((mesh) => COVERING.includes(mesh.name))
      .map((mesh) => {
        const part = new Uint8Array(mesh.vertexCount);
        for (let i = 0; i < mesh.vertexCount; i += 1) {
          let dominant = 0;
          for (let k = 1; k < 4; k += 1) {
            if (mesh.weights[i * 4 + k]! > mesh.weights[i * 4 + dominant]!) dominant = k;
          }
          part[i] = jointPart[mesh.joints[i * 4 + dominant]!]!;
        }
        return { mesh, part, points: new Float32Array(mesh.vertexCount * 3) };
      });
    surfaces.set(asset, found);
  }
  return found;
}

// Skins a mesh as the renderer does, into cell coordinates and depth.
function skin(surface: Surface, job: ModelCatJob, cells: LabelCells): void {
  const { mesh, points } = surface;
  const { bones, view } = job;
  const toScreen = MODEL_CAT_SCALE / cells.size;
  const left = (15 - cells.x0) / cells.size - 0.5;
  const top = (GROUND_Y - cells.y0) / cells.size - 0.5;
  for (let i = 0; i < mesh.vertexCount; i += 1) {
    const morph = job.sit * (1 - (mesh.lick[i]! / 255) * (1 - job.lick)) * (mesh.morphScale / 32767);
    const rx = mesh.position[i * 3]! * (mesh.positionScale / 32767) + mesh.morph[i * 3]! * morph;
    const ry = mesh.position[i * 3 + 1]! * (mesh.positionScale / 32767) + mesh.morph[i * 3 + 1]! * morph;
    const rz = mesh.position[i * 3 + 2]! * (mesh.positionScale / 32767) + mesh.morph[i * 3 + 2]! * morph;
    let px = 0;
    let py = 0;
    let pz = 0;
    for (let k = 0; k < 4; k += 1) {
      const weight = mesh.weights[i * 4 + k]! / 255;
      if (weight === 0) continue;
      const o = mesh.joints[i * 4 + k]! * 12;
      px += weight * (bones[o]! * rx + bones[o + 1]! * ry + bones[o + 2]! * rz + bones[o + 3]!);
      py += weight * (bones[o + 4]! * rx + bones[o + 5]! * ry + bones[o + 6]! * rz + bones[o + 7]!);
      pz += weight * (bones[o + 8]! * rx + bones[o + 9]! * ry + bones[o + 10]! * rz + bones[o + 11]!);
    }
    points[i * 3] = left + (view[0]! * px + view[1]! * py + view[2]! * pz) * toScreen;
    points[i * 3 + 1] = top - (view[3]! * px + view[4]! * py + view[5]! * pz) * toScreen;
    points[i * 3 + 2] = view[6]! * px + view[7]! * py + view[8]! * pz;
  }
}

type Raster = Readonly<{ depth: Float32Array; nearest: Uint8Array; trunk: Uint8Array }>;

// Records which part shows in each cell, and where the trunk is at all.
function rasterize(surface: Surface, cells: LabelCells, raster: Raster): void {
  const { points, part } = surface;
  const index = surface.mesh.indices;
  const { cols, rows } = cells;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!;
    const b = index[t + 1]!;
    const c = index[t + 2]!;
    const ax = points[a * 3]!;
    const ay = points[a * 3 + 1]!;
    const bx = points[b * 3]!;
    const by = points[b * 3 + 1]!;
    const cx = points[c * 3]!;
    const cy = points[c * 3 + 1]!;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.001));
    const x1 = Math.min(cols - 1, Math.floor(Math.max(ax, bx, cx) + 0.001));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.001));
    const y1 = Math.min(rows - 1, Math.floor(Math.max(ay, by, cy) + 0.001));
    if (x1 < x0 || y1 < y0) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const kinds = [part[a]!, part[b]!, part[c]!];
    const kind =
      kinds.filter((k) => k === TRUNK).length >= 2 ? TRUNK : kinds.filter((k) => k !== OTHER).length >= 2 ? JOINED : OTHER;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        const w = 1 - u - v;
        if (u < -0.001 || v < -0.001 || w < -0.001) continue;
        const z = u * points[a * 3 + 2]! + v * points[b * 3 + 2]! + w * points[c * 3 + 2]!;
        const at = y * cols + x;
        if (kind === TRUNK) raster.trunk[at] = 1;
        if (z > raster.depth[at]!) {
          raster.depth[at] = z;
          raster.nearest[at] = kind;
        }
      }
    }
  }
}

// The trunk as it shows, clear of the head, lower legs, tail and clipboard
// props.
export function modelCatRegion(
  asset: ModelCatAsset,
  job: ModelCatJob,
  props: readonly DrawOp[],
): LabelRegion {
  return (cells) => {
    const size = cells.cols * cells.rows;
    const raster = {
      depth: new Float32Array(size).fill(-Infinity),
      nearest: new Uint8Array(size),
      trunk: new Uint8Array(size),
    };
    for (const surface of surfacesOf(asset)) {
      skin(surface, job, cells);
      rasterize(surface, cells, raster);
    }
    for (let at = 0; at < size; at += 1) {
      if (raster.trunk[at] === 1 && raster.nearest[at] !== OTHER) cells.blocked[at] = 0;
    }
    blockOps(cells, props);
  };
}

export function paintModelCat(
  asset: ModelCatAsset,
  rig: Rig,
  clipboard: ClipboardComedyFrame | undefined,
  bold: number,
  coat: string | null = null,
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
  const fur = Float32Array.from([...rig.fur.trail.flat(), ...rig.fur.tail]);
  const eyes = eyesOpen(rig);
  const dye = [1, 3, 5].map((i) =>
    coat === null ? 1 : Number.parseInt(coat.slice(i, i + 2), 16) / Number.parseInt(LONG_WHITE.slice(i, i + 2), 16),
  ) as [number, number, number];
  const raster: ModelCatJob = {
    model: "cat",
    bones,
    sit,
    lick,
    view,
    fur,
    shade: 0.35 + 0.65 * bold,
    eyes,
    dye,
    key: hash(bones, [sit, lick, eyes, ...view, ...dye]),
  };
  const glyphScale = 0.82 + 0.3 * bold;
  return {
    label: { x: Number(n(label.x)), y: Number(n(label.y)) },
    labelSurface: "#fbf6ee",
    labelHalo: "rgba(255,250,243,0.72)",
    labelHaloWidth: HALO_WIDTH,
    // The body is slim: a smaller label at large sizes, readable when small.
    glyphScale,
    // Head-on there is no room below the head; better none than a speck above.
    labelMinScale: 0.34,
    labelRegion: modelCatRegion(asset, raster, props),
    labelFootprint: labelFootprint(glyphScale, HALO_WIDTH / 2),
    ops: shadow,
    backdrop: shadow.length,
    raster,
    overlay: props,
  };
}
