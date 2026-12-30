// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Three-quarter and front poses for turning around. Each model is laid out in
// three dimensions (x forward, y down, z toward the viewer of the side pose) and
// projected at a yaw angle, so a turn shows the face instead of a squashed card.

import type { RigSpecies } from "./companion-art";
import { GAITS, type Rig } from "./companion-motion";
import {
  asLeg,
  blob,
  bodyTransform,
  eye,
  identity,
  limb,
  line,
  shape,
  tagged,
  type Corner,
  type Part,
  type PartTag,
  type Role,
  type Scene,
  type Vertex,
} from "./companion-parts";
import { footOf } from "./companion-species";
import { tailAngle, tailPointsInside } from "./tail-motion";

type Point3 = readonly [x: number, y: number, z: number];
type Joint3 = readonly [x: number, y: number, z: number, r: number];
type Corner3 = readonly [x: number, y: number, z: number, sharp?: 1];

type Piece = Readonly<{ depth: number; parts: readonly Part[] }>;

class Turntable {
  readonly pieces: Piece[] = [];
  private readonly cos: number;
  private readonly sin: number;
  private readonly pose;

  constructor(rig: Rig, yaw: number, lift = 0) {
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.pose = bodyTransform(rig, {
      lean: 0,
      bob: -Math.abs(Math.sin(rig.phase * Math.PI * 2)) * 0.8 * rig.moveWeight,
      lift,
    });
  }

  private screenX(x: number, z: number): number {
    return 15 + (x - 15) * this.cos - z * this.sin;
  }

  private depth(x: number, z: number): number {
    return (x - 15) * this.sin + z * this.cos;
  }

  // Posed screen point for anchors and the label.
  at([x, y, z]: Point3): Vertex {
    return this.pose(this.screenX(x, z), y);
  }

  private get frontal(): boolean {
    return this.sin > 0.95;
  }

  // The far side is shaded darker until the pose faces the viewer.
  sideRole(side: number, near: Role = "main", far: Role = "far"): Role {
    return side > 0 || this.frontal ? near : far;
  }

  // Seen from the front, hind legs stand a little wider than the front pair.
  hindZ(z: number): number {
    return this.frontal ? z * 1.65 : z;
  }

  private push(depth: number, ...parts: Part[]): void {
    this.pieces.push({ depth, parts });
  }

  // An ear and its lining move as one, so an ear never covers its own inside.
  ear(side: number, points: readonly Point3[], ...parts: Part[]): void {
    const depth =
      points.reduce((sum, [x, , z]) => sum + this.depth(x, z), 0) / points.length;
    this.push(depth - (side > 0 || this.frontal ? 0.5 : 1), ...parts);
  }

  outline(role: Role, corners: readonly Corner3[]): Part {
    return shape(
      this.pose,
      role,
      corners.map(([x, y, z, sharp]): Corner =>
        sharp === 1
          ? [this.screenX(x, z), y, 1]
          : [this.screenX(x, z), y],
      ),
    );
  }

  // A pointed ear or tuft that keeps its width at every angle: only its base
  // and tip move around the head.
  spike(role: Role, base: Point3, tip: Point3, halfWidth: number): Part {
    const bx = this.screenX(base[0], base[2]);
    return shape(this.pose, role, [
      [bx - halfWidth, base[1]],
      [this.screenX(tip[0], tip[2]), tip[1], 1],
      [bx + halfWidth, base[1] + 0.6],
    ]);
  }

  stroke(role: Role, width: number, points: readonly Point3[]): Part {
    return line(
      this.pose,
      role,
      width,
      points.map(([x, y, z]) => [this.screenX(x, z), y]),
    );
  }

  posedTube(role: Role, joints: readonly Joint3[]): Part {
    return limb(
      this.pose,
      role,
      joints.map(([x, y, z, r]) => [this.screenX(x, z), y, r]),
    );
  }

  // Parts lying on a flat front, drawn just above it.
  onPlane(plane: Point3, bias: number, ...parts: Part[]): void {
    this.push(this.depth(plane[0], plane[2]) + bias, ...parts);
  }

  eyeAt([x, y, z]: Point3, r: number): Part {
    return eye(this.pose, this.screenX(x, z), y, r);
  }

  private projectedBall(
    role: Role,
    [x, y, z]: Point3,
    rx: number,
    ry: number,
    rz: number,
    tufts: readonly Readonly<[number, number]>[] = [],
  ): Part {
    const width = Math.hypot(rx * this.cos, rz * this.sin);
    return blob(this.pose, role, this.screenX(x, z), y, width, ry, tufts);
  }

  ball(
    role: Role,
    centre: Point3,
    rx: number,
    ry: number,
    rz: number,
    tufts: readonly Readonly<[number, number]>[] = [],
    tag?: PartTag,
  ): void {
    const part = this.projectedBall(role, centre, rx, ry, rz, tufts);
    this.push(
      this.depth(centre[0], centre[2]),
      tag === undefined ? part : tagged(part, tag),
    );
  }

  // A tube follows the pose; a grounded one ignores it so feet stay put.
  tube(role: Role, joints: readonly Joint3[], grounded = false, tag?: PartTag): void {
    const depth =
      joints.reduce((sum, [x, , z]) => sum + this.depth(x, z), 0) /
      joints.length;
    const part = limb(
      grounded ? identity : this.pose,
      role,
      joints.map(([x, y, z, r]) => [this.screenX(x, z), y, r]),
    );
    // Only feet and legs stay grounded.
    this.push(depth, grounded ? asLeg(part) : tag === undefined ? part : tagged(part, tag));
  }

  // A two-segment leg from a posed hip to a foot on the ground.
  leg(
    role: Role,
    hip: Point3,
    foot: Readonly<{ x: number; y: number }>,
    z: number,
    r: number,
    paw: number,
  ): void {
    const top = this.at(hip);
    const ankle = { x: this.screenX(foot.x, z), y: foot.y - r };
    this.push(
      this.depth((hip[0] + foot.x) / 2, z),
      ...[
        limb(identity, role, [
          [top.x, top.y, r * 1.2],
          [(top.x + ankle.x) / 2, (top.y + ankle.y) / 2, r],
          [ankle.x, ankle.y, r * 0.9],
        ]),
        limb(identity, role, [
          [this.screenX(foot.x - 0.2, z), ankle.y, r * 1.1],
          [this.screenX(foot.x + paw, z), ankle.y + r * 0.15, r * 0.95],
        ]),
      ].map(asLeg),
    );
  }

  flat(role: Role, corners: readonly Corner3[], bias = 0, tag?: PartTag): void {
    const depth =
      corners.reduce((sum, [x, , z]) => sum + this.depth(x, z), 0) /
      corners.length;
    const part = shape(
      this.pose,
      role,
      corners.map(([x, y, z, sharp]): Corner =>
        sharp === 1
          ? [this.screenX(x, z), y, 1]
          : [this.screenX(x, z), y],
      ),
    );
    this.push(depth + bias, tag === undefined ? part : tagged(part, tag));
  }

  // Face details sit on the head: in front of it when they face the viewer,
  // behind it (and so hidden) when they have turned away.
  face(head: Point3, at: Point3, ...parts: Part[]): void {
    const facing = this.depth(at[0], at[2]) - this.depth(head[0], head[2]);
    this.push(this.depth(head[0], head[2]) + (facing > -0.6 ? 0.01 : -0.01), ...parts);
  }

  eyeOn(head: Point3, at: Point3, r: number): void {
    this.face(head, at, eye(this.pose, this.screenX(at[0], at[2]), at[1], r));
  }

  faceBall(
    head: Point3,
    role: Role,
    at: Point3,
    rx: number,
    ry: number,
    rz: number,
    tag?: PartTag,
  ): void {
    const part = this.projectedBall(role, at, rx, ry, rz);
    this.face(head, at, tag === undefined ? part : tagged(part, tag));
  }

  faceLine(head: Point3, role: Role, width: number, points: readonly Point3[]): void {
    const middle = points[Math.floor(points.length / 2)]!;
    this.face(
      head,
      middle,
      line(
        this.pose,
        role,
        width,
        points.map(([x, y, z]) => [this.screenX(x, z), y]),
      ),
    );
  }

  faceFlat(head: Point3, role: Role, corners: readonly Corner3[]): void {
    const [x, y, z] = corners[0]!;
    this.face(
      head,
      [x, y, z],
      shape(
        this.pose,
        role,
        corners.map(([cx, cy, cz, sharp]): Corner =>
          sharp === 1
            ? [this.screenX(cx, cz), cy, 1]
            : [this.screenX(cx, cz), cy],
        ),
      ),
    );
  }

  parts(): Part[] {
    return [...this.pieces]
      .sort((a, b) => a.depth - b.depth)
      .flatMap((piece) => piece.parts);
  }
}

type Built = Omit<Scene, "parts" | "feet" | "airborne">;
type Model = (table: Turntable, rig: Rig) => Built;

const SIDES = [1, -1] as const;

const cat: Model = (table, rig) => {
  const feet = [0, 1, 2, 3].map((i) => footOf("cat", rig, i));
  const head: Point3 = [20.4, 11.8, 0];
  const [hx, hy] = head;
  // Behind the far hip, curving out to the far side so head-on it shows beside
  // the body instead of standing up behind it.
  const carried = tailAngle(rig);
  const chain = tailPointsInside(
    [8, 18.4, -1],
    [1.8, 1.8, 1.8, 1.8, 1.8, 1.8],
    (s) => {
      const angle = carried(s);
      return { lift: angle.lift, swing: -angle.swing };
    },
    2.4,
  );
  const radii = [1.4, 1.35, 1.28, 1.2, 1.1, 1, 0.9];
  table.tube(
    "main",
    chain.map(([x, y, z], i) => [x, y, z - 4.4 * (i / 6) ** 2, radii[i]!]),
  );
  const hind = table.hindZ(2.4);
  table.leg(table.sideRole(-1), [10, 20, -hind], feet[0]!, -hind, 1.05, 0.7);
  table.leg(table.sideRole(-1), [17, 20, -2.6], feet[1]!, -2.6, 1, 0.7);
  table.leg("main", [11, 20.4, hind], feet[2]!, hind, 1.15, 0.8);
  table.leg("main", [18, 20.4, 2.6], feet[3]!, 2.6, 1.1, 0.8);
  table.ball("main", [12, 19.2, 0], 5.6, 4.1, 4.2, [], "torso");
  table.ball("main", [16.4, 18.2, 0], 3.9, 4.3, 4, [], "torso");
  table.ball("belly", [17.6, 19.8, 0], 2.8, 3.6, 3.4, [], "torso");
  table.ball("main", head, 5.1, 4.6, 5.6, [[0, 0.7], [180, 0.7]]);
  for (const side of SIDES) {
    const base: Point3 = [hx, hy - 3.2, side * 3.2];
    const tip: Point3 = [hx + 0.2, hy - 8.4, side * 4.6];
    table.ear(
      side,
      [base, tip],
      table.spike(table.sideRole(side), base, tip, 2.3),
      table.spike(
        "accent",
        [hx + 1.6, hy - 3.8, side * 3.3],
        [hx + 1.4, hy - 6.8, side * 4.3],
        1.1,
      ),
    );
    table.eyeOn(head, [hx + 3.9, hy - 0.7, side * 2.4], 1.3);
    table.faceLine(head, "dark", 0.22, [
      [hx + 4.4, hy + 1.9, side * 1.6],
      [hx + 3.4, hy + 1.6, side * 7.6],
    ]);
  }
  table.faceBall(head, "belly", [hx + 3.9, hy + 2.2, 0], 2.1, 1.7, 2.9);
  table.faceFlat(head, "accent", [
    [hx + 5.9, hy + 0.8, -0.8],
    [hx + 5.9, hy + 0.8, 0.8],
    [hx + 6.1, hy + 1.8, 0, 1],
  ]);
  table.faceLine(head, "dark", 0.3, [
    [hx + 5.4, hy + 3, -1.4],
    [hx + 6, hy + 2.4, -0.5],
    [hx + 6, hy + 1.8, 0],
    [hx + 6, hy + 2.4, 0.5],
    [hx + 5.4, hy + 3, 1.4],
  ]);
  return {
    label: table.at([17, 19.9, 0]),
    crown: table.at([hx, hy - 7, 0]),
    tail: table.at([chain.at(-1)![0], chain.at(-1)![1], chain.at(-1)![2] - 4.4]),
    anchors: {
      mouth: table.at([hx + 6, hy + 3, 0]),
      face: table.at([hx + 4, hy - 0.6, 0]),
      saddle: table.at([11, 15.4, 0]),
    },
  };
};

const fox: Model = (table, rig) => {
  const feet = [0, 1, 2, 3].map((i) => footOf("fox", rig, i));
  const head: Point3 = [20.2, 11.8, 0];
  const [hx, hy] = head;
  table.tube("main", [
    [8, 19, -1, 1.3],
    [4.6, 17, -4, 2.4],
    [3.6, 13.4, -6, 2.6],
    [5, 10.2, -6.4, 0.6],
  ]);
  table.tube("belly", [
    [4.2, 11.8, -6.2, 1.5],
    [5, 10.2, -6.4, 0.6],
  ]);
  const hind = table.hindZ(2.6);
  table.leg(table.sideRole(-1), [10, 20.5, -hind], feet[0]!, -hind, 1.15, 0.7);
  table.leg(table.sideRole(-1), [17, 20.5, -2.8], feet[1]!, -2.8, 1.1, 0.7);
  table.leg("main", [11, 20.8, hind], feet[2]!, hind, 1.2, 0.8);
  table.leg("main", [18, 20.8, 2.8], feet[3]!, 2.8, 1.15, 0.8);
  table.ball("main", [12.4, 19.4, 0], 6, 4.4, 4.4, [], "torso");
  table.ball("main", [16.4, 18.6, 0], 3.8, 4.4, 4.2, [], "torso");
  table.ball("belly", [17.8, 19.9, 0], 2.8, 3.8, 3.6, [], "torso");
  table.ball("main", head, 5, 4.9, 5.4, [[22.5, 1.6], [157.5, 1.6]]);
  for (const side of SIDES) {
    const base: Point3 = [hx - 0.2, hy - 3.4, side * 3.4];
    const tip: Point3 = [hx + 0.4, hy - 9.4, side * 5.4];
    table.ear(
      side,
      [base, tip],
      table.spike(table.sideRole(side), base, tip, 2.5),
      table.spike(
        "accent",
        [hx + 1.4, hy - 4, side * 3.6],
        [hx + 1.2, hy - 7.4, side * 4.8],
        1.2,
      ),
    );
    table.faceBall(head, "belly", [hx + 2.6, hy + 2.6, side * 2.8], 2.2, 2, 2.4);
    table.eyeOn(head, [hx + 4, hy - 0.8, side * 2.5], 1.2);
  }
  table.faceBall(head, "belly", [hx + 4.4, hy + 2.2, 0], 2.6, 2.1, 2.3);
  table.faceBall(head, "dark", [hx + 6.8, hy + 1.4, 0], 1, 0.85, 1.1);
  table.faceLine(head, "dark", 0.35, [
    [hx + 5.6, hy + 3.4, -1.2],
    [hx + 6.4, hy + 2.8, 0],
    [hx + 5.6, hy + 3.4, 1.2],
  ]);
  return {
    label: table.at([17, 20.1, 0]),
    crown: table.at([hx, hy - 7.6, 0]),
    tail: table.at([5, 10.2, -6.4]),
  };
};

const bunny: Model = (table, rig) => {
  const [hind, front] = [footOf("bunny", rig, 0), footOf("bunny", rig, 1)];
  const head: Point3 = [19.6, 12.6, 0];
  const [hx, hy] = head;
  table.ball("belly", [6.4, 18.6, 0], 2.3, 2.3, 2.3);
  for (const side of SIDES) {
    const z = side * table.hindZ(3.6) * 0.8;
    table.tube(
      table.sideRole(side),
      [
        [hind.x - 0.6, hind.y - 1.1, z, 1.3],
        [hind.x + 2.6, hind.y - 1, z, 1.1],
      ],
      true,
    );
    table.leg(table.sideRole(side), [17.6, 21, side * 2], front, side * 2, 1.05, 0.7);
  }
  table.ball("main", [12.6, 19.6, 0], 6, 4.9, 5, [], "torso");
  table.ball("belly", [17, 20.2, 0], 3, 4, 3.8, [], "torso");
  table.ball("main", head, 5, 4.8, 5.4);
  for (const side of SIDES) {
    const joints: readonly Joint3[] = [
      [hx - 0.4, hy - 3.8, side * 2.2, 1.3],
      [hx - 1, hy - 6.6, side * 3, 1.75],
      [hx - 1.4, hy - 9, side * 3.4, 0.9],
    ];
    table.ear(
      side,
      joints.map(([x, y, z]) => [x, y, z]),
      table.posedTube(table.sideRole(side), joints),
      table.stroke("accent", 0.9, [
        [hx + 0.6, hy - 5, side * 2.6],
        [hx, hy - 6.6, side * 3],
        [hx - 0.4, hy - 8.4, side * 3.3],
      ]),
    );
    table.eyeOn(head, [hx + 3.9, hy - 1, side * 2.3], 1.25);
    table.faceLine(head, "dark", 0.22, [
      [hx + 4.4, hy + 2.2, side * 1.5],
      [hx + 3.4, hy + 2, side * 6.8],
    ]);
  }
  table.faceBall(head, "belly", [hx + 3.8, hy + 2.3, 0], 1.8, 1.7, 2.6);
  table.faceBall(head, "accent", [hx + 5.4, hy + 1.3, 0], 0.7, 0.6, 0.9);
  return {
    label: table.at([16.6, 20.2, 0]),
    crown: table.at([hx, hy - 7.6, 0]),
    tail: table.at([6, 19, 0]),
  };
};

const penguin: Model = (table, rig) => {
  const head: Point3 = [16.4, 10.6, 0];
  const [hx, hy] = head;
  for (const side of SIDES) {
    const index = side > 0 ? 0 : 1;
    const foot = footOf("penguin", rig, index);
    const step = foot.x - GAITS.penguin.feet[index]!.x;
    table.tube(
      table.sideRole(side, "accent", "accentFar"),
      [
        [15 - 1 + step, foot.y - 1, side * 2.8, 1.05],
        [15 + 1.9 + step, foot.y - 0.9, side * 3.3, 0.9],
      ],
      true,
    );
    const flap = Math.sin(rig.timeSec * 9) * 0.8 * rig.moveWeight;
    table.tube(table.sideRole(side), [
      [14.6, 15, side * 5.6, 1.8],
      [14, 18.6 - flap, side * 7.4, 1.5],
      [13.6, 21.6 - flap * 1.6, side * 7.8, 0.6],
    ], false, "joined");
  }
  table.ball("main", [15, 18, 0], 6.4, 7, 6.6, [], "core");
  table.ball("belly", [17.4, 19.2, 0], 3.6, 5.4, 5, [], "core");
  table.ball("main", head, 5.2, 5, 5.4);
  table.faceBall(head, "belly", [hx + 2.4, hy + 0.9, 0], 2.6, 3.4, 4.2);
  for (const side of SIDES) {
    table.eyeOn(head, [hx + 4.6, hy - 0.5, side * 2], 1.1);
  }
  table.faceFlat(head, "accent", [
    [hx + 4.4, hy + 1, 0],
    [hx + 5, hy + 2.2, -1.9],
    [hx + 8.2, hy + 2.7, 0, 1],
    [hx + 5, hy + 2.2, 1.9],
  ]);
  return {
    label: table.at([17, 19.8, 0]),
    crown: table.at([hx, hy - 6, 0]),
    tail: table.at([9, 23, 0]),
  };
};

const owl: Model = (table, rig) => {
  const head: Point3 = [16.2, 9.8, 0];
  const [hx, hy] = head;
  for (const side of SIDES) {
    const index = side > 0 ? 0 : 1;
    const foot = footOf("owl", rig, index);
    const x = 15.4 + (foot.x - GAITS.owl.feet[index]!.x) * 0.5;
    const limbRole = table.sideRole(side, "accent", "accentFar");
    table.tube(
      limbRole,
      [
        [x, 20.6, side * 2.4, 0.9],
        [x, foot.y - 1, side * 2.8, 0.8],
      ],
      true,
    );
    table.tube(
      limbRole,
      [
        [x - 0.6, foot.y - 0.8, side * 2.8, 1],
        [x + 2.4, foot.y - 0.6, side * 3.4, 0.75],
      ],
      true,
    );
    table.tube("far", [
      [14.4, 14.8, side * 5, 1.8],
      [12.8, 18.8, side * 6.2, 2],
      [11, 22.2, side * 5.4, 0.5],
    ], false, "joined");
    table.ear(
      side,
      [
        [hx - 1.5, hy - 3, side * 4],
        [hx - 3, hy - 6.6, side * 9],
      ],
      tagged(
        table.spike(
          "far",
          [hx - 1.5, hy - 3, side * 4],
          [hx - 3, hy - 6.6, side * 9],
          1.7,
        ),
        "tuft",
      ),
    );
  }
  table.ball("main", [14.8, 17.8, 0], 5.6, 5.4, 6, [], "core");
  table.ball("belly", [17.2, 18.4, 0], 3.2, 4.4, 4.6, [], "core");
  table.ball("main", head, 6.2, 5.1, 7);
  for (const side of SIDES) {
    table.faceBall(head, "belly", [hx + 4.2, hy + 0.4, side * 3], 1.4, 3.4, 3.2, "disc");
    table.eyeOn(head, [hx + 5.6, hy + 0.3, side * 3], 1.65);
  }
  table.faceFlat(head, "far", [
    [hx + 5.6, hy - 3, -6, 1],
    [hx + 6, hy - 3, -2.4],
    [hx + 6.4, hy - 0.4, 0, 1],
    [hx + 6, hy - 3, 2.4],
    [hx + 5.6, hy - 3, 6, 1],
    [hx + 6, hy - 1.6, 2.2],
    [hx + 6.4, hy + 1.4, 0, 1],
    [hx + 6, hy - 1.6, -2.2],
  ]);
  table.faceFlat(head, "accent", [
    [hx + 6.2, hy + 0.9, 0],
    [hx + 6.4, hy + 2.2, -1.3],
    [hx + 6.6, hy + 4.4, 0, 1],
    [hx + 6.4, hy + 2.2, 1.3],
  ]);
  return {
    label: table.at([17, 19.2, 0]),
    crown: table.at([hx, hy - 6.6, 0]),
    tail: table.at([9, 23, 0]),
  };
};

const dragon: Model = (table, rig) => {
  const head: Point3 = [20.6, 11, 0];
  const [hx, hy] = head;
  const flap = Math.sin(rig.timeSec * 9) * 1.6 * rig.runWeight;
  table.tube("main", [
    [10, 21, -1, 2.3],
    [6, 23, -4, 1.7],
    [3.4, 21.6, -6, 1.1],
    [3, 18.6, -6.6, 0.5],
  ]);
  for (const side of SIDES) {
    table.flat(
      table.sideRole(side, "accent", "accentFar"),
      [
        [13.6, 16, side * 2.4],
        [12, 9.6 - flap, side * 6.4],
        [10.2, 4.8 - flap * 1.6, side * 10.4, 1],
        [10.6, 9.8 - flap, side * 9],
        [9, 11.4 - flap, side * 11.6, 1],
        [11, 13.2, side * 8.4],
        [10, 16.6 - flap * 0.6, side * 9.4, 1],
        [12, 16, side * 6],
        [13, 18, side * 2.4],
      ],
      -2,
    );
    table.leg(
      table.sideRole(side),
      [13, 21, side * 3],
      footOf("dragon", rig, side > 0 ? 0 : 1),
      side * 3,
      1.55,
      1,
    );
  }
  table.ball("main", [13.6, 19.4, 0], 5.8, 5, 5.2, [], "torso");
  table.ball("belly", [17, 20, 0], 3, 4.2, 3.8, [], "torso");
  table.tube("main", [
    [16.4, 17, 0, 2.4],
    [19, 13.6, 0, 2.4],
  ], false, "joined");
  table.ball("main", head, 4.6, 4.1, 5);
  for (const side of SIDES) {
    // Round horns keep their thickness at every angle.
    const horn: readonly Joint3[] = [
      [hx - 0.4, hy - 2.8, side * 2.2, 1.3],
      [hx - 1.4, hy - 5.4, side * 3.2, 0.8],
      [hx - 2, hy - 7.6, side * 4, 0.15],
    ];
    table.ear(
      side,
      horn.map(([x, y, z]) => [x, y, z]),
      table.posedTube("accent", horn),
    );
    table.eyeOn(head, [hx + 3.4, hy - 1, side * 2.4], 1.3);
    table.tube(table.sideRole(side), [
      [17.4, 17.6, side * 4, 1.1],
      [18.8, 19.6, side * 4.6, 0.9],
      [20, 19, side * 3.4, 0.7],
    ]);
  }
  table.faceBall(head, "main", [hx + 4, hy + 1.8, 0], 3.2, 2.4, 2.9);
  for (const side of SIDES) {
    table.faceBall(head, "dark", [hx + 6.8, hy + 0.9, side * 0.9], 0.45, 0.4, 0.45);
  }
  table.faceLine(head, "dark", 0.4, [
    [hx + 5.2, hy + 2.8, -2],
    [hx + 7, hy + 3.3, 0],
    [hx + 5.2, hy + 2.8, 2],
  ]);
  return {
    label: table.at([17, 20.2, 0]),
    crown: table.at([hx, hy - 7.5, 0]),
    tail: table.at([3, 18.6, -6.6]),
  };
};

const robot: Model = (table, rig) => {
  const head: Point3 = [16.2, 8, 0];
  const swing = Math.sin(rig.phase * Math.PI * 2) * rig.moveWeight;
  table.tube("far", [
    [15, 4.6, 0, 0.5],
    [15, 2.2, 0, 0.4],
  ]);
  table.ball("accent", [15, 1.9, 0], 1.15, 1.15, 1.15);
  for (const side of SIDES) {
    const index = side > 0 ? 0 : 1;
    const foot = footOf("robot", rig, index);
    const step = (foot.x - GAITS.robot.feet[index]!.x) * 0.6;
    table.leg(
      table.sideRole(side),
      [15.6, 21.2, side * 3],
      { x: 15 + step, y: foot.y },
      side * 3,
      1.3,
      1.4,
    );
    table.tube(
      table.sideRole(side, "accent", "accentFar"),
      [
        [14.4 + step, foot.y - 1.2, side * 3, 1.3],
        [17 + step, foot.y - 1.1, side * 3.4, 1.1],
      ],
      true,
    );
    const reach = 1.4 * swing * side;
    table.tube(table.sideRole(side), [
      [15.6, 14.4, side * 5.6, 1.2],
      [15.6 + reach, 17.4, side * 6.8, 0.9],
      [15.6 + reach * 1.8, 20, side * 7, 0.75],
    ]);
    table.ball(
      table.sideRole(side, "accent", "accentFar"),
      [15.6 + reach * 1.8, 20, side * 7],
      1.15,
      1.15,
      1.15,
    );
  }
  // Boxes: a side face and a front face, so three-quarters reads as a solid.
  table.flat("far", [
    [11, 13.4, 4.8],
    [20, 13.4, 4.8],
    [20, 20.6, 4.8],
    [11, 20.6, 4.8],
  ], 0, "core");
  table.flat(
    "main",
    [
      [20, 12.8, -5, 1],
      [20, 12.8, 5, 1],
      [20, 21, 4.6, 1],
      [20, 21, -4.6, 1],
    ],
    0.2,
    "core",
  );
  table.flat(
    "belly",
    [
      [20.4, 13.8, -3.7, 1],
      [20.4, 13.8, 3.7, 1],
      [20.4, 19.9, 3.7, 1],
      [20.4, 19.9, -3.7, 1],
    ],
    0.4,
    "core",
  );
  table.flat("far", [
    [10.4, 4.6, 5.6],
    [21.4, 4.6, 5.6],
    [21.4, 11.6, 5.6],
    [10.4, 11.6, 5.6],
  ]);
  table.flat(
    "main",
    [
      [21.4, 4.4, -5.8],
      [21.4, 4.4, 5.8],
      [21.4, 11.8, 5.8],
      [21.4, 11.8, -5.8],
    ],
    0.2,
  );
  for (const side of SIDES) {
    table.ball("accent", [15, 8, side * 7.2], 1.2, 1.9, 1.2);
  }
  // The visor lies on the head's front, so it is layered from that face.
  table.onPlane(
    [21.4, 8, 0],
    0.5,
    table.outline("dark", [
      [21.8, 5.8, -4.6],
      [21.8, 5.8, 4.6],
      [21.8, 10.2, 4.6],
      [21.8, 10.2, -4.6],
    ]),
    table.eyeAt([22.2, 8, -2.2], 1.1),
    table.eyeAt([22.2, 8, 2.2], 1.1),
  );
  return {
    label: table.at([20, 16.8, 0]),
    crown: table.at([16, 3, 0]),
    tail: table.at([11, 18, 0]),
  };
};

const ghost: Model = (table, rig) => {
  const wave = rig.timeSec * 8;
  const hem: Corner3[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const down = i % 2 === 0 ? 1.4 : -0.7;
    const y = 22.4 + down + Math.sin(wave - i * 0.9) * 0.7;
    const point: Corner3 = i % 2 === 0 ? [15, y, -7.2 + i * 1.8] : [15, y, -7.2 + i * 1.8, 1];
    hem.push(point);
  }
  const head: Point3 = [16, 10.8, 0];
  for (const side of SIDES) {
    table.tube(side > 0 ? "main" : "far", [
      [15, 16, side * 6.6, 1.7],
      [15, 17.4 - rig.dragY * 0.6, side * 10, 0.9],
    ]);
  }
  table.flat("main", [
    [15, 4.6, 0],
    [15, 6, -5.2],
    [15, 10.4, -7.8],
    ...hem,
    [15, 10.4, 7.8],
    [15, 6, 5.2],
  ], 0, "core");
  for (const side of SIDES) {
    table.faceBall(head, "accent", [21.6, 13.6, side * 4.6], 0.9, 0.9, 1.4);
    table.eyeOn(head, [22, 10.6, side * 2.5], 1.5);
  }
  table.faceBall(head, "dark", [22.4, 13.6, 0], 0.7, 0.8, 1);
  return {
    label: table.at([20, 18.4, 0]),
    crown: table.at([15, 3, 0]),
    tail: table.at([9, 23, 0]),
  };
};

const jellyfish: Model = (table, rig) => {
  const head: Point3 = [16, 9, 0];
  const tentacles: readonly Readonly<[number, number]>[] = [
    [13, -6], [17, -4], [12, -2], [18, 2], [13, 4], [17, 6],
  ];
  tentacles.forEach(([x, z], i) => {
    const wave = Math.sin(rig.timeSec * 5 + i * 1.7) * 1.1;
    table.tube(i % 2 === 0 ? "accentFar" : "accent", [
      [x, 15, z, 1.1],
      [x + wave * 0.6, 18.6, z + wave * 0.8, 0.9],
      [x - wave * 0.4, 21.4, z - wave * 0.6, 0.7],
      [x + wave, 23.8, z, 0.35],
    ]);
  });
  table.flat("main", [
    [15, 4, 0],
    [15, 5.8, -6.8],
    [15, 12.6, -9.4],
    [15, 16.4, -9, 1],
    [15, 15.2, -4.6],
    [15, 16.4, -2],
    [15, 15.2, 1],
    [15, 16.4, 4],
    [15, 15.2, 6.4],
    [15, 16.4, 9, 1],
    [15, 12.6, 9.4],
    [15, 5.8, 6.8],
  ], 0, "core");
  table.ball("belly", [19, 11.8, 0], 2.6, 3.6, 5.2, [], "core");
  for (const side of SIDES) {
    table.faceBall(head, "accent", [20, 13.6, side * 6.6], 0.8, 0.75, 1.1);
    table.eyeOn(head, [22, 6.8, side * 2.8], 1.05);
  }
  return {
    label: table.at([20, 11.8, 0]),
    crown: table.at([15, 3, 0]),
    tail: table.at([12, 22, 0]),
  };
};

const axolotl: Model = (table, rig) => {
  const head: Point3 = [20, 14.8, 0];
  const [hx, hy] = head;
  const feet = [0, 1, 2, 3].map((i) => footOf("axolotl", rig, i));
  const sway = Math.sin(rig.phase * Math.PI * 2) * 1.2 * rig.moveWeight;
  table.tube("main", [
    [10, 20.6, 0, 2.9],
    [6, 20.4 + sway * 0.5, -3, 1.7],
    [3.4, 19.4 + sway, -5, 0.4],
  ]);
  const hind = table.hindZ(3);
  table.leg(table.sideRole(-1), [10, 22, -hind], feet[0]!, -hind, 0.95, 0.7);
  table.leg(table.sideRole(-1), [17, 22, -3.4], feet[1]!, -3.4, 0.95, 0.7);
  table.leg("main", [11.4, 22.4, hind], feet[2]!, hind, 1.05, 0.8);
  table.leg("main", [18.4, 22.4, 3.4], feet[3]!, 3.4, 1.05, 0.8);
  table.ball("main", [13.2, 20.2, 0], 6, 4.2, 4.6, [], "torso");
  table.ball("belly", [17, 21, 0], 3.2, 3.2, 3.8, [], "torso");
  for (const side of SIDES) {
    const gills: readonly Readonly<[number, number, number]>[] = [
      [-3, -8, 8.6],
      [-0.4, -3.4, 11],
      [2.4, 0.6, 10],
    ];
    gills.forEach(([base, tip, reach], i) => {
      const flutter = Math.sin(rig.timeSec * 3 + i * 1.9) * 0.5 + rig.twitch;
      table.tube("accent", [
        [hx - 1, hy + base, side * 5, 1],
        [hx - 1.4, hy + (base + tip) / 2 + flutter * 0.4, side * (reach - 1.8), 1.1],
        [hx - 1.8, hy + tip + flutter, side * reach, 0.4],
      ]);
    });
  }
  table.ball("main", head, 5.4, 4.6, 6.6);
  for (const side of SIDES) {
    table.faceBall(head, "accent", [hx + 3.6, hy + 1.8, side * 4.6], 0.9, 0.8, 1.2);
    table.eyeOn(head, [hx + 4.8, hy - 1.2, side * 3.6], 1.05);
  }
  table.faceLine(head, "dark", 0.45, [
    [hx + 5, hy + 1.2, -2.6],
    [hx + 5.6, hy + 2.5, 0],
    [hx + 5, hy + 1.2, 2.6],
  ]);
  return {
    label: table.at([17, 20.9, 0]),
    crown: table.at([hx, hy - 6, 0]),
    tail: table.at([3.4, 19.4, -5]),
  };
};

const hummingbird: Model = (table, rig) => {
  const head: Point3 = [18.4, 11, 0];
  const [hx, hy] = head;
  const beat = Math.sin(rig.timeSec * Math.PI * 2 * 6.6);
  table.flat("accent", [
    [11, 18, 0],
    [6, 21.4, -4, 1],
    [9, 21.4, 0],
    [6, 23.4, 4, 1],
    [12.6, 21.4, 0],
  ], -1);
  for (const side of SIDES) {
    table.flat(
      table.sideRole(side, "accent", "accentFar"),
      [
        [15.6, 14.6, side * 3],
        [13.6, 12 - beat * 4, side * 8],
        [11, 10.6 - beat * 6.6, side * 12.4, 1],
        [12.4, 14 - beat * 4, side * 9.4],
        [13, 17 - beat * 1.6, side * 6, 1],
        [14.4, 17, side * 3],
      ],
      -1,
    );
    table.tube("dark", [
      [15, 21, side * 1.6, 0.35],
      [15.2, 23.4, side * 2, 0.35],
    ]);
  }
  table.ball("main", [14.8, 17.2, 0], 5, 4.8, 4.4, [], "core");
  table.ball("belly", [16.8, 18, 0], 3, 3.6, 3.4, [], "core");
  table.ball("main", head, 4.1, 3.9, 4.3, [[270, 0.9]]);
  table.faceBall(head, "belly", [hx + 2.6, hy + 2, 0], 1.9, 1.7, 3);
  for (const side of SIDES) {
    table.eyeOn(head, [hx + 3, hy - 0.7, side * 2], 1.05);
  }
  table.faceFlat(head, "dark", [
    [hx + 3.6, hy - 0.2, -0.9],
    [hx + 3.6, hy - 0.2, 0.9],
    [hx + 10.4, hy + 2.6, 0, 1],
  ]);
  return {
    label: table.at([17, 17.8, 0]),
    crown: table.at([hx, hy - 6, 0]),
    tail: table.at([6, 22, 0]),
  };
};

const MODELS: Readonly<Record<RigSpecies, Model>> = {
  cat,
  fox,
  bunny,
  penguin,
  owl,
  dragon,
  robot,
  ghost,
  jellyfish,
  axolotl,
  hummingbird,
};

const FLOAT_LIFT: Partial<Record<RigSpecies, number>> = {
  ghost: 1.8,
  jellyfish: 1.4,
  hummingbird: 2.4,
};

// Grounded species whose side pose stands tall on long legs.
const STANCE_LIFT: Partial<Record<RigSpecies, number>> = {
  owl: 1.3,
  robot: 1.4,
};

// yaw is the angle away from the side pose: PI/4 three-quarter, PI/2 front.
export function buildTurnScene(
  species: RigSpecies,
  rig: Rig,
  yaw: number,
): Scene {
  const table = new Turntable(
    rig,
    yaw,
    FLOAT_LIFT[species] ?? STANCE_LIFT[species] ?? 0,
  );
  const built = MODELS[species](table, rig);
  return {
    ...built,
    parts: table.parts(),
    feet: rig.feet,
    airborne: FLOAT_LIFT[species] !== undefined,
  };
}
