// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Style-neutral building blocks shared by the side rigs and the turn models.
// Characters face right, stand on GROUND_Y and fit the 30 by 28 view box.

import { GROUND_Y, type Rig } from "./companion-motion";

export { GROUND_Y };

export type Vertex = Readonly<{ x: number; y: number; sharp?: boolean }>;

export type Role =
  | "main"
  | "far"
  | "belly"
  | "accent"
  | "accentFar"
  | "dark";

// Features a style may draw its own way. "core" marks body parts that carry no
// other tag, "leg" marks legs and "joined" parts that run into the trunk, such
// as folded wings and necks; the 한/A label is fitted to the body with them (see
// label-fit.ts).
export type PartTag = "tuft" | "disc" | "torso" | "core" | "leg" | "joined";

export type Part =
  | Readonly<{
      kind: "solid";
      role: Role;
      form: "blob" | "shape" | "limb";
      points: readonly Vertex[];
      joints?: readonly Vertex[];
      tag?: PartTag;
    }>
  | Readonly<{
      kind: "line";
      role: Role;
      points: readonly Vertex[];
      width: number;
    }>
  | Readonly<{ kind: "eye"; x: number; y: number; r: number }>;

export function tagged(part: Part, tag: PartTag): Part {
  return part.kind === "solid" ? { ...part, tag } : part;
}

export function torso(part: Part): Part {
  return tagged(part, "torso");
}

export function core(part: Part): Part {
  return tagged(part, "core");
}

export function asLeg(part: Part): Part {
  return tagged(part, "leg");
}

export function joined(part: Part): Part {
  return tagged(part, "joined");
}

export type Scene = Readonly<{
  parts: readonly Part[];
  label: Vertex;
  crown: Vertex;
  tail: Vertex;
  feet: readonly Readonly<{ x: number; y: number; planted: boolean }>[];
  airborne: boolean;
  // Where clipboard props hang, for companions that carry them.
  anchors?: Readonly<{ mouth: Vertex; face: Vertex; saddle: Vertex }>;
}>;

export type Transform = (x: number, y: number) => Vertex;

export const TAU = Math.PI * 2;

export function frac(value: number): number {
  return ((value % 1) + 1) % 1;
}

export function ease(value: number): number {
  return value * value * (3 - 2 * value);
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function mixNumber(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export const identity: Transform = (x, y) => ({ x, y });

type BodyFrame = Readonly<{
  squash?: number;
  lean?: number;
  bob?: number;
  lift?: number;
  pivot?: Vertex;
}>;

// Squash keeps volume and is anchored on the ground; lean turns about the hips.
export function bodyTransform(rig: Rig, frame: BodyFrame = {}): Transform {
  const squash = clamp(frame.squash ?? rig.squash, -0.2, 0.22);
  const angle = frame.lean ?? rig.lean;
  const pivot = frame.pivot ?? { x: 14.5, y: 21 };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return (x, y) => {
    const sx = 15 + (x - 15) * (1 + squash * 0.7);
    const sy = GROUND_Y + (y - GROUND_Y) * (1 - squash);
    const dx = sx - pivot.x;
    const dy = sy - pivot.y;
    return {
      x: pivot.x + dx * cos - dy * sin,
      y: pivot.y + dx * sin + dy * cos + (frame.bob ?? 0) - (frame.lift ?? 0),
    };
  };
}

export function rotateAbout(
  t: Transform,
  pivot: Vertex,
  angle: number,
  dx = 0,
  dy = 0,
): Transform {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return (x, y) => {
    const ox = x - pivot.x;
    const oy = y - pivot.y;
    return t(
      pivot.x + ox * cos - oy * sin + dx,
      pivot.y + ox * sin + oy * cos + dy,
    );
  };
}

export function blob(
  t: Transform,
  role: Role,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tufts: readonly Readonly<[angleDeg: number, length: number]>[] = [],
): Part {
  const points: Vertex[] = [];
  const angles = Array.from({ length: 16 }, (_unused, i) => i * 22.5);
  for (const degrees of angles) {
    const tuft = tufts.find(([at]) => Math.abs(at - degrees) < 11.25);
    const radians = (degrees * Math.PI) / 180;
    const reach = tuft === undefined ? 0 : tuft[1];
    points.push({
      ...t(
        cx + Math.cos(radians) * (rx + reach),
        cy + Math.sin(radians) * (ry + reach),
      ),
      ...(tuft === undefined ? {} : { sharp: true }),
    });
  }
  return { kind: "solid", role, form: "blob", points };
}

// [x, y] is a rounded corner, [x, y, 1] a pointed one.
export type Corner = Readonly<[number, number] | [number, number, 1]>;

export function shape(
  t: Transform,
  role: Role,
  corners: readonly Corner[],
): Part {
  return {
    kind: "solid",
    role,
    form: "shape",
    points: corners.map(([x, y, sharp]) => ({
      ...t(x, y),
      ...(sharp === 1 ? { sharp: true } : {}),
    })),
  };
}

// A tapered tube through the joints: legs, arms, tails, ears and tentacles.
export function limb(
  t: Transform,
  role: Role,
  joints: readonly Readonly<[number, number, number]>[],
): Part {
  const centres = joints.map(([x, y, r]) => ({ ...t(x, y), r }));
  const left: Vertex[] = [];
  const right: Vertex[] = [];
  for (let i = 0; i < centres.length; i += 1) {
    const before = centres[Math.max(0, i - 1)]!;
    const after = centres[Math.min(centres.length - 1, i + 1)]!;
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const nx = -(after.y - before.y) / length;
    const ny = (after.x - before.x) / length;
    const { x, y, r } = centres[i]!;
    left.push({ x: x + nx * r, y: y + ny * r });
    right.push({ x: x - nx * r, y: y - ny * r });
  }
  const cap = (from: number, to: number): Vertex => {
    const tip = centres[from]!;
    const next = centres[to]!;
    const length = Math.hypot(tip.x - next.x, tip.y - next.y) || 1;
    return {
      x: tip.x + ((tip.x - next.x) / length) * tip.r,
      y: tip.y + ((tip.y - next.y) / length) * tip.r,
    };
  };
  const last = centres.length - 1;
  return {
    kind: "solid",
    role,
    form: "limb",
    points: [
      cap(0, 1),
      ...left,
      cap(last, last - 1),
      ...right.reverse(),
    ],
    joints: centres.map(({ x, y }) => ({ x, y })),
  };
}

export function line(
  t: Transform,
  role: Role,
  width: number,
  corners: readonly Readonly<[number, number]>[],
): Part {
  return {
    kind: "line",
    role,
    width,
    points: corners.map(([x, y]) => t(x, y)),
  };
}

export function eye(t: Transform, x: number, y: number, r: number): Part {
  const at = t(x, y);
  return { kind: "eye", x: at.x, y: at.y, r };
}
