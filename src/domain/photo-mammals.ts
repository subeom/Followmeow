// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The realistic fox, rabbit and axolotl. Each follows its drawn rig's motion:
// the fox's gallop, the rabbit's hop and the axolotl's swim.

import { frac, clamp, ease, rotateAbout, bodyTransform, TAU } from "./companion-parts";
import { type Rig } from "./companion-motion";
import {
  breathe,
  footOf,
  gaitBob,
  hopArc,
  legLoad,
  stepBob,
  walkWeight,
} from "./companion-species";
import {
  add,
  ball,
  cone,
  eyeBalls,
  eyeOpen,
  flattened,
  foreLeg,
  frame,
  hindLeg,
  inFrame,
  joint,
  lerp,
  MARKS,
  naturalColors,
  pair,
  place,
  SHAPE,
  SLOT,
  SURFACE,
  type PhotoColors,
  type PhotoModel,
  type PhotoPrimitive,
  type Vec3,
} from "./photo-kit";

const COS_BASE_YAW = Math.cos(0.26);
const PAW_OFFSET = [0.6, 0.6, -0.4, -0.4] as const;

// Head acting shared by these animals.
function acting(rig: Rig) {
  const wide = rig.startledAgo < 0.6;
  return {
    wide,
    open: eyeOpen(
      rig.blink,
      rig.stoppedAgo < 0.9 && rig.moveWeight < 0.5,
      rig.idleFor > 14,
      wide,
    ),
  };
}

// Idle sway and breathing step at 10 fps so a resting animal rarely redraws.
const restTime = (rig: Rig): number =>
  rig.moveWeight > 0.05 ? rig.timeSec : Math.floor(rig.timeSec * 10) / 10;

// Head-on the label drops to the chest, clear of the face.
const labelAt = (at: Vec3, rig: Rig, depth: number): Vec3 =>
  add(at, [0, (1 - Math.abs(rig.facing)) * 2.6, depth * rig.facing]);

const FOX: PhotoColors = [
  "#b9642e",
  "#eee6da",
  "#7a3a1c",
  "#3a2518",
  "#241813",
  "#c98b84",
  "#c98a22",
];

export function buildFox(rig: Rig, tint: string | null): PhotoModel {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const time = restTime(rig);
  const gallop = Math.sin(rig.phase * TAU) * run * move;
  const walk = walkWeight(rig);
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig) - gallop * 0.12,
    lean:
      rig.lean * 0.4 +
      Math.sin(rig.phase * TAU) * 0.11 * run +
      Math.sin(rig.phase * TAU * 2) * 0.035 * walk,
    bob: gaitBob(rig, 0.8, 1.5),
  });
  const stride = stepBob(rig, walk);
  const headT = rotateAbout(
    t,
    { x: 18, y: 17 },
    -rig.look * 0.22 + Math.sin(rig.phase * TAU * 2 - 1) * 0.04 * move,
    stride.x,
    -rig.look * 0.3 - rig.dragY * 0.25 + stride.y,
  );
  const hip = place(t, 10 - gallop * 0.8, 18.8 - legLoad(rig, "fox", 2) * walk * 0.7);
  const chest = place(t, 16.6 + gallop * 0.8, 18.3 - legLoad(rig, "fox", 3) * walk * 0.9);
  const middle = add(lerp(hip, chest, 0.5), [0, 0.6 - Math.max(0, -gallop) * 1.3, 0]);
  const head = frame(place(headT, 20.4, 12.3), (0.42 + rig.look * 0.45) * rig.facing, 0.1 - rig.look * 0.1);

  const coat = { marks: MARKS.countershade };
  const face = { marks: MARKS.foxFace };
  const pale = { slot: SLOT.pale };
  const prims: PhotoPrimitive[] = [
    cone(hip, middle, 3.1, 3.05, { ...coat, blend: 1.2, core: true }),
    cone(middle, chest, 3.05, 3.3, { ...coat, blend: 1.2, core: true }),
    ball(add(chest, [0.8, 1, 0]), 2.75, { ...pale, blend: 1.4, core: true }),
    cone(add(chest, [0.6, -1.2, 0]), inFrame(head, -0.8, -1.2, 0), 2.6, 2.3, { ...coat, blend: 1.3, joined: true }),
    ball(head.origin, 3.3, { ...face, blend: 0.9 }),
    ball(inFrame(head, 0.3, -1.25, 2.1), 1.7, { ...face, blend: 1 }),
    ball(inFrame(head, 0.3, -1.25, -2.1), 1.7, { ...face, blend: 1 }),
    cone(inFrame(head, 1.8, -0.55, 0), inFrame(head, 5.5, -1.3, 0), 1.5, 0.55, { ...face, blend: 0.9 }),
    cone(inFrame(head, 2, -1.45, 0.55), inFrame(head, 5.1, -1.65, 0.15), 0.9, 0.32, { ...pale, blend: 0.45 }),
    cone(inFrame(head, 2, -1.45, -0.55), inFrame(head, 5.1, -1.65, -0.15), 0.9, 0.32, { ...pale, blend: 0.45 }),
    ball(inFrame(head, 5.9, -1.15, 0), 0.55, { surface: SURFACE.keratin, slot: SLOT.dark, blend: 0.1 }),
    cone(inFrame(head, 5.3, -1.9, 0), inFrame(head, 3.3, -2.25, 0.85), 0.05, 0.04, {
      surface: SURFACE.matte, slot: SLOT.dark,
    }),
    cone(inFrame(head, 5.3, -1.9, 0), inFrame(head, 3.3, -2.25, -0.85), 0.05, 0.04, {
      surface: SURFACE.matte, slot: SLOT.dark,
    }),
  ];
  for (const side of [-1, 1] as const) {
    const back = run * 0.9 + (side > 0 ? rig.twitch * 0.5 : 0) - rig.dragX * 0.1;
    prims.push(
      flattened(
        cone(inFrame(head, -0.45, 2.2, side * 1.85), inFrame(head, -0.85 - back, 6.4 - back * 0.5, side * 2.8), 1.65, 0.16, { blend: 0.45 }),
        SHAPE.flatHead,
        0.5,
      ),
      flattened(
        cone(inFrame(head, 0.2, 2.65, side * 1.95), inFrame(head, -0.2 - back, 5.55 - back * 0.5, side * 2.6), 1, 0.1, {
          surface: SURFACE.fur, slot: SLOT.pale,
        }),
        SHAPE.flatHead,
        0.32,
      ),
      flattened(
        cone(inFrame(head, -0.65 - back, 5.6 - back * 0.5, side * 2.62), inFrame(head, -0.87 - back, 6.5 - back * 0.5, side * 2.83), 0.5, 0.15, {
          slot: SLOT.dark, blend: 0.2,
        }),
        SHAPE.flatHead,
        0.55,
      ),
    );
  }
  const { wide, open } = acting(rig);
  const eyes = pair(head, 2.15, 0.6, 1.5, { radius: 0.95, open, pupil: wide ? 0.5 : 0.17, outward: 0.4 });
  prims.push(...eyeBalls(eyes));
  const whiskers = ([-1, 1] as const).flatMap((side) =>
    [0.35, -0.35].map((tilt) => [
      inFrame(head, 5, -1.55 + tilt * 0.2, side * 0.5),
      inFrame(head, 5, -1.55 + tilt, side * 2),
      inFrame(head, 4.4, -1.8 + tilt * 2, side * 3.3),
    ]),
  );

  const socks = { marks: MARKS.socks };
  const paw = { slot: SLOT.dark };
  let pawSum = 0;
  for (let i = 0; i < 4; i += 1) {
    const foot = footOf("fox", rig, i);
    const side = i < 2 ? -1 : 1;
    const x = 15 + (foot.x + PAW_OFFSET[i]! - 15) / COS_BASE_YAW;
    pawSum += x;
    const at: Vec3 = [x, foot.y - 0.75, side * 1.8];
    if (i % 2 === 1) {
      prims.push(...foreLeg(add(chest, [0.3, 1.35, side * 1.8]), at, foot.lifted, 0.82, [3.15, 3.1], socks, paw));
    } else {
      const root = add(hip, [-0.2, 0.3, side * 1.85]);
      const hock = add(at, [-1.45 - 0.45 * foot.lifted, -2.3 + 0.4 * foot.lifted, 0]);
      prims.push(
        ...hindLeg(root, at, joint(root, hock, 3.35, 3.2, 1), hock, foot.lifted, 0.82, 2.1, socks, paw),
      );
    }
  }

  // A bushy brush with a white tip, streaming at a run.
  const wag = Math.sin(time * 2.1) * (1 - move * 0.6);
  const swing = Math.sin(rig.phase * TAU - 1.4) * move;
  const dx = rig.dragX * 0.35;
  const droop = run * 3.4;
  const tailBase = add(hip, [-2.1, -0.4, 0]);
  const sweep = (x: number, y: number, k: number): Vec3 => place(t, x, y, wag * k);
  const points: Vec3[] = [
    tailBase,
    sweep(5 + dx * 0.4, 17 + wag * 0.3 + droop * 0.3 - rig.dragY * 0.3, 0.3),
    sweep(3.8 + dx, 13.6 + wag + swing + droop - rig.dragY * 0.8, 0.8),
    sweep(5.2 + dx * 1.2, 10.4 + wag * 1.6 + swing * 1.6 + droop * 1.5 - rig.dragY, 1.4),
  ];
  const tipStart = lerp(points[2]!, points[3]!, 0.4);
  prims.push(
    cone(points[0]!, points[1]!, 1.2, 2.15, { blend: 0.9 }),
    cone(points[1]!, points[2]!, 2.15, 2.35, { blend: 0.9 }),
    cone(points[2]!, tipStart, 2.35, 1.85, { blend: 0.9 }),
    cone(tipStart, points[3]!, 1.85, 0.45, { slot: SLOT.pale, blend: 0.7 }),
  );
  const colors = naturalColors(tint, FOX);
  return {
    prims,
    eyes,
    whiskers,
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase,
    colors,
    fuzz: 0.36,
    label: labelAt(place(t, 13.8, 19.4), rig, 3.2),
    under: colors[0],
    gel: 1,
    shadow: { x: pawSum / 4, width: 9.5 },
  };
}

const BUNNY: PhotoColors = [
  "#a58d75",
  "#efe8de",
  "#6e5744",
  "#6b5a4e",
  "#2a1d17",
  "#d4948f",
  "#3a2415",
];

export function buildBunny(rig: Rig, tint: string | null): PhotoModel {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const air = hopArc(rig) * move;
  const p = frac(rig.phase);
  const crouch = p < rig.duty ? Math.sin((p / rig.duty) * Math.PI) * 0.15 * move : -0.09 * air;
  const t = bodyTransform(rig, {
    squash: rig.squash + crouch + breathe(rig, 0.03, 3.1),
    lean:
      rig.lean * 0.4 +
      (p < rig.duty ? 0.08 : Math.cos(((p - rig.duty) / (1 - rig.duty)) * Math.PI) * -0.2) * move,
    lift: air * (2.2 + run * 1.8),
  });
  const headT = rotateAbout(t, { x: 17, y: 17 }, -rig.look * 0.2, 0, -rig.look * 0.3 - rig.dragY * 0.2);
  const hind = footOf("bunny", rig, 0);
  const front = footOf("bunny", rig, 1);
  const footLift = air * (1.8 + run);
  const hindY = hind.y - footLift;
  const frontY = front.y - footLift * 0.7;
  const flop = rig.dragX * 0.8 - run * 2.6 * move;
  const bounce = rig.dragY * 0.9 - air * 0.8 + (p < rig.duty ? 1.2 * move : 0);

  const rump = place(t, 10.6, 19.3);
  const chest = place(t, 15.4, 19.3);
  const head = frame(place(headT, 19.8, 12.9), 0.38 * rig.facing, 0.08 - rig.look * 0.1);
  const coat = { marks: MARKS.countershade };
  const pale = { slot: SLOT.pale };
  const prims: PhotoPrimitive[] = [
    ball(rump, 4.45, { ...coat, blend: 1.4, core: true }),
    cone(rump, chest, 4.3, 3.7, { ...coat, blend: 1.4, core: true }),
    cone(add(chest, [0.8, -0.8, 0]), inFrame(head, -0.9, -1.3, 0), 3.2, 2.7, { ...coat, blend: 1.3, joined: true }),
    ball(head.origin, 3.65, { ...coat, blend: 0.9 }),
    ball(inFrame(head, 1.35, -1.25, 1.5), 1.9, { ...coat, blend: 0.9 }),
    ball(inFrame(head, 1.35, -1.25, -1.5), 1.9, { ...coat, blend: 0.9 }),
    ball(inFrame(head, 2.9, -1.2, 0.55), 1.05, { ...pale, blend: 0.6 }),
    ball(inFrame(head, 2.9, -1.2, -0.55), 1.05, { ...pale, blend: 0.6 }),
    ball(inFrame(head, 3.85, -0.7 + Math.sin(rig.timeSec * 13) * 0.08 * (1 - move), 0), 0.38, {
      surface: SURFACE.keratin, slot: SLOT.pink, blend: 0.2,
    }),
    cone(inFrame(head, 3.9, -1.1, 0), inFrame(head, 3.6, -1.75, 0.5), 0.045, 0.04, {
      surface: SURFACE.matte, slot: SLOT.dark,
    }),
    cone(inFrame(head, 3.9, -1.1, 0), inFrame(head, 3.6, -1.75, -0.5), 0.045, 0.04, {
      surface: SURFACE.matte, slot: SLOT.dark,
    }),
  ];
  // Long ears flop back in flight and spring up on landing.
  for (const side of [-1, 1] as const) {
    const root = inFrame(head, -0.5, 2.4, side * 1.5);
    const mid = add(root, [-0.6 + flop * 0.55, -3.1 + bounce * 0.4 + run * move, side * 0.35]);
    const tip = add(mid, [-0.35 + flop * 0.65 + rig.twitch * side * 0.5, -2.7 + bounce * 0.35 + run * 1.6 * move, side * 0.2]);
    prims.push(
      flattened(cone(root, mid, 1.05, 1.4, { blend: 0.4 }), SHAPE.flatSide, 0.55),
      flattened(cone(mid, tip, 1.4, 0.65, { blend: 0.4 }), SHAPE.flatSide, 0.55),
      flattened(
        cone(add(root, [0.2, -0.5, 0.6 * rig.facing]), add(mid, [-0.2, -1.4, 0.55 * rig.facing]), 0.72, 0.32, {
          surface: SURFACE.skin, slot: SLOT.pink,
        }),
        SHAPE.flatSide,
        0.3,
      ),
    );
  }
  const { open } = acting(rig);
  const eyes = pair(head, 1.75, 0.55, 2.75, { radius: 1.05, open, pupil: -0.82, outward: 1.1 });
  prims.push(...eyeBalls(eyes));
  const whiskers = ([-1, 1] as const).flatMap((side) =>
    [0.5, -0.05, -0.6].map((tilt) => [
      inFrame(head, 3.6, -1.15 + tilt * 0.25, side * 0.8),
      inFrame(head, 3.8, -1.15 + tilt, side * 2.8),
      inFrame(head, 3.4, -1.5 + tilt * 1.9, side * 4.6),
    ]),
  );

  // Strong hind feet push off flat; small forepaws catch the landing.
  for (const side of [-1, 1] as const) {
    const offset = side < 0 ? -0.6 : 0;
    const hipAt = place(t, 10, 22.4, side * 2.6);
    const footX = 15 + (hind.x + offset - 15) / COS_BASE_YAW;
    const heel: Vec3 = [footX - air * 1.8, hindY - 0.95 + air * 0.8, side * 2.7];
    const toe: Vec3 = [footX + 2.8 - air * 2.4, hindY - 0.95 + air * 1.4, side * 2.7];
    prims.push(
      ball(place(t, 9.9, 20.9, side * 2.3), 2.75, { ...coat, blend: 1.2, joined: true }),
      cone(hipAt, heel, 1.35, 1.05, { ...coat, blend: 0.6, leg: true }),
      cone(heel, toe, 1.05, 0.95, { ...pale, blend: 0.4, leg: true }),
    );
    const frontX = 15 + (front.x - (side < 0 ? 1.2 : 0) - 15) / COS_BASE_YAW;
    const wrist: Vec3 = [frontX - 0.2, frontY - 1.1, side * 1.5];
    prims.push(
      cone(place(t, 17.4, 20.8, side * 1.6), wrist, 1.45, 0.82, { ...coat, blend: 0.6, joined: true }),
      cone(wrist, [frontX + 0.7, frontY - 0.75, side * 1.5], 0.85, 0.75, { ...pale, blend: 0.3, leg: true }),
    );
  }
  const tail = place(t, 6.3, 18.6 - rig.dragY * 0.4);
  prims.push(ball(tail, 2.25, { ...pale, blend: 0.7 }));
  const colors = naturalColors(tint, BUNNY);
  return {
    prims,
    eyes,
    whiskers,
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip: rump,
    tailBase: tail,
    colors,
    fuzz: 0.36,
    label: labelAt(place(t, 13.4, 19.8), rig, 3.8),
    under: colors[0],
    gel: 1,
    shadow: { x: 13.5, width: 10 * (1 - air * 0.25) },
  };
}

const AXOLOTL: PhotoColors = [
  "#e6a49e",
  "#f4d3cc",
  "#a8606a",
  "#b83c55",
  "#4a2128",
  "#d2667a",
  "#160c10",
];

export function buildAxolotl(rig: Rig, tint: string | null): PhotoModel {
  const swim = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight;
  const time = restTime(rig);
  const wiggle = rig.phase * TAU;
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig),
    lean: rig.lean * 0.3 + Math.sin(wiggle) * 0.07 * swim,
    bob: gaitBob(rig, 0.5, 0) + Math.sin(wiggle - 0.8) * 0.8 * swim,
    lift: swim * 2.4,
  });
  const headT = rotateAbout(
    t,
    { x: 18, y: 20 },
    -rig.look * 0.18 - Math.sin(wiggle) * 0.08 * move,
    0,
    Math.sin(wiggle + 1.2) * 0.5 * swim,
  );
  const sway = (u: number): number =>
    Math.sin(wiggle * (move > 0.1 ? 1 : 0) + time * 2.4 * (1 - move) - u * 2.6) *
    (0.8 + move * 1.2) * u;
  const hip = place(t, 10, 21);
  const chest = place(t, 16, 20.4);
  const head = frame(place(headT, 20.2, 16), (0.55 + rig.look * 0.3) * rig.facing, 0.08);
  const skin = { surface: SURFACE.skin, marks: MARKS.speckles };
  const prims: PhotoPrimitive[] = [
    cone(hip, chest, 2.9, 3.5, { ...skin, blend: 1.5, core: true }),
    cone(add(chest, [0.6, -0.6, 0]), head.origin, 3.3, 3.2, { ...skin, blend: 1.6, joined: true }),
    ball(head.origin, 3.7, { ...skin, blend: 1.2 }),
    ball(inFrame(head, 0.2, -0.4, 2.2), 2.9, { ...skin, blend: 1.4 }),
    ball(inFrame(head, 0.2, -0.4, -2.2), 2.9, { ...skin, blend: 1.4 }),
    ball(inFrame(head, 2.1, -0.7, 0), 2.9, { ...skin, blend: 1.3 }),
    cone(inFrame(head, 4.85, -1.05, 0), inFrame(head, 3.9, -1.35, 2.4), 0.09, 0.06, {
      surface: SURFACE.matte, slot: SLOT.dark,
    }),
    cone(inFrame(head, 4.85, -1.05, 0), inFrame(head, 3.9, -1.35, -2.4), 0.09, 0.06, {
      surface: SURFACE.matte, slot: SLOT.dark,
    }),
  ];
  // Three feathery gills on each side, fluttering behind.
  const flutter = Math.sin(time * 3) * 0.5 + rig.dragY * 0.5 + rig.twitch;
  for (const side of [-1, 1] as const) {
    const stalks: readonly [Vec3, Vec3][] = [
      [inFrame(head, -1.4, 1.8, side * 3.1), inFrame(head, -3.4, 5.8, side * 4.6)],
      [inFrame(head, -1.9, 0.5, side * 3.8), inFrame(head, -5.2, 2.6, side * 5.3)],
      [inFrame(head, -2, -0.9, side * 3.6), inFrame(head, -5, -1.2, side * 5)],
    ];
    stalks.forEach(([root, rest], i) => {
      const tip = add(rest, [rig.dragX * 0.9, flutter * (i === 2 ? -0.6 : 0.8), 0]);
      const gill = { surface: SURFACE.skin, slot: SLOT.accent };
      prims.push(cone(root, tip, 0.7, 0.18, { ...gill, blend: 0.5 }));
      // Feathery filaments fringe each stalk, above and below in turn.
      for (const [at, dx, dy] of [
        [0.38, -1.05, -0.55],
        [0.6, -0.35, 1.1],
        [0.82, -0.9, -0.45],
      ] as const) {
        const from = lerp(root, tip, at);
        prims.push(
          cone(from, add(from, [dx * (1.2 - at * 0.45), dy * (1.2 - at * 0.45), side * 0.25]), 0.24, 0.07, {
            ...gill,
            slot: SLOT.pink,
            blend: 0.18,
          }),
        );
      }
    });
  }
  const { open } = acting(rig);
  const eyes = pair(head, 3.9, 0.75, 2.5, { radius: 0.66, open, pupil: -0.92, outward: 0.6 });
  prims.push(...eyeBalls(eyes));

  const toes = { surface: SURFACE.skin, blend: 0.3 };
  const hips = [9.4, 17.4, 11, 18.8] as const;
  for (let i = 0; i < 4; i += 1) {
    const foot = footOf("axolotl", rig, i);
    const side = i < 2 ? -1 : 1;
    const x = foot.x - swim * 2.6;
    const paw: Vec3 = [x, foot.y - swim * 2.8 - 0.55, side * 3.1];
    prims.push(cone(place(t, hips[i]!, 21.6, side * 2.3), paw, 1.05, 0.65, { ...skin, blend: 0.6, leg: true }));
    for (const spread of [-0.55, 0, 0.55]) {
      prims.push(cone(paw, add(paw, [0.95, 0.15, spread]), 0.34, 0.18, { ...toes, leg: true }));
    }
  }

  // The long finned tail ripples from the body outward.
  const mid = place(t, 6 + rig.dragX * 0.2, 20.4 + sway(0.55));
  const end = place(t, 3 + rig.dragX * 0.4, 19.4 + sway(0.95));
  const fin = { surface: SURFACE.skin, slot: SLOT.pink };
  prims.push(
    cone(hip, mid, 2.7, 1.6, { ...skin, blend: 1.2 }),
    cone(mid, end, 1.6, 0.4, { ...skin, blend: 0.8 }),
    flattened(cone(add(hip, [-0.6, -0.8, 0]), add(mid, [0, -0.6, 0]), 2.2, 1.9, { ...fin, blend: 0.6 }), SHAPE.flatSide, 0.22),
    flattened(cone(add(mid, [0, -0.6, 0]), add(end, [-0.3, -0.3, 0]), 1.9, 0.45, { ...fin, blend: 0.4 }), SHAPE.flatSide, 0.22),
  );
  const colors = naturalColors(tint, AXOLOTL);
  return {
    prims,
    eyes,
    whiskers: [],
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase: hip,
    colors,
    fuzz: 0,
    label: labelAt(place(t, 13.6, 20.8), rig, 3.2),
    under: colors[0],
    gel: 1,
    shadow: { x: 13.5, width: 10 * (1 - swim * 0.3) },
  };
}
