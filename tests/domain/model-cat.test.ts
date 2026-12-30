// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { CAT_BODY_COLORS } from "../../src/domain/cat-artwork";
import { EYE_SHAPE, lids } from "../../src/domain/cat-eyes";
import { LONG_WHITE, rigArtStyle } from "../../src/domain/companion-art";
import { stillRig, type Rig } from "../../src/domain/companion-motion";
import { paintCompanion } from "../../src/domain/companion-paint";
import { parseModelCat, useModelCatAsset } from "../../src/domain/model-cat-asset";
import { eyesOpen, poseModelCat, position, skeletonOf, TAIL } from "../../src/domain/model-cat-pose";
import type { ModelCatJob } from "../../src/domain/paint-model-cat";

const asset = parseModelCat(new Uint8Array(readFileSync("artwork/model-cat/maggie-cat.bin")));
const { index } = skeletonOf(asset);
const joint = (rig: Rig, name: string) => position(poseModelCat(asset, rig).pose, index.get(name)!);
const sitting = (sit: number, idleFor = 1): Rig => ({ ...stillRig("cat", "idle", 0), sit, idleFor });

describe("3D model cat", () => {
  afterEach(() => useModelCatAsset(null));

  it.each(["walk", "run"] as const)("lifts and sets down every paw above the floor in the %s", (motion) => {
    for (const paw of ["r_toe.L", "r_toe.R", "f_toe.L", "f_toe.R"]) {
      const heights = Array.from({ length: 30 }, (_unused, i) => joint(stillRig("cat", motion, i * 25), paw)[1]);
      expect(Math.min(...heights)).toBeGreaterThan(0);
      expect(Math.min(...heights)).toBeLessThan(0.03);
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.025);
    }
  });

  it("sits down on its haunches and now and then washes a raised paw", () => {
    expect(joint(sitting(1), "spine")[1]).toBeLessThan(joint(sitting(0), "spine")[1] / 2);
    const raised = `f_toe.${asset.raisedSide}`;
    expect(joint(sitting(1, 6), raised)[1]).toBeGreaterThan(joint(sitting(1, 1), raised)[1] + 0.15);
  });

  it("closes the drawn lids over the eyes in a blink", () => {
    const rig = stillRig("cat", "idle", 0);
    for (let x = -0.9; x <= 0.9; x += 0.3) {
      const [top, bottom] = lids(x, EYE_SHAPE, eyesOpen({ ...rig, blink: 1 }));
      expect(top).toBeCloseTo(bottom);
      const [openTop, openBottom] = lids(x, EYE_SHAPE, eyesOpen(rig));
      expect(openTop - openBottom).toBeGreaterThan(0.2);
    }
  });

  it("keeps the tail one smooth curve while sitting down", () => {
    for (let step = 0; step <= 20; step += 1) {
      const tail = TAIL.map((name) => joint(sitting(step / 20, step / 10), name));
      const segments = tail.slice(1).map((point, i) => point.map((value, k) => value - tail[i]![k]!));
      for (let i = 1; i < segments.length; i += 1) {
        const [a, b] = [segments[i - 1]!, segments[i]!];
        const cosine = a.reduce((sum, value, k) => sum + value * b[k]!, 0) / (Math.hypot(...a) * Math.hypot(...b));
        // No segment doubles back on the one before it.
        expect(cosine).toBeGreaterThan(0.5);
      }
      expect(Math.min(...tail.map((point) => point[1]))).toBeGreaterThan(0);
    }
  });

  it("tints its coat with the language colour, keeping white for 한", () => {
    useModelCatAsset(asset);
    const job = (coat: string, solidCoat = true) =>
      paintCompanion({ species: "cat", artStyle: "model", rig: stillRig("cat", "idle", 0), coat, solidCoat })
        .raster as ModelCatJob;
    expect(job(LONG_WHITE).dye).toEqual([1, 1, 1]);
    const latin = job(CAT_BODY_COLORS.latin);
    expect(latin.dye[0]).toBeLessThan(latin.dye[2]);
    expect(latin.dye[2]).toBeLessThan(0.9);
    // A colour change redraws.
    expect(latin.key).not.toBe(job(LONG_WHITE).key);
    // An explicit coat colour leaves the 3D Cat white, as before.
    expect(job("#F6C177", false).dye).toEqual([1, 1, 1]);
  });

  it("is a cat-only choice that stands in with the Realistic cat until loaded", () => {
    expect(rigArtStyle("cat", "model")).toBe("model");
    expect(rigArtStyle("dog", "model")).toBe("photo");
    const walk = (phaseMs: number) =>
      paintCompanion({ species: "cat", artStyle: "model", rig: stillRig("cat", "walk", phaseMs) }).raster;
    expect(walk(0)).not.toHaveProperty("model");
    useModelCatAsset(asset);
    const job = walk(0) as ModelCatJob;
    expect(job.model).toBe("cat");
    // The same pose keeps its key, so it is not redrawn.
    expect((walk(0) as ModelCatJob).key).toBe(job.key);
    expect((walk(200) as ModelCatJob).key).not.toBe(job.key);
  });
});
