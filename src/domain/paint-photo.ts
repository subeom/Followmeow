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

// Fine hairs over the muzzle; ones on the far side only show past the face.
function whiskers(scene: PhotoScene): DrawOp[] {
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
    return [
      { kind: "stroke" as const, path, color: "#4a403a", width: 0.09, alpha: 0.28 },
      { kind: "stroke" as const, path, color: "#fffaf2", width: 0.05, alpha: 0.9 },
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

// Convex outline of screen points.
function hull(points: Vertex[]): string {
  const sorted = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  const cross = (o: Vertex, p: Vertex, q: Vertex): number =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const half = (list: Vertex[]): Vertex[] => {
    const out: Vertex[] = [];
    for (const point of list) {
      while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, point) <= 0) out.pop();
      out.push(point);
    }
    return out.slice(0, -1);
  };
  return polygon([...half(sorted), ...half([...sorted].reverse())]);
}

const ring = (c: Screened, rx: number, ry = rx): Vertex[] =>
  Array.from({ length: 12 }, (_unused, i) => ({
    x: c.x + Math.cos((i / 12) * Math.PI * 2) * rx,
    y: c.y + Math.sin((i / 12) * Math.PI * 2) * ry,
  }));

function boxCorners(prim: PhotoPrimitive, yaw: number): Vertex[] {
  const [hx, hy, hz] = prim.b;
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

function flatOutline(prim: PhotoPrimitive, yaw: number): string {
  if (prim.shape === SHAPE.box) {
    return hull(boxCorners(prim, yaw));
  }
  if (prim.shape === SHAPE.sheet) {
    return hull([prim.a, prim.b, prim.c!].flatMap((p) => ring(toScreen(p, yaw), 0.3)));
  }
  const a = toScreen(prim.a, yaw);
  if (prim.shape === SHAPE.dome) {
    const rim = toScreen([prim.a[0], prim.b[1], prim.a[2]], yaw).y;
    return hull(ring(a, prim.ra * FIT, prim.rb * FIT).map((p) => ({ x: p.x, y: Math.min(p.y, rim) })));
  }
  const thin = prim.shape === SHAPE.cone ? 1 : Math.max(0.35, Math.sqrt(prim.flat));
  return hull([
    ...ring(a, prim.ra * FIT * thin),
    ...ring(toScreen(prim.b, yaw), prim.rb * FIT * thin),
  ]);
}

// Flat colour for icons, without the ray marcher: the same 3D shapes drawn far
// to near.
function flatPhoto(scene: PhotoScene): DrawOp[] {
  const depth = (prim: PhotoPrimitive): number =>
    prim.shape === SHAPE.box || prim.shape === SHAPE.dome
      ? toScreen(prim.a, scene.yaw).depth
      : (toScreen(prim.a, scene.yaw).depth + toScreen(prim.b, scene.yaw).depth) / 2;
  return [...scene.prims]
    .sort((p, q) => depth(p) - depth(q))
    .flatMap((prim): DrawOp[] => {
      const path = flatOutline(prim, scene.yaw);
      const slot =
        prim.surface === SURFACE.eye || prim.surface === SURFACE.glow ? SLOT.iris : prim.slot;
      const color = scene.colors[slot]!;
      const fill: DrawOp = {
        kind: "fill",
        path,
        color,
        ...(prim.surface === SURFACE.gel ? { alpha: Math.min(1, scene.gel + 0.2) } : {}),
      };
      return prim.blend > 0 && prim.slot === SLOT.coat
        ? [{ kind: "stroke", path, color: scene.colors[SLOT.stripe], width: 0.5 }, fill]
        : [fill];
    });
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
): Painting {
  const scene = buildPhoto(species, rig, tint);
  const label = toScreen(scene.label, scene.yaw);
  const painting = {
    label: { x: label.x, y: label.y },
    labelSurface: scene.under,
    labelHalo: isDarkCatCoat(scene.under) ? "rgba(24,18,16,0.5)" : "rgba(255,252,246,0.66)",
    glyphScale: 1 + 0.18 * bold,
  };
  const carried =
    clipboard === undefined || scene.anchors === undefined
      ? []
      : props(scene, scene.anchors, rig, clipboard, bold);
  if (flat) {
    // Icons put a clean patch of this colour behind the label.
    return {
      ...painting,
      labelSurface: "#fbf8f2",
      ops: [...blurred(scene, false), ...flatPhoto(scene), ...blurred(scene, true), ...carried],
    };
  }
  return {
    ...painting,
    ops: [...contactShadow(scene), ...blurred(scene, false)],
    raster: scene,
    overlay: [...blurred(scene, true), ...whiskers(scene), ...carried],
  };
}
