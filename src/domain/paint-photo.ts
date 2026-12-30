// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The realistic style: the 3D scene for the renderer, plus what is drawn in 2D
// around it (contact shadow, whiskers, clipboard props and the label spot).

import { isDarkCatCoat } from "./cat-render";
import { buildClipboardPropsModel } from "./cat-props";
import type { ClipboardComedyFrame } from "./clipboard-comedy";
import type { RigSpecies } from "./companion-art";
import type { DrawOp, Painting } from "./companion-paint";
import { GROUND_Y, type Rig } from "./companion-motion";
import type { Vertex } from "./companion-parts";
import {
  blockOps,
  blockShape,
  convexHull,
  fillCells,
  HALO_WIDTH,
  labelFootprint,
  type LabelCells,
  type LabelRegion,
  type Point,
} from "./label-fit";
import { FIT, n, oval, polygon, smoothPath } from "./paint-common";
import {
  SHAPE,
  SLOT,
  SURFACE,
  type PhotoPrimitive,
  type Vec3,
} from "./photo-kit";
import { buildPhoto, projectPhoto, type PhotoScene } from "./photo-scene";

type Screened = Vertex & Readonly<{ depth: number }>;

function toScreen(point: Vec3, yaw: number): Screened {
  const [x, y, depth] = projectPhoto(point, yaw);
  return { x: 15 + (x - 15) * FIT, y: GROUND_Y + (y - GROUND_Y) * FIT, depth };
}

function contactShadow(scene: PhotoScene): DrawOp[] {
  const x = toScreen([scene.shadow.x, GROUND_Y, 0], scene.yaw).x;
  const half = (scene.shadow.width * FIT) / 2;
  // Stacked faint ovals give a soft edge without a blur.
  return Array.from({ length: 8 }, (_unused, i) => 1.32 - i * 0.11).map((size) => ({
    kind: "fill",
    path: oval(x, GROUND_Y + 0.4, half * size, 0.85 * size),
    color: "#1d140f",
    alpha: 0.048,
  }));
}

// The mouth, fading out as the head turns side on.
function mouth(scene: PhotoScene): DrawOp[] {
  const head = toScreen(scene.head.origin, scene.yaw);
  const ahead = toScreen(
    [0, 1, 2].map((k) => scene.head.origin[k]! + scene.head.forward[k]!) as unknown as Vec3,
    scene.yaw,
  );
  const alpha = Math.min(1, Math.max(0, (ahead.depth - head.depth - 0.15) / 0.45));
  if (alpha === 0) return [];
  return (scene.mouth ?? []).map((line) => {
    const [a, b, c] = line.map((p) => toScreen(p, scene.yaw));
    const path = `M ${n(a!.x)} ${n(a!.y)} Q ${n(b!.x)} ${n(b!.y)} ${n(c!.x)} ${n(c!.y)}`;
    return { kind: "stroke" as const, path, color: "#8f6a6c", width: 0.06, alpha: 0.65 * alpha };
  });
}

// Fine hairs over the muzzle; ones on the far side only show past the face.
// fade thins them where they would read as specks.
function whiskers(scene: PhotoScene, fade = 0): DrawOp[] {
  const head = toScreen(scene.head.origin, scene.yaw);
  return scene.whiskers.flatMap((line) => {
    const [root, middle, end] = line.map((p) => toScreen(p, scene.yaw));
    const behind = middle!.depth < head.depth - 1;
    if (behind && Math.hypot(middle!.x - head.x, middle!.y - head.y) < 3.6) {
      return [];
    }
    const from = behind ? middle! : root!;
    const path =
      `M ${n(from.x)} ${n(from.y)} C ${n(middle!.x)} ${n(middle!.y)} ` +
      `${n(middle!.x)} ${n(middle!.y)} ${n(end!.x)} ${n(end!.y)}`;
    // The long-haired cat's whiskers are finer.
    const fine = scene.softEyes ? 0.7 : 1;
    return [
      { kind: "stroke" as const, path, color: "#4a403a", width: 0.09 * fine, alpha: 0.28 * (1 - 0.5 * fade) },
      { kind: "stroke" as const, path, color: "#fffaf2", width: 0.05 * fine, alpha: 0.9 * (1 - 0.7 * fade) },
    ];
  });
}

function props(
  scene: PhotoScene,
  anchors: NonNullable<PhotoScene["anchors"]>,
  rig: Rig,
  clipboard: ClipboardComedyFrame,
  bold: number,
): DrawOp[] {
  return clipboardProps(
    clipboard,
    {
      mouth: toScreen(anchors.mouth, scene.yaw),
      faceBridge: toScreen(anchors.face, scene.yaw),
      saddle: toScreen(anchors.saddle, scene.yaw),
      facesRight: scene.yaw < Math.PI / 2,
      isIdle: rig.moveWeight < 0.5,
    },
    bold,
  );
}

// The clipboard props at screen anchors, for the 3D cats.
export function clipboardProps(
  clipboard: ClipboardComedyFrame,
  anchors: Parameters<typeof buildClipboardPropsModel>[1],
  bold: number,
): DrawOp[] {
  const model = buildClipboardPropsModel(clipboard, anchors);
  if (model === null || model.opacity <= 0) {
    return [];
  }
  const layers: [string, string, boolean][] = [
    [model.parcelPath, model.parcelFill, true],
    [model.parcelDetailPath, model.parcelDetailFill, false],
    [model.primaryPath, model.primaryFill, true],
    [model.detailPath, model.detailFill, false],
    [model.sweatPath, "#5bc0eb", true],
  ];
  return layers.flatMap(([path, color, outlined]): DrawOp[] => {
    if (path === "") {
      return [];
    }
    const fill: DrawOp = { kind: "fill", path, color, alpha: model.opacity };
    return outlined
      ? [fill, { kind: "stroke", path, color: "#2b3442", width: 0.4 + 0.25 * bold, alpha: model.opacity }]
      : [fill];
  });
}

const ring = (c: Screened, rx: number, ry = rx): Vertex[] =>
  Array.from({ length: 12 }, (_unused, i) => ({
    x: c.x + Math.cos((i / 12) * Math.PI * 2) * rx,
    y: c.y + Math.sin((i / 12) * Math.PI * 2) * ry,
  }));

// The corners of a box, drawn in by `inset` from its faces.
function boxCorners(prim: PhotoPrimitive, yaw: number, inset = 0): Screened[] {
  const [hx, hy, hz] = prim.b.map((half) => Math.max(0, half - inset)) as [number, number, number];
  const c = Math.cos(prim.rb);
  const s = Math.sin(prim.rb);
  return [-1, 1].flatMap((i) =>
    [-1, 1].flatMap((j) =>
      [-1, 1].map((k) =>
        toScreen(
          [
            prim.a[0] + c * hx * i - s * hy * j,
            prim.a[1] + s * hx * i + c * hy * j,
            prim.a[2] + hz * k,
          ],
          yaw,
        ),
      ),
    ),
  );
}

// Convex outline of a primitive on screen. The flat icon's is approximate; for
// the label the trunk takes its true silhouette and a cover all of its own.
function outlinePoints(prim: PhotoPrimitive, yaw: number, use: "icon" | "trunk" | "cover" = "icon"): Point[] {
  if (prim.shape === SHAPE.box) {
    return use === "trunk"
      ? // Circles round the inner box give the rounded corners.
        convexHull(boxCorners(prim, yaw, prim.ra).flatMap((corner) => ring(corner, prim.ra * FIT)))
      : convexHull(boxCorners(prim, yaw));
  }
  if (prim.shape === SHAPE.sheet) {
    return convexHull([prim.a, prim.b, prim.c!].flatMap((p) => ring(toScreen(p, yaw), 0.3)));
  }
  const a = toScreen(prim.a, yaw);
  if (prim.shape === SHAPE.dome) {
    const rim = toScreen([prim.a[0], prim.b[1], prim.a[2]], yaw).y;
    return convexHull(ring(a, prim.ra * FIT, prim.rb * FIT).map((p) => ({ x: p.x, y: Math.min(p.y, rim) })));
  }
  const thin = prim.shape === SHAPE.cone || use === "cover" ? 1 : Math.max(0.35, Math.sqrt(prim.flat));
  return convexHull([
    ...ring(a, prim.ra * FIT * thin),
    ...ring(toScreen(prim.b, yaw), prim.rb * FIT * thin),
  ]);
}

function farToNear(scene: PhotoScene): PhotoPrimitive[] {
  const depth = (prim: PhotoPrimitive): number =>
    prim.shape === SHAPE.box || prim.shape === SHAPE.dome
      ? toScreen(prim.a, scene.yaw).depth
      : (toScreen(prim.a, scene.yaw).depth + toScreen(prim.b, scene.yaw).depth) / 2;
  return [...scene.prims].sort((p, q) => depth(p) - depth(q));
}

// A white coat's icon has an ink rim so it shows on a light menu bar.
const ICON_RIM = "#6f6a72";

// Flat colour for icons, without the ray marcher: the same 3D shapes drawn far
// to near.
function flatPhoto(scene: PhotoScene): DrawOp[] {
  const parts = farToNear(scene).map((prim) => ({ prim, path: polygon(outlinePoints(prim, scene.yaw)) }));
  // Drawn under every fill, so only the silhouette's edge shows.
  const rim: DrawOp[] = scene.edge
    ? parts.map(({ path }) => ({ kind: "stroke", path, color: ICON_RIM, width: 1.5 }))
    : [];
  return rim.concat(
    parts.flatMap(({ prim, path }): DrawOp[] => {
      const slot =
        prim.surface === SURFACE.eye || prim.surface === SURFACE.glow ? SLOT.iris : prim.slot;
      const color = scene.colors[slot]!;
      const fill: DrawOp = {
        kind: "fill",
        path,
        color,
        ...(prim.surface === SURFACE.gel ? { alpha: Math.min(1, scene.gel + 0.2) } : {}),
      };
      // The joining stroke would paint over the rim.
      return prim.blend > 0 && prim.slot === SLOT.coat && !scene.edge
        ? [{ kind: "stroke", path, color: scene.colors[SLOT.stripe], width: 0.5 }, fill]
        : [fill];
    }),
  );
}

// Visits the cells a primitive covers with the depth of its surface there. A
// cover is grown by `grow`; boxes, domes and sheets count as flat: a cover box
// at its nearest point, a trunk box at its middle, so what stands on it shows.
function eachCell(
  cells: LabelCells,
  prim: PhotoPrimitive,
  yaw: number,
  grow: number,
  visit: (at: number, depth: number) => void,
): void {
  const trunk = prim.core === true;
  if (prim.shape === SHAPE.box || prim.shape === SHAPE.dome || prim.shape === SHAPE.sheet) {
    const front =
      prim.shape === SHAPE.box
        ? trunk
          ? toScreen(prim.a, yaw).depth
          : Math.max(...boxCorners(prim, yaw).map((corner) => corner.depth))
        : prim.shape === SHAPE.dome
          ? toScreen(prim.a, yaw).depth + prim.ra
          : [prim.a, prim.b, prim.c!].reduce((sum, p) => sum + toScreen(p, yaw).depth, 0) / 3;
    const mask = new Uint8Array(cells.cols * cells.rows);
    blockShape({ ...cells, blocked: mask }, outlinePoints(prim, yaw, trunk ? "trunk" : "cover"), grow * 2);
    mask.forEach((set, at) => {
      if (set === 1) visit(at, front);
    });
    return;
  }
  // A capsule between the two ends, rounded in depth like the marched surface.
  // Dark face details, sunk into the ghost's face, get a little more room.
  const detail = prim.surface === SURFACE.matte && prim.slot === SLOT.dark ? 0.2 : 0;
  const thin = prim.shape === SHAPE.cone || !trunk ? 1 : Math.max(0.35, Math.sqrt(prim.flat));
  const a = toScreen(prim.a, yaw);
  const b = toScreen(prim.b, yaw);
  const ra = (prim.ra * thin + grow + detail) * FIT;
  const rb = (prim.rb * thin + grow + detail) * FIT;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const column = (x: number) => Math.floor((x - cells.x0) / cells.size);
  const row = (y: number) => Math.floor((y - cells.y0) / cells.size);
  const reach = Math.max(ra, rb);
  const left = Math.max(0, column(Math.min(a.x, b.x) - reach));
  const right = Math.min(cells.cols - 1, column(Math.max(a.x, b.x) + reach));
  const top = Math.max(0, row(Math.min(a.y, b.y) - reach));
  const bottom = Math.min(cells.rows - 1, row(Math.max(a.y, b.y) + reach));
  for (let j = top; j <= bottom; j += 1) {
    const y = cells.y0 + (j + 0.5) * cells.size;
    for (let i = left; i <= right; i += 1) {
      const x = cells.x0 + (i + 0.5) * cells.size;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length));
      const off = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
      const radius = ra + (rb - ra) * t;
      if (off <= radius) {
        visit(j * cells.cols + i, a.depth + (b.depth - a.depth) * t + Math.sqrt(radius * radius - off * off) / FIT);
      }
    }
  }
}

// The trunk (the primitives marked core) wherever nothing nearer shows: head,
// lower legs, tail, eyes, whiskers and clipboard props, compared cell by cell
// as the ray marcher sees them. Joined parts (upper legs, folded wings, necks)
// run into the trunk, and motion-blurred wings let it show.
function photoRegion(scene: PhotoScene, over: readonly DrawOp[]): LabelRegion {
  return (cells) => {
    const size = cells.cols * cells.rows;
    const depth = new Float32Array(size).fill(-Infinity);
    const trunk = new Uint8Array(size);
    const show = (kind: 0 | 1) => (at: number, z: number) => {
      if (z > depth[at]!) {
        depth[at] = z;
        trunk[at] = kind;
      }
    };
    for (const prim of scene.prims) {
      if (prim.joined === true) continue;
      // Smooth joins, soft edges and long fur swell a cover past its outline.
      const grow = prim.core === true ? 0 : 0.3 + 0.075 * Math.min(1, prim.blend) + 0.2 * (prim.fur ?? 0);
      eachCell(cells, prim, scene.yaw, grow, show(prim.core === true ? 1 : 0));
    }
    for (const eye of scene.eyes) {
      const ball = { a: eye.centre, b: eye.centre, ra: eye.radius, rb: eye.radius, shape: SHAPE.cone } as PhotoPrimitive;
      eachCell(cells, ball, scene.yaw, 0.3, show(0));
    }
    for (let at = 0; at < size; at += 1) {
      if (trunk[at] === 1) cells.blocked[at] = 0;
    }
    blockOps(cells, over);
  };
}

// The flat icon's trunk, layered as flatPhoto paints it.
function iconPhotoRegion(scene: PhotoScene, over: readonly DrawOp[]): LabelRegion {
  return (cells) => {
    for (const prim of farToNear(scene)) {
      if (prim.joined === true) continue;
      if (prim.core === true) fillCells(cells, outlinePoints(prim, scene.yaw), 0);
      else blockShape(cells, outlinePoints(prim, scene.yaw), 0.3);
    }
    blockOps(cells, over);
  };
}

// Blurred parts go behind or in front of the body, by their depth.
function blurred(scene: PhotoScene, front: boolean): DrawOp[] {
  const body = toScreen(scene.hip, scene.yaw).depth;
  return (scene.blurs ?? []).flatMap((blur): DrawOp[] => {
    const points = blur.points.map((p) => toScreen(p, scene.yaw));
    const depth = points.reduce((sum, p) => sum + p.depth, 0) / points.length;
    if (depth > body !== front) {
      return [];
    }
    const path = smoothPath(points.map((p, i) => (i === 0 ? { ...p, sharp: true } : p)));
    const fill: DrawOp = { kind: "fill", path, color: blur.color, alpha: blur.alpha };
    return blur.edge === undefined
      ? [fill]
      : [fill, { kind: "stroke", path, color: blur.edge, width: 0.18, alpha: 0.45 }];
  });
}

export function paintPhoto(
  species: RigSpecies,
  rig: Rig,
  tint: string | null,
  clipboard: ClipboardComedyFrame | undefined,
  bold: number,
  flat: boolean,
  solid = false,
): Painting {
  const built = buildPhoto(species, rig, tint, solid);
  const scene = built.edge ? { ...built, shade: 0.35 + 0.65 * bold } : built;
  const label = toScreen(scene.label, scene.yaw);
  const glyphScale = 1 + 0.18 * bold;
  const painting = {
    label: { x: label.x, y: label.y },
    labelSurface: scene.under,
    labelHalo: isDarkCatCoat(scene.under) ? "rgba(24,18,16,0.5)" : "rgba(255,252,246,0.66)",
    glyphScale,
    labelFootprint: labelFootprint(glyphScale, HALO_WIDTH / 2),
  };
  const carried =
    clipboard === undefined || scene.anchors === undefined
      ? []
      : props(scene, scene.anchors, rig, clipboard, bold);
  if (flat) {
    // Icons put a clean patch of this colour behind the label.
    const front = [...blurred(scene, true), ...carried];
    return {
      ...painting,
      labelSurface: "#fbf8f2",
      labelRegion: iconPhotoRegion(scene, carried),
      ops: [...blurred(scene, false), ...flatPhoto(scene), ...front],
    };
  }
  // On a small white cat the white whiskers would read as specks.
  const hairs = whiskers(scene, scene.softEyes && scene.edge ? bold : 0);
  const overlay = [...blurred(scene, true), ...mouth(scene), ...hairs, ...carried];
  const shadow = contactShadow(scene);
  return {
    ...painting,
    labelRegion: photoRegion(scene, [...whiskers(scene), ...carried]),
    ops: [...shadow, ...blurred(scene, false)],
    backdrop: shadow.length,
    raster: scene,
    overlay,
  };
}
