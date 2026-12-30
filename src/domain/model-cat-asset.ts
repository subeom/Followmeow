// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The 3D cat: the packed form of "Cat named Maggie" by ChamberSu1996
// (CC BY 4.0, see artwork/source/maggie-cat/NOTICE.md), built by
// artwork/model-cat/tools/build-model-cat.mjs.

// Per joint: rotation quaternion, posed position of its head, and symmetric
// stretch (xx yy zz xy xz yz).
export const POSE_STRIDE = 13;
export type Pose = Float32Array;

export type ModelMesh = Readonly<{
  name: string;
  texture?: string;
  color?: readonly [number, number, number];
  vertexCount: number;
  positionScale: number;
  morphScale: number;
  position: Int16Array;
  normal: Int8Array;
  uv: Float32Array;
  joints: Uint8Array;
  weights: Uint8Array;
  // Sitting-pose correction in bind space, and how much of it is paw-licking.
  morph: Int16Array;
  lick: Uint8Array;
  // Per vertex, over furMax: how long its fur is, or how far a loose tip bends.
  fur: Uint8Array;
  // Per vertex: which way the hair lies.
  flow: Int8Array;
  indices: Uint16Array;
}>;

export type ModelCatAsset = Readonly<{
  joints: readonly string[];
  parents: readonly number[];
  heads: Float32Array;
  walk: Readonly<{ stride: number; duty: number; seconds: number; frames: number; data: Float32Array }>;
  sit: Pose;
  lick: Pose;
  raisedSide: "L" | "R";
  // The longest fur, in model units.
  furMax: number;
  // In the rest pose: the nose tip, and each eyeball as a sphere [x, y, z, r].
  nose: readonly [number, number, number];
  eyes: readonly (readonly [number, number, number, number])[];
  meshes: readonly ModelMesh[];
  textures: Readonly<Record<string, Uint8Array>>;
}>;

type Chunk = Readonly<{ offset: number; length: number }>;

type PackedMesh = Readonly<
  Record<"position" | "normal" | "uv" | "joints" | "weights" | "morph" | "lick" | "fur" | "flow" | "indices", Chunk>
>;

export function parseModelCat(bytes: Uint8Array): ModelCatAsset {
  // Typed array views need the data on its own, aligned buffer.
  const data = bytes.byteOffset === 0 ? bytes : bytes.slice();
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const length = view.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + length)));
  const base = 4 + length + ((4 - ((4 + length) % 4)) % 4);
  const at = (chunk: Chunk): [ArrayBuffer, number, number] => [
    data.buffer as ArrayBuffer,
    data.byteOffset + base + chunk.offset,
    chunk.length,
  ];
  const f32 = (chunk: Chunk) => new Float32Array(...at(chunk));
  const i16 = (chunk: Chunk) => new Int16Array(...at(chunk));
  const u16 = (chunk: Chunk) => new Uint16Array(...at(chunk));
  const u8 = (chunk: Chunk) => new Uint8Array(...at(chunk));
  const i8 = (chunk: Chunk) => new Int8Array(...at(chunk));
  return Object.freeze({
    joints: header.joints,
    parents: header.parents,
    heads: f32(header.heads),
    walk: { ...header.walk, data: f32(header.walk.data) },
    sit: f32(header.sit),
    lick: f32(header.lick),
    raisedSide: header.raisedSide,
    furMax: header.furMax,
    nose: header.nose,
    eyes: header.eyes,
    meshes: header.meshes.map((mesh: PackedMesh) => ({
      ...mesh,
      position: i16(mesh.position),
      normal: i8(mesh.normal),
      uv: f32(mesh.uv),
      joints: u8(mesh.joints),
      weights: u8(mesh.weights),
      morph: i16(mesh.morph),
      lick: u8(mesh.lick),
      fur: u8(mesh.fur),
      flow: i8(mesh.flow),
      indices: u16(mesh.indices),
    })),
    textures: Object.fromEntries(
      Object.entries(header.textures as Record<string, Chunk>).map(([name, chunk]) => [name, u8(chunk)]),
    ),
  });
}

// The overlay loads the asset on demand; painting falls back until it is here.
let loaded: ModelCatAsset | null = null;

export function useModelCatAsset(asset: ModelCatAsset | null): void {
  loaded = asset;
}

export function modelCatAsset(): ModelCatAsset | null {
  return loaded;
}
