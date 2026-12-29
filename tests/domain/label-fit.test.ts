import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import {
  RIG_SPECIES,
  type ArtStyle,
  type RigSpecies,
} from "../../src/domain/companion-art";
import { CompanionAnimator, stillRig, type Rig } from "../../src/domain/companion-motion";
import {
  FIT,
  paintCompanion,
  placeLabel,
  turnYaw,
  type Painting,
} from "../../src/domain/companion-paint";
import { GROUND_Y, type Part } from "../../src/domain/companion-parts";
import { buildScene } from "../../src/domain/companion-species";
import { buildTurnScene } from "../../src/domain/companion-turn";
import {
  ANIME_HALO_WIDTH,
  CLAY_LIP,
  fitLabel,
  HALO_WIDTH,
  LABEL_DROP,
  LABEL_GLYPHS,
  PANEL_PAD,
  pathPolygons,
  type LabelCells,
  type Point,
} from "../../src/domain/label-fit";
import { parseModelCat, useModelCatAsset } from "../../src/domain/model-cat-asset";
import { OIL_PAINTER } from "../../src/domain/paint-oil";
import { smoothPath } from "../../src/domain/paint-common";
import { WATERCOLOR_PAINTER } from "../../src/domain/paint-watercolor";

const PARCEL = { prop: "fish", weightTier: "heavy", envelope: 1, squish: 1, bounce: 0, wobble: 1 } as const;

// Both letters' ink and outline as drawGlyphs paints them, sampled.
function labelPoints(painting: Painting, artStyle: ArtStyle): Point[] {
  const s = painting.labelScale!;
  const pad =
    painting.labelHalo !== undefined
      ? (painting.labelHaloWidth ?? HALO_WIDTH) / 2
      : artStyle === "anime"
        ? ANIME_HALO_WIDTH / 2
        : artStyle === "scifi"
          ? PANEL_PAD
          : 0;
  const lip = artStyle === "clay" ? CLAY_LIP : { x: 0, y: 0 };
  const points: Point[] = [];
  for (const glyph of Object.values(LABEL_GLYPHS)) {
    const size = glyph.size * painting.glyphScale;
    const left = painting.label.x - ((glyph.width * size) / 2 + pad) * s;
    const right = painting.label.x + ((glyph.width * size) / 2 + pad + lip.x) * s;
    const centre = painting.label.y + (LABEL_DROP - glyph.rise * size) * s;
    const top = centre - ((glyph.height * size) / 2 + pad) * s;
    const bottom = centre + ((glyph.height * size) / 2 + pad + lip.y) * s;
    for (let i = 0; i <= 8; i += 1) {
      for (let j = 0; j <= 8; j += 1) {
        points.push({ x: left + ((right - left) * i) / 8, y: top + ((bottom - top) * j) / 8 });
      }
    }
  }
  return points;
}

function inside(polygon: readonly Point[], { x, y }: Point): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) hit = !hit;
  }
  return hit;
}

// The scene as paintCompanion mirrors and warps it onto the screen.
function screenParts(species: RigSpecies, artStyle: ArtStyle, rig: Rig): Part[] {
  const painter = artStyle === "watercolor" ? WATERCOLOR_PAINTER : artStyle === "oil" ? OIL_PAINTER : undefined;
  const yaw = turnYaw(rig.facing, artStyle);
  const scene = yaw > 0 ? buildTurnScene(species, rig, yaw) : buildScene(species, rig);
  const direction = rig.facing < 0 ? -1 : 1;
  const place = <T extends Point>(p: T): T => {
    const q = painter?.warp?.(p, rig) ?? p;
    return { ...p, x: 15 + (q.x - 15) * direction * FIT, y: GROUND_Y + (q.y - GROUND_Y) * FIT };
  };
  return scene.parts.map((part) =>
    part.kind === "eye"
      ? { ...part, ...place({ x: part.x, y: part.y }), r: part.r * FIT }
      : { ...part, points: part.points.map(place) },
  );
}

// The parts as outlines, built once per pose.
type Outline = Readonly<{ part: Part; shape: readonly Point[] }>;
const outlines = (parts: readonly Part[]): Outline[] =>
  parts.map((part) => ({
    part,
    shape: part.kind === "solid" ? pathPolygons(smoothPath(part.points))[0]! : [],
  }));

// Whether the trunk shows at a point: inside a body part, and no head, tail or
// ear drawn later covers it. Legs, folded wings and necks run into the trunk
// (lower legs are checked by the measurement tool, which knows the knees).
function onTrunk(parts: readonly Outline[], point: Point): boolean {
  let trunk = false;
  for (const { part, shape } of parts) {
    if (part.kind === "solid" && (part.tag === "torso" || part.tag === "core")) {
      trunk ||= inside(shape, point);
    } else if (part.kind === "solid" && part.tag !== "leg" && part.tag !== "joined") {
      if (inside(shape, point)) trunk = false;
    } else if (part.kind === "eye" && Math.hypot(point.x - part.x, point.y - part.y) < part.r) {
      trunk = false;
    }
  }
  return trunk;
}

function rigs(species: RigSpecies, artStyle: ArtStyle): Rig[] {
  const animator = new CompanionAnimator(species, artStyle);
  const out: Rig[] = [];
  let travel = 0;
  for (const [motion, speed, seconds, startled] of [
    ["idle", 0, 1, false],
    ["walk", 30, 1, false],
    ["run", 120, 0.8, false],
    ["idle", 0, 3, false],
    ["idle", 0, 0.4, true],
  ] as const) {
    for (let i = 0; i < seconds * 30; i += 1) {
      travel += speed / 30;
      const rig = animator.step({ motion, speed, travel, facesRight: true, startled }, 1 / 30);
      if (i % 7 === 0) out.push(rig);
    }
  }
  for (const facing of [-1, -0.5, 0, 0.5]) out.push({ ...stillRig(species, "walk", 180), facing });
  return out;
}

function offTrunk(species: RigSpecies, artStyle: ArtStyle): string[] {
  const out: string[] = [];
  const parcel = species === "cat" ? [undefined, PARCEL] : [undefined];
  for (const [index, rig] of rigs(species, artStyle).entries()) {
    for (const clipboard of parcel) {
      const painting = placeLabel(
        paintCompanion({ species, artStyle, rig, pixelsPerUnit: 1.1, ...(clipboard === undefined ? {} : { clipboard }) }),
      );
      // The parcel squashes the Cat, so its trunk moves too.
      const posed = clipboard === undefined ? rig : { ...rig, squash: rig.squash + 0.18 };
      const parts = outlines(screenParts(species, artStyle, posed));
      const { shown, cut } = drawn(painting, labelPoints(painting, artStyle));
      const bad = shown.filter((point) => !onTrunk(parts, point));
      if (bad.length > 0) out.push(`${species}/${artStyle} #${index}: ${bad.length} points off the trunk`);
      // Side on, the whole label shows; only a passing turn may trim it.
      if (Math.abs(rig.facing) === 1 && cut > 0.05) out.push(`${species}/${artStyle} #${index}: ${cut} cut off`);
    }
  }
  return out;
}

// The points of the label that the clip lets through, and the share it cuts.
function drawn(painting: Painting, points: readonly Point[]): { shown: Point[]; cut: number } {
  const clip = pathPolygons(painting.labelClip!);
  const shown = points.filter((point) => clip.some((polygon) => inside(polygon, point)));
  return { shown, cut: 1 - shown.length / points.length };
}

describe("label fit", () => {
  beforeAll(() => {
    useModelCatAsset(parseModelCat(new Uint8Array(readFileSync("artwork/model-cat/maggie-cat.bin"))));
  });

  it("keeps the label on a body and clear of what covers it, shrinking only as needed", () => {
    const square = (x0: number, y0: number, x1: number, y1: number): Point[] => [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const region = (cells: LabelCells) => {
      for (let row = 0; row < cells.rows; row += 1) {
        for (let col = 0; col < cells.cols; col += 1) {
          const at = { x: cells.x0 + (col + 0.5) * cells.size, y: cells.y0 + (row + 0.5) * cells.size };
          const body = inside(square(10, 10, 18, 16), at) && !inside(square(15, 10, 18, 13), at);
          if (body) cells.blocked[row * cells.cols + col] = 0;
        }
      }
    };
    const roomy = fitLabel(region, { x: 12.5, y: 13 }, { halfW: 2, halfH: 2, dx: 0, dy: 0 });
    expect(roomy.scale).toBe(1);
    const tight = fitLabel(region, { x: 16, y: 12 }, { halfW: 4, halfH: 4, dx: 0, dy: 0 });
    expect(tight.scale).toBeLessThan(0.75);
    for (const fit of [roomy, tight]) {
      const half = (fit === roomy ? 2 : 4) * fit.scale;
      for (const corner of square(fit.x - half, fit.y - half, fit.x + half, fit.y + half)) {
        expect(corner.x).toBeGreaterThan(10);
        expect(corner.x).toBeLessThan(18);
        expect(corner.y).toBeGreaterThan(10);
        expect(corner.y).toBeLessThan(16);
        expect(corner.x > 15 && corner.y < 13).toBe(false);
      }
    }
  });

  it("keeps the rigged label on the trunk in every species, style, state and turn", { timeout: 120_000 }, () => {
    const failures = RIG_SPECIES.flatMap((species) =>
      (["anime", "clay", "scifi", "watercolor", "oil"] as const).flatMap((artStyle) => offTrunk(species, artStyle)),
    );
    expect(failures).toEqual([]);
  });

  it("keeps the realistic and 3D labels within their trunk regions", () => {
    const failures: string[] = [];
    for (const [species, artStyle] of [...RIG_SPECIES.map((species) => [species, "photo"] as const), ["cat", "model"] as const]) {
      for (const [index, rig] of rigs(species, artStyle).entries()) {
        const painting = placeLabel(paintCompanion({ species, artStyle, rig, pixelsPerUnit: 1.1 }));
        const cells = { x0: 0, y0: 0, cols: 300, rows: 280, size: 0.1, blocked: new Uint8Array(300 * 280).fill(1) };
        painting.labelRegion(cells);
        const { shown, cut } = drawn(painting, labelPoints(painting, artStyle));
        const bad = shown.filter(
          ({ x, y }) => cells.blocked[Math.floor(y / 0.1) * 300 + Math.floor(x / 0.1)] !== 0,
        );
        // The fit's own cells are coarser; allow its antialiasing margin.
        if (bad.length > 4) failures.push(`${species}/${artStyle} #${index}: ${bad.length} points off the trunk`);
        if (Math.abs(rig.facing) === 1 && cut > 0.05) failures.push(`${species}/${artStyle} #${index}: ${cut} cut off`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("stays large enough to read on the drawn Cat", () => {
    const rig = stillRig("cat", "walk", 180);
    for (const artStyle of ["anime", "clay", "scifi", "watercolor", "oil"] as const) {
      expect(placeLabel(paintCompanion({ species: "cat", artStyle, rig, pixelsPerUnit: 1.1 })).labelScale).toBeGreaterThan(0.55);
    }
  });
});
