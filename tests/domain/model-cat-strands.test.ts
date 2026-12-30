import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { EYE_SHAPE, eyeFrames, opening } from "../../src/domain/cat-eyes";
import { stillRig, type Rig } from "../../src/domain/companion-motion";
import { paintCompanion } from "../../src/domain/companion-paint";
import { parseModelCat, useModelCatAsset } from "../../src/domain/model-cat-asset";
import { growFaceStrands, growStrands, onFeature, STRAND_FLOATS } from "../../src/domain/model-cat-strands";
import type { ModelCatJob } from "../../src/domain/paint-model-cat";

const asset = parseModelCat(new Uint8Array(readFileSync("artwork/model-cat/maggie-cat.bin")));
const body = asset.meshes.find((mesh) => mesh.name === "body")!;
const face = { nose: asset.nose, eyes: eyeFrames(asset.eyes, EYE_SHAPE), shape: EYE_SHAPE };
const strands = growStrands(body, asset.joints, asset.furMax, face);
const strand = (s: number) => strands.data.subarray(s * STRAND_FLOATS, (s + 1) * STRAND_FLOATS);
const vertex = (i: number) => [0, 1, 2].map((k) => (body.position[i * 3 + k]! * body.positionScale) / 32767);

// The triangle a root grows from, and where on it.
function triangleOf(p: number[]) {
  const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  for (let t = 0; t < body.indices.length; t += 3) {
    const corners = [0, 1, 2].map((k) => body.indices[t + k]!);
    const [a, b, c] = corners.map(vertex) as [number[], number[], number[]];
    const e1 = b.map((v, k) => v - a[k]!);
    const e2 = c.map((v, k) => v - a[k]!);
    const d = p.map((v, k) => v - a[k]!);
    const den = dot(e1, e1) * dot(e2, e2) - dot(e1, e2) ** 2;
    const v = (dot(e2, e2) * dot(d, e1) - dot(e1, e2) * dot(d, e2)) / den;
    const w = (dot(e1, e1) * dot(d, e2) - dot(e1, e2) * dot(d, e1)) / den;
    if (!(v >= -1e-3 && w >= -1e-3 && v + w <= 1.001)) continue;
    if (Math.hypot(...d.map((x, k) => x - v * e1[k]! - w * e2[k]!)) < 1e-5) return { corners, bary: [1 - v - w, v, w] };
  }
  throw new Error("root off the skin");
}

// Skins a bind point as the renderer does.
function pose(job: ModelCatJob, p: number[], joints: ArrayLike<number>, weights: number[]): number[] {
  const out = [0, 0, 0];
  weights.forEach((weight, k) => {
    const o = joints[k]! * 12;
    for (let row = 0; row < 3; row += 1) {
      const [x, y, z, t] = job.bones.subarray(o + row * 4, o + row * 4 + 4);
      out[row]! += weight * (x! * p[0]! + y! * p[1]! + z! * p[2]! + t!);
    }
  });
  return out;
}

describe("the 3D cat's long coat", () => {
  afterEach(() => useModelCatAsset(null));

  it("grows over the whole body, short on the face and long on the ruff, belly and plume", () => {
    const regions: Record<string, (x: number, y: number) => boolean> = {
      back: (x, y) => x > -0.2 && x < 0.15 && y > 0.25,
      belly: (x, y) => x > -0.1 && x < 0.1 && y > 0.1 && y < 0.17,
      chest: (x, y) => x > 0.15 && x < 0.25 && y > 0.12 && y < 0.22,
      face: (x, y) => x > 0.31 && y > 0.2,
      legs: (_x, y) => y > 0.03 && y < 0.1,
      paws: (_x, y) => y < 0.025,
      tail: (x) => x < -0.3,
    };
    const length: Record<string, number> = {};
    for (const [name, inside] of Object.entries(regions)) {
      const found: number[] = [];
      for (let s = 0; s < strands.count; s += 1) {
        const d = strand(s);
        if (inside(d[0]!, d[1]!)) found.push(d[23]!);
      }
      expect(found.length, name).toBeGreaterThan(50);
      length[name] = found.reduce((sum, v) => sum + v, 0) / found.length;
    }
    expect(length.face).toBeLessThan(0.012);
    expect(length.chest).toBeGreaterThan(3 * length.face!);
    expect(length.belly).toBeGreaterThan(0.05);
    expect(length.tail).toBeGreaterThan(0.07);
  });

  it("covers the face in short hair that lengthens from the muzzle outward, with hair on the ears", () => {
    const hairs = growFaceStrands(body, asset.joints, face);
    const roots: { p: number[]; flow: number[]; length: number }[] = [];
    for (let s = 0; s < hairs.count; s += 1) {
      const d = hairs.data.subarray(s * STRAND_FLOATS, (s + 1) * STRAND_FLOATS);
      roots.push({ p: [d[0]!, d[1]!, d[2]!], flow: [d[17]!, d[18]!, d[19]!], length: d[23]! });
    }
    const mean = (pick: (x: number, y: number, z: number) => boolean) => {
      const found = roots.filter(({ p }) => pick(p[0]!, p[1]!, p[2]!));
      expect(found.length).toBeGreaterThan(100);
      return found.reduce((sum, r) => sum + r.length, 0) / found.length;
    };
    const muzzle = mean((x, y) => x > 0.325 && y < 0.252);
    const forehead = mean((x, y) => x > 0.28 && y > 0.285 && y < 0.3);
    const cheek = mean((x, y, z) => x > 0.25 && y < 0.262 && Math.abs(z) > 0.035);
    expect(muzzle).toBeGreaterThan(0.002);
    expect(forehead).toBeGreaterThan(1.3 * muzzle);
    expect(cheek).toBeGreaterThan(forehead);
    // Hair in and around both ears.
    expect(roots.filter(({ p, length }) => p[1]! > 0.305 && length > 0).length).toBeGreaterThan(600);
    for (const { p, flow, length } of roots) {
      if (length === 0) continue;
      for (const t of [0, 0.5, 1]) {
        expect(onFeature(p.map((v, k) => v + flow[k]! * length * t), face)).toBe(false);
      }
    }
  });

  it("leaves the eyes, nose and mouth clear", () => {
    const [nx, ny, nz] = asset.nose;
    let near = 0;
    for (let s = 0; s < strands.count; s += 1) {
      const d = strand(s);
      const eye = Math.min(...face.eyes.map((frame) => opening([d[0]!, d[1]!, d[2]!], frame, face.shape)));
      const mouth = Math.hypot(d[0]! - nx, d[1]! - (ny - 0.004), d[2]! - nz);
      if (eye >= 0.15 && mouth >= 0.006) continue;
      near += 1;
      expect(d[23]!).toBeLessThan(0.002);
    }
    expect(near).toBeGreaterThan(20);
  });

  it("keeps every root on the skin as the joints move", () => {
    useModelCatAsset(asset);
    const rigs: Rig[] = [stillRig("cat", "walk", 180), stillRig("cat", "run", 200), { ...stillRig("cat", "idle", 4000), sit: 1 }];
    const jobs = rigs.map((rig) => paintCompanion({ species: "cat", artStyle: "model", rig }).raster as ModelCatJob);
    for (let s = 0; s < strands.count; s += 200) {
      const d = strand(s);
      const { corners, bary } = triangleOf([d[0]!, d[1]!, d[2]!]);
      for (const job of jobs) {
        const moved = (p: number[], morph: number[], lick: number) => {
          const amount = job.sit * (1 - lick * (1 - job.lick));
          return p.map((v, k) => v + morph[k]! * amount);
        };
        const root = pose(
          job,
          moved([d[0]!, d[1]!, d[2]!], [d[12]!, d[13]!, d[14]!], d[15]!),
          strands.joints.subarray(s * 4, s * 4 + 4),
          [d[8]!, d[9]!, d[10]!, d[11]!],
        );
        const skin = corners.map((i) =>
          pose(
            job,
            moved(vertex(i), [0, 1, 2].map((k) => (body.morph[i * 3 + k]! * body.morphScale) / 32767), body.lick[i]! / 255),
            body.joints.subarray(i * 4, i * 4 + 4),
            [0, 1, 2, 3].map((k) => body.weights[i * 4 + k]! / 255),
          ),
        );
        const surface = [0, 1, 2].map((k) => skin.reduce((sum, p, c) => sum + bary[c]! * p[k]!, 0));
        // Half a percent of the body's length, about a pixel at the largest size.
        expect(Math.hypot(...root.map((v, k) => v - surface[k]!))).toBeLessThan(0.005);
      }
    }
  });
});
