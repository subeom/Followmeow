// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The creatures that need more than fur: a scaled dragon, a brushed-metal
// robot, a translucent ghost and a moon jelly. Motion follows the drawn rigs.

import { bodyTransform, clamp, ease, frac, rotateAbout, TAU } from "./companion-parts";
import type { Rig } from "./companion-motion";
import { breathe, footOf, gaitBob, stepBob } from "./companion-species";
import {
  add,
  ball,
  box,
  cone,
  dome,
  eyeBalls,
  eyeOpen,
  flattened,
  frame,
  inFrame,
  joint,
  lerp,
  MARKS,
  naturalColors,
  pair,
  place,
  SHAPE,
  sheet,
  SLOT,
  SURFACE,
  type PhotoColors,
  type PhotoModel,
  type PhotoPrimitive,
  type Vec3,
} from "./photo-kit";

const open = (rig: Rig): number =>
  eyeOpen(
    rig.blink,
    rig.stoppedAgo < 0.9 && rig.moveWeight < 0.5,
    rig.idleFor > 14,
    rig.startledAgo < 0.6,
  );

const restTime = (rig: Rig): number =>
  rig.moveWeight > 0.05 ? rig.timeSec : Math.floor(rig.timeSec * 10) / 10;

const labelAt = (at: Vec3, rig: Rig, depth: number): Vec3 =>
  add(at, [0, (1 - Math.abs(rig.facing)) * 2.4, depth * rig.facing]);

const DRAGON: PhotoColors = [
  "#3f7a48",
  "#c9b879",
  "#224a2c",
  "#a34a2a",
  "#122016",
  "#9a4a3a",
  "#e2bf2c",
];

export function buildDragon(rig: Rig, tint: string | null): PhotoModel {
  const fly = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight;
  const time = restTime(rig);
  const beat = Math.sin(rig.phase * TAU);
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig, 0.035, 1.6),
    lean: rig.lean * 0.5 + beat * 0.08 * move,
    bob: gaitBob(rig, 1, 0) + beat * 1.1 * fly,
    lift: fly * 2.6,
  });
  const stride = stepBob(rig, move * (1 - fly));
  const headT = rotateAbout(
    t,
    { x: 18, y: 17 },
    -rig.look * 0.25 + Math.sin(rig.phase * TAU * 2 - 1.2) * 0.07 * move * (1 - fly),
    stride.x,
    -rig.dragY * 0.35 - beat * 0.4 * fly + stride.y,
  );
  const near = footOf("dragon", rig, 0);
  const far = footOf("dragon", rig, 1);
  const flapAngle =
    beat * 0.75 * fly +
    Math.sin(time * 1.6) * 0.1 * (1 - move) +
    Math.sin(rig.phase * TAU * 2) * 0.12 * move * (1 - fly) +
    rig.dragY * 0.08;

  const hip = place(t, 11.4, 20.2);
  const chest = place(t, 16.2, 18.4);
  const head = frame(place(headT, 20.4, 11.2), (0.45 + rig.look * 0.4) * rig.facing, 0.14 - rig.look * 0.1);
  const scales = { surface: SURFACE.scale, marks: MARKS.plates };
  const hide = { surface: SURFACE.scale };
  const horn = { surface: SURFACE.keratin, slot: SLOT.pale };
  const prims: PhotoPrimitive[] = [
    cone(hip, chest, 4.5, 4.15, { ...scales, blend: 1.4, core: true }),
    cone(place(t, 16.6, 17), place(t, 19.3, 13.4), 2.55, 2.3, { ...scales, blend: 1.3, joined: true }),
    ball(head.origin, 3.15, { ...hide, blend: 0.9 }),
    cone(inFrame(head, 1.4, -0.5, 0), inFrame(head, 5.4, -1.15, 0), 2.15, 1.3, { ...hide, blend: 0.8 }),
    cone(inFrame(head, 1.1, -2.05, 0), inFrame(head, 5, -2.35, 0), 1.2, 0.65, { ...hide, slot: SLOT.pale, blend: 0.45 }),
    ball(inFrame(head, 6.45, -0.45, 0.55), 0.3, { surface: SURFACE.matte, slot: SLOT.dark }),
    ball(inFrame(head, 6.45, -0.45, -0.55), 0.3, { surface: SURFACE.matte, slot: SLOT.dark }),
  ];
  for (const side of [-1, 1] as const) {
    prims.push(
      // Mouth line, brow ridge and backswept horns.
      cone(inFrame(head, 6.1, -1.75, side * 0.5), inFrame(head, 1.9, -1.55, side * 2.05), 0.09, 0.08, {
        surface: SURFACE.matte, slot: SLOT.dark,
      }),
      cone(inFrame(head, 0.7, 2.05, side * 2), inFrame(head, 3, 1.75, side * 1.6), 0.75, 0.45, { ...hide, slot: SLOT.stripe, blend: 0.5 }),
      cone(inFrame(head, -0.6, 2.3, side * 1.5), inFrame(head, -3.9, 4.9 + rig.dragX * 0.1, side * 2.5), 0.8, 0.07, { ...horn, blend: 0.3 }),
    );
  }
  const eyes = pair(head, 2.1, 0.9, 2.15, { radius: 0.92, open: open(rig), pupil: 0.14, outward: 0.6 });
  prims.push(...eyeBalls(eyes));

  // Spines down the back.
  const spine: Vec3[] = [
    place(t, 17.4, 14.4),
    place(t, 15.6, 13.9),
    place(t, 13.2, 15),
    place(t, 10.8, 15.9),
    place(t, 8.4, 19),
  ];
  for (const at of spine) {
    prims.push(cone(at, add(at, [-0.75, -1.5, 0]), 0.5, 0.05, { surface: SURFACE.keratin, slot: SLOT.accent, blend: 0.3 }));
  }

  // Wings: a bone to the tip and fingers with leathery membrane between.
  for (const side of [-1, 1] as const) {
    const pivot: readonly [number, number] = [13, 16];
    const c = Math.cos(flapAngle);
    const s = Math.sin(flapAngle);
    const wing = (x: number, y: number): Vec3 => {
      const dx = x - pivot[0];
      const dy = y - pivot[1];
      const reach = Math.hypot(dx, dy);
      return place(t, pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c, side * (3.2 + reach * 0.34));
    };
    const root = wing(13.2, 15.8);
    const elbow = wing(11.4, 9.8);
    const tip = wing(9.2 - fly, 5 - fly);
    const fingers = [wing(4.4 - fly * 1.5, 9.8), wing(4 - fly, 15.4)];
    const bone = { surface: SURFACE.scale, slot: SLOT.stripe };
    const skin = { surface: SURFACE.skin, slot: SLOT.accent, blend: 0.25 };
    prims.push(
      cone(root, elbow, 0.85, 0.55, { ...bone, blend: 0.6 }),
      cone(elbow, tip, 0.55, 0.18, { ...bone, blend: 0.3 }),
      cone(elbow, fingers[0]!, 0.3, 0.1, { ...bone, blend: 0.2 }),
      cone(elbow, fingers[1]!, 0.3, 0.1, { ...bone, blend: 0.2 }),
      // Membrane stretched between the fingers, scalloped between their tips.
      ...[
        [tip, fingers[0]!],
        [fingers[0]!, fingers[1]!],
        [fingers[1]!, root],
      ].flatMap(([from, to]) => {
        const sag = lerp(lerp(from!, to!, 0.5), elbow, 0.22);
        return [sheet(elbow, from!, sag, 0.16, skin), sheet(elbow, sag, to!, 0.16, skin)];
      }),
    );
  }

  // Tail with an arrowhead spade.
  const sway = Math.sin(rig.phase * TAU - 1.8) * move + Math.sin(time * 1.7) * (1 - move);
  const tail: Vec3[] = [
    place(t, 10, 21),
    place(t, 6.4 + rig.dragX * 0.3, 23 + sway * 0.4, sway * 0.5),
    place(t, 3.6 + rig.dragX * 0.6, 22 + sway * 1.1 - rig.dragY * 0.4, sway),
    place(t, 2.6 + rig.dragX * 0.7, 19.4 + sway * 1.8 - rig.dragY * 0.8, sway * 1.4),
  ];
  prims.push(
    cone(tail[0]!, tail[1]!, 2.3, 1.65, { ...scales, blend: 1.1 }),
    cone(tail[1]!, tail[2]!, 1.65, 1.05, { ...scales, blend: 0.8 }),
    cone(tail[2]!, tail[3]!, 1.05, 0.5, { ...hide, blend: 0.5 }),
    flattened(cone(add(tail[3]!, [0.1, 0.2, 0]), add(tail[3]!, [0.3, -2.4, 0]), 1.25, 0.08, { surface: SURFACE.keratin, slot: SLOT.accent, blend: 0.2 }), SHAPE.flatSide, 0.35),
  );

  const claw = { surface: SURFACE.keratin, slot: SLOT.dark };
  for (const [step, side, hipX] of [
    [far, -1, 11.6],
    [near, 1, 13.8],
  ] as const) {
    const root = place(t, hipX, 21, side * 3);
    const paw: Vec3 = [step.x - 2.5 * fly, step.y - 0.9 - 3.6 * fly, side * 2.9];
    const hock = add(paw, [-1.2, -1.9, 0]);
    const knee = joint(root, hock, 2.7, 2.4, 1);
    prims.push(
      cone(root, knee, 2.1, 1.25, { ...hide, blend: 1.1, joined: true }),
      cone(knee, hock, 1.2, 0.8, { ...hide, blend: 0.5, leg: true }),
      cone(hock, paw, 0.8, 0.85, { ...hide, blend: 0.4, leg: true }),
      cone(paw, add(paw, [1.6, 0.15, 0]), 0.85, 0.65, { ...hide, blend: 0.35, leg: true }),
    );
    for (const spread of [-0.6, 0, 0.6]) {
      prims.push(cone(add(paw, [1.9, 0.25, spread]), add(paw, [2.7, 0.65, spread * 1.15]), 0.3, 0.04, { ...claw, leg: true }));
    }
    // Little arms reaching forward.
    const hand = place(t, 22, 19 + beat * 0.9 * move, side * 2.9);
    prims.push(
      cone(place(t, 18.4, 18.2, side * 3), place(t, 20.6, 19.8 + beat * 0.7 * move, side * 3.2), 1.05, 0.8, { ...hide, blend: 0.6 }),
      cone(place(t, 20.6, 19.8 + beat * 0.7 * move, side * 3.2), hand, 0.8, 0.6, { ...hide, blend: 0.4 }),
    );
  }
  const colors = naturalColors(tint, DRAGON);
  return {
    prims,
    eyes,
    whiskers: [],
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase: tail[0]!,
    colors,
    fuzz: 0,
    label: labelAt(place(t, 14.6, 19.8), rig, 4.2),
    under: colors[0],
    gel: 1,
    shadow: { x: 13, width: 11 * (1 - fly * 0.3) },
  };
}

const ROBOT: PhotoColors = [
  "#a9b3bd",
  "#dfe4e8",
  "#55606b",
  "#c8443a",
  "#141a22",
  "#8a949e",
  "#4ee8ff",
];

export function buildRobot(rig: Rig, tint: string | null): PhotoModel {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const swing = Math.sin(rig.phase * TAU) * move;
  const t = bodyTransform(rig, {
    squash: rig.squash * 0.5 + breathe(rig, 0.012, 4),
    lean: rig.lean * 0.9,
    bob: gaitBob(rig, 1.3, 1.6),
    lift: 1.4,
  });
  const headT = rotateAbout(
    t,
    { x: 15.5, y: 12 },
    Math.sin(rig.phase * TAU * 2) * 0.03 * move,
    rig.look * 1.4,
    -rig.dragY * 0.35,
  );
  // Screen roll of a segment, for boxes that tip with the body.
  const roll = (from: Vec3, to: Vec3): number => Math.atan2(to[0] - from[0], from[1] - to[1]);
  const lean = roll(place(t, 15.8, 20), place(t, 15.8, 14));
  const tilt = roll(place(headT, 16.2, 10), place(headT, 16.2, 5));
  const side = rig.facing;
  const metal = { surface: SURFACE.metal };
  const joints = { surface: SURFACE.metal, slot: SLOT.stripe };
  const paint = { surface: SURFACE.metal, slot: SLOT.accent };
  const prims: PhotoPrimitive[] = [
    box(place(t, 15.8, 17), [4.6, 4.1, 3.6], 1.15, lean, { ...metal, marks: MARKS.seams, core: true }),
    box(place(t, 15.8, 16.9, 3.55 * side), [3.5, 3.1, 0.35], 0.3, lean, { surface: SURFACE.metal, slot: SLOT.pale, core: true }),
    box(place(t, 15.8, 21.7), [3.2, 1, 2.8], 0.6, lean, { ...joints, core: true }),
    cone(place(t, 15.8, 13), place(t, 15.8, 10.8), 1.4, 1.4, joints),
    box(place(headT, 16.2, 8), [5.6, 3.6, 4.2], 1.6, tilt, { ...metal, marks: MARKS.seams }),
    box(place(headT, 19.2, 8, 2 * side), [3.1, 1.85, 2.75], 0.85, tilt, { surface: SURFACE.keratin, slot: SLOT.dark }),
    cone(place(headT, 10.7, 8, 2.4), place(headT, 9.7, 8, 2.4), 1.55, 1.4, paint),
    cone(place(headT, 10.7, 8, -2.4), place(headT, 9.7, 8, -2.4), 1.55, 1.4, paint),
  ];
  // Glowing lens eyes that blink by narrowing.
  const lid = Math.max(0.16, Math.min(1, open(rig)));
  const lens = { surface: SURFACE.glow, slot: SLOT.iris };
  prims.push(
    flattened(ball(place(headT, 18.3, 7.9, 4.75 * side), 0.85, lens), SHAPE.flatUp, lid),
    flattened(ball(place(headT, 22.2, 7.9, 1.6 * side), 0.85, lens), SHAPE.flatUp, lid),
  );
  const wobble = rig.dragX * 0.9;
  const bulb = place(t, 15 + wobble * 1.4, 2.2 + rig.dragY * 0.5);
  prims.push(
    cone(place(t, 15, 4.6), bulb, 0.3, 0.25, joints),
    ball(bulb, 0.95, { surface: SURFACE.glow, slot: SLOT.accent }),
  );
  const reach = 0.75 + run * 0.35;
  for (const [sideZ, angle] of [
    [1, swing * reach - 0.45],
    [-1, -swing * reach + 0.45],
  ] as const) {
    const bend = 0.35 + run;
    const z = sideZ * 5;
    const shoulder = place(t, 15.4 - sideZ * 0.6, 14.4, z);
    const elbow = place(t, 15.4 - sideZ * 0.6 + Math.sin(angle) * 3.2, 14.6 + Math.cos(angle) * 3.2, z);
    const hand = place(
      t,
      15.4 - sideZ * 0.6 + Math.sin(angle) * 3.2 + Math.sin(angle + bend) * 3,
      14.6 + Math.cos(angle) * 3.2 + Math.cos(angle + bend) * 3,
      z,
    );
    prims.push(
      ball(shoulder, 1.35, joints),
      cone(shoulder, elbow, 0.82, 0.78, metal),
      ball(elbow, 0.92, joints),
      cone(elbow, hand, 0.75, 0.72, metal),
      ball(hand, 1.15, paint),
    );
  }
  let pawSum = 0;
  for (const [index, sideZ, hipX] of [
    [1, -1, 14.6],
    [0, 1, 16.6],
  ] as const) {
    const foot = footOf("robot", rig, index);
    pawSum += foot.x;
    const hip = place(t, hipX, 21.6, sideZ * 2.1);
    const ankle: Vec3 = [foot.x, foot.y - 1.7, sideZ * 2.2];
    const knee: Vec3 = [
      (hip[0] + foot.x) / 2 + 0.9 * (0.7 + foot.lifted * 1.6),
      (hip[1] + foot.y - 1.2) / 2 - foot.lifted * 0.4,
      sideZ * 2.2,
    ];
    prims.push(
      cone(hip, knee, 1.05, 0.9, { ...metal, leg: true }),
      ball(knee, 1.05, { ...joints, leg: true }),
      cone(knee, ankle, 0.92, 0.95, { ...metal, leg: true }),
      box([foot.x + 0.7, foot.y - 0.9, sideZ * 2.2], [2.1, 0.9, 1.35], 0.55, 0, { ...paint, leg: true }),
    );
  }
  const colors = naturalColors(tint, ROBOT);
  const panel: Vec3 = place(t, 15.8, 16.8);
  return {
    prims,
    eyes: [],
    whiskers: [],
    head: { origin: place(headT, 16.2, 8), forward: [1, 0, 0], up: [0, -1, 0] },
    hip: place(t, 15.8, 21.6),
    tailBase: place(t, 15.8, 21.6),
    colors,
    fuzz: 0,
    label: labelAt(panel, rig, 4.1),
    under: colors[1],
    gel: 1,
    shadow: { x: pawSum / 2, width: 8.5 },
  };
}

const GHOST: PhotoColors = [
  "#cfd9ff",
  "#f4f6ff",
  "#8c9ae0",
  "#f0a6c4",
  "#151a3a",
  "#dc9ab8",
  "#101430",
];

export function buildGhost(rig: Rig, tint: string | null): PhotoModel {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const float =
    Math.sin(rig.timeSec * 2.2) * 0.9 * (1 - move * 0.5) + Math.sin(rig.phase * TAU) * 0.8 * move;
  const t = bodyTransform(rig, {
    squash: rig.squash * 0.9 + Math.sin(rig.timeSec * 2.2 + 1.6) * 0.025,
    lean: rig.lean * 1.8,
    lift: 1.8 + float,
    pivot: { x: 15, y: 13 },
  });
  const wave = rig.timeSec * (3 + move * 5);
  const trail = -rig.dragX * (1.3 + run);
  const headT = rotateAbout(t, { x: 15.5, y: 14 }, -rig.look * 0.2, rig.look * 0.7);
  const top = place(t, 15.2, 11);
  const skirt = place(t, 15 - trail * 0.5, 18.2);
  const mist = { surface: SURFACE.gel };
  const prims: PhotoPrimitive[] = [
    ball(top, 6.5, { ...mist, blend: 2, core: true }),
    cone(top, skirt, 6.5, 6, { ...mist, blend: 2, core: true }),
  ];
  // The ragged hem waves as it drifts.
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * TAU;
    const root: Vec3 = add(skirt, [Math.cos(angle) * 4.2, 0.6, Math.sin(angle) * 4.2]);
    const tip = add(root, [
      -trail * 0.6 + Math.cos(angle) * 0.7,
      3.4 + Math.sin(wave - i * 0.9) * 0.85 - run * (0.5 - Math.cos(angle) * 0.5) * 1.6,
      Math.sin(angle) * 0.7,
    ]);
    prims.push(cone(root, tip, 2.1, 0.3, { ...mist, blend: 1.4, core: true }));
  }
  const arm = rig.dragY * 0.9 + Math.sin(wave * 0.7) * 0.6;
  for (const side of [-1, 1] as const) {
    const shoulder = place(t, 13.4, 16, side * 5);
    const hand = place(t, 9 - run * 0.6, 18 + arm * 1.3 * side - rig.twitch, side * 7);
    prims.push(cone(shoulder, hand, 1.7, 0.65, { ...mist, blend: 1.3 }));
  }
  const head = frame(place(headT, 15.6, 11), (0.75 + rig.look * 0.3) * rig.facing, 0);
  const lids = Math.max(0.1, Math.min(1.1, open(rig)));
  const hollow = { surface: SURFACE.matte, slot: SLOT.dark };
  for (const side of [-1, 1] as const) {
    // Hollows sunk into the face, narrowing to blink.
    prims.push(
      flattened(ball(inFrame(head, 5.75, 0.7, side * 1.95), 1.2, hollow), SHAPE.flatUp, lids),
    );
  }
  prims.push(
    flattened(ball(inFrame(head, 5.95, -1.75, 0), 0.72 + run * 0.45, hollow), SHAPE.flatHead, 0.7),
  );
  const colors = naturalColors(tint, GHOST);
  return {
    prims,
    eyes: [],
    whiskers: [],
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip: skirt,
    tailBase: skirt,
    colors,
    fuzz: 0.7,
    label: labelAt(place(t, 15, 18.4), rig, 6),
    under: colors[0],
    gel: 0.55,
    shadow: { x: 15, width: 8 },
  };
}

const JELLYFISH: PhotoColors = [
  "#9a78e4",
  "#e4d8fb",
  "#6a48b0",
  "#e98ccf",
  "#3d2d63",
  "#e86cc4",
  "#ffffff",
];

export function buildJellyfish(rig: Rig, tint: string | null): PhotoModel {
  const move = rig.moveWeight;
  const hz = 0.55 + move * (rig.cadenceHz - 0.55);
  const clock = move > 0.5 ? rig.phase : frac(rig.timeSec * hz);
  // A quick contraction and a long glide, like a real bell.
  const contract =
    clock < 0.3 ? Math.sin((clock / 0.3) * (Math.PI / 2)) : 1 - ease((clock - 0.3) / 0.7);
  const thrust = Math.sin(frac(clock - 0.18) * TAU);
  const t = bodyTransform(rig, {
    squash: rig.squash - contract * 0.06,
    lean: rig.lean * 1.3 + rig.runWeight * 0.1,
    lift: 1.4 + thrust * (0.9 + move * 0.5),
    pivot: { x: 15, y: 11 },
  });
  const rx = 9 * (1 - contract * 0.16);
  const ry = 7.6 * (1 + contract * 0.12);
  const rim = 15 - contract * 0.8;
  const centre = place(t, 15, rim - 2.2);
  const edge = place(t, 15, rim)[1];
  const prims: PhotoPrimitive[] = [
    dome(centre, rx, ry, edge, { surface: SURFACE.gel, marks: MARKS.gonads, core: true }),
  ];
  // Fine marginal tentacles around the rim and frilled oral arms below.
  const wave = (k: number, i: number): number =>
    Math.sin(rig.timeSec * (2.6 + move * 3) - k * 1.15 + i * 1.7);
  const strand = (
    root: readonly [number, number, number],
    length: number,
    radius: number,
    i: number,
    slot: number,
  ): void => {
    let previous: Vec3 | null = null;
    for (let k = 0; k <= 4; k += 1) {
      const u = k / 4;
      const point = place(
        t,
        root[0] + wave(k, i) * u * 1.2 + rig.dragX * u * u * 2,
        root[1] + u * length + rig.dragY * u * 0.6 - rig.runWeight * u * u * 3,
        root[2] + wave(k, i + 3) * u * 0.6,
      );
      if (previous !== null) {
        prims.push(
          cone(previous, point, radius * (1 - (u - 0.25) * 0.55), radius * (1 - u * 0.55), {
            surface: SURFACE.gel, slot, blend: 0.3,
          }),
        );
      }
      previous = point;
    }
  };
  for (let i = 0; i < 8; i += 1) {
    const angle = ((i + 0.5) / 8) * TAU;
    strand(
      [15 + Math.cos(angle) * rx * 0.82, rim - 0.4, Math.sin(angle) * rx * 0.72],
      8.2 - move * 0.8 + contract * 1.2,
      0.22,
      i,
      SLOT.coat,
    );
  }
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * TAU + 0.7;
    strand([15 + Math.cos(angle) * 1.8, rim - 1.2, Math.sin(angle) * 1.8], 7.4 + contract, 0.8, i + 9, SLOT.pink);
  }
  const colors = naturalColors(tint, JELLYFISH);
  return {
    prims,
    eyes: [],
    whiskers: [],
    head: { origin: centre, forward: [1, 0, 0], up: [0, -1, 0] },
    hip: centre,
    tailBase: centre,
    colors,
    fuzz: 0,
    label: labelAt(place(t, 15, rim - 3), rig, 6),
    under: colors[1],
    gel: 0.55,
    shadow: { x: 15, width: 8 },
  };
}
