// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Shared GLB reader for the model-cat preprocessing scripts.
import { readFileSync } from "node:fs";

export function readGlb(path) {
  const data = readFileSync(path);
  const jsonLength = data.readUInt32LE(12);
  const gltf = JSON.parse(data.subarray(20, 20 + jsonLength).toString("utf8"));
  const binary = data.subarray(20 + jsonLength + 8);
  const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const READ = { 5126: ["readFloatLE", 4], 5123: ["readUInt16LE", 2], 5121: ["readUInt8", 1], 5125: ["readUInt32LE", 4] };
  const accessor = (index) => {
    const a = gltf.accessors[index];
    const view = gltf.bufferViews[a.bufferView];
    const [read, size] = READ[a.componentType];
    const k = WIDTH[a.type];
    const stride = view.byteStride ?? size * k;
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float64Array(a.count * k);
    for (let i = 0; i < a.count; i += 1) {
      for (let c = 0; c < k; c += 1) out[i * k + c] = binary[read](start + i * stride + c * size);
    }
    return { array: out, count: a.count, width: k, at: (i) => Array.from(out.subarray(i * k, i * k + k)) };
  };
  const view = (index) => {
    const v = gltf.bufferViews[index];
    return binary.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  };
  const parent = new Map();
  gltf.nodes.forEach((node, i) => (node.children ?? []).forEach((c) => parent.set(c, i)));
  return { gltf, binary, accessor, view, parent };
}

// Column-major 4x4 helpers.
export const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1)
    for (let r = 0; r < 4; r += 1)
      for (let k = 0; k < 4; k += 1) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
export function compose(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const m = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0], t[1], t[2], 1,
  ];
  for (let c = 0; c < 3; c += 1) for (let r = 0; r < 3; r += 1) m[c * 4 + r] *= s[c];
  return m;
}
export const apply = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export function worldMatrix(gltf, parent, index, cache = new Map()) {
  if (cache.has(index)) return cache.get(index);
  const node = gltf.nodes[index];
  const local = node.matrix ?? compose(node.translation, node.rotation, node.scale);
  const up = parent.get(index);
  const world = up === undefined ? local : multiply(worldMatrix(gltf, parent, up, cache), local);
  cache.set(index, world);
  return world;
}
