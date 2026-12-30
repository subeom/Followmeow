import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { EYE_SHAPE, eyeFrames } from "../../src/domain/cat-eyes";
import { stillRig, type Rig } from "../../src/domain/companion-motion";
import { buildScene } from "../../src/domain/companion-species";
import { buildTurnScene } from "../../src/domain/companion-turn";
import { parseModelCat, useModelCatAsset } from "../../src/domain/model-cat-asset";
import { poseModelCat, position, skeletonOf, TAIL } from "../../src/domain/model-cat-pose";
import { growFaceStrands, STRAND_FLOATS } from "../../src/domain/model-cat-strands";
import { buildCat } from "../../src/domain/photo-cat";
import { projectPhoto, photoYaw } from "../../src/domain/photo-scene";
import { STILL_TAIL, TAIL_NODES } from "../../src/domain/tail-motion";

const asset = parseModelCat(new Uint8Array(readFileSync("artwork/model-cat/maggie-cat.bin")));
const { index } = skeletonOf(asset);

const stand: Rig = { ...stillRig("cat", "idle", 0), sit: 0 };
// The tail swung up and to the side, as after a hard stop in a turn.
const swung: Rig = {
  ...stand,
  tail: { lift: new Array(TAIL_NODES).fill(0.4), swing: new Array(TAIL_NODES).fill(0.4) },
};

// The tail's drawn points, base to tip, in each look.
const painted = (rig: Rig) => {
  const tail = buildScene("cat", rig).parts.find((part) => part.kind === "solid" && part.form === "limb" && part.joints?.length === 7);
  return (tail as Extract<typeof tail, { kind: "solid" }>).joints!;
};
const photo = (rig: Rig) => {
  const cones = buildCat(rig, null).prims.filter((prim) => prim.marks === 3);
  return [cones[0]!.a, ...cones.map((prim) => prim.b)];
};
const model = (rig: Rig) => {
  const { pose } = poseModelCat(asset, rig);
  return TAIL.map((name) => position(pose, index.get(name)!));
};

describe("cat tails", () => {
  afterEach(() => useModelCatAsset(null));

  it("lag and sway in every look, side on, turning and head-on", () => {
    expect(painted(swung).at(-1)).not.toEqual(painted(stand).at(-1));
    expect(photo(swung).at(-1)).not.toEqual(photo(stand).at(-1));
    expect(model(swung).at(-1)).not.toEqual(model(stand).at(-1));
    const turn = (rig: Rig) => buildTurnScene("cat", { ...rig, facing: 0 }, Math.PI / 2).tail;
    expect(turn(swung)).not.toEqual(turn(stand));
    expect(stand.tail).toBe(STILL_TAIL);
  });

  it("curve out to the side head-on instead of standing like a rod", () => {
    // How far the tail strays sideways from its base, head-on.
    const spread = (xs: number[]) => Math.max(...xs.map((x) => Math.abs(x - xs[0]!)));
    const front = { ...stand, facing: 0 };
    expect(spread(photo(front).map((p) => projectPhoto(p, photoYaw(0))[0]))).toBeGreaterThan(3);
    // Model units; its view turns z across the screen head-on.
    expect(spread(model(front).map((p) => p[2]))).toBeGreaterThan(0.04);
  });

  it("curl over at the tip when standing", () => {
    for (const points of [photo(stand), model(stand).map((p) => [p[0], -p[1]])]) {
      // The first segment leaves backwards; the last comes back over.
      expect(points[1]![0]!).toBeLessThan(points[0]![0]!);
      expect(points.at(-1)![0]!).toBeGreaterThan(points.at(-2)![0]!);
    }
  });

  it("wrap the seated 3D plume forward round the viewer's side", () => {
    for (const facing of [1, -1]) {
      const tail = model({ ...stand, sit: 1, facing });
      const [base, tip] = [tail[0]!, tail.at(-1)!];
      expect(tip[0] - base[0]).toBeGreaterThan(0.12);
      // Facing right shows its +z side, facing left the other.
      expect((tip[2] - base[2]) * facing).toBeGreaterThan(0.04);
    }
  });

  it("grow a long plume, ruff, britches and lynx tips on the Realistic and 3D cats", () => {
    const prims = buildCat(stand, null).prims;
    const fur = prims.filter((prim) => (prim.fur ?? 0) > 0.8);
    // Plume (seven cones), ruff bib, two chops and two britches.
    expect(fur.length).toBeGreaterThanOrEqual(12);
    // Two tufts above the ear tips, black on a coloured coat.
    expect(buildCat(stand, "#b96a33").prims.filter((prim) => prim.slot === 4 && prim.fur !== undefined)).toHaveLength(2);
    const body = asset.meshes.find((mesh) => mesh.name === "body")!;
    const lengthAt = (pick: (x: number, y: number) => boolean): number => {
      const found: number[] = [];
      for (let i = 0; i < body.vertexCount; i += 1) {
        const [x, y] = [0, 1].map((k) => (body.position[i * 3 + k]! * body.positionScale) / 32767);
        if (pick(x!, y!)) found.push((body.fur[i]! / 255) * asset.furMax);
      }
      return found.reduce((sum, v) => sum + v, 0) / found.length;
    };
    const tail = lengthAt((x) => x < -0.25);
    const face = lengthAt((x) => x > 0.33);
    const paws = lengthAt((_x, y) => y < 0.02);
    expect(tail).toBeGreaterThan(0.03);
    expect(face).toBeLessThan(0.01);
    expect(paws).toBeLessThan(0.01);
    // Tufts standing off the 3D cat's ear tips.
    const ears = asset.joints.map((name) => /^ear\./.test(name));
    let top = 0;
    for (let i = 0; i < body.vertexCount; i += 1) {
      const y = (body.position[i * 3 + 1]! * body.positionScale) / 32767;
      if (ears[body.joints[i * 4]!]) top = Math.max(top, y);
    }
    const hairs = growFaceStrands(body, asset.joints, {
      nose: asset.nose,
      eyes: eyeFrames(asset.eyes, EYE_SHAPE),
      shape: EYE_SHAPE,
    });
    let highest = 0;
    for (let s = 0; s < hairs.count; s += 1) {
      const d = hairs.data.subarray(s * STRAND_FLOATS, (s + 1) * STRAND_FLOATS);
      highest = Math.max(highest, d[1]! + d[18]! * d[23]!);
    }
    expect(highest).toBeGreaterThan(top + 0.005);
  });
});
