// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The realistic penguin (an emperor), owl (an eagle owl) and hummingbird.
// Waddle and belly slide, strut and flight, hover and wingbeats follow the
// drawn rigs.

import { bodyTransform, clamp, ease, mixNumber, rotateAbout, TAU } from "./companion-parts";
import type { Rig } from "./companion-motion";
import { breathe, footOf, gaitBob } from "./companion-species";
import {
  add,
  ball,
  cone,
  eyeBalls,
  eyeOpen,
  flattened,
  frame,
  inFrame,
  lerp,
  MARKS,
  naturalColors,
  pair,
  place,
  SHAPE,
  sheet,
  SLOT,
  SURFACE,
  type PhotoBlur,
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
  add(at, [0, (1 - Math.abs(rig.facing)) * 2.2, depth * rig.facing]);

const PENGUIN: PhotoColors = [
  "#22262d",
  "#ecede6",
  "#3c4652",
  "#e89a24",
  "#15161a",
  "#d8a050",
  "#24170e",
];

export function buildPenguin(rig: Rig, tint: string | null): PhotoModel {
  const slide = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight * (1 - slide);
  const waddle = Math.sin(rig.phase * TAU) * 0.17 * move;
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig),
    lean: waddle + rig.lean * 0.2 * (1 - slide) + slide * 1.3,
    bob: -Math.abs(Math.cos(rig.phase * TAU)) * 0.8 * move + slide * 2.2,
    pivot: { x: 15, y: 20.5 },
  });
  const headT = rotateAbout(
    t,
    { x: 15.5, y: 14 },
    -waddle * 0.6 - rig.look * 0.3 - slide * 1.05,
    -slide * 0.4,
    -rig.dragY * 0.2,
  );
  const near = footOf("penguin", rig, 0);
  const far = footOf("penguin", rig, 1);
  const flap =
    Math.sin(rig.phase * TAU + 0.6) * 1.2 * move +
    Math.sin(restTime(rig) * 2) * 0.3 * (1 - rig.moveWeight) +
    rig.twitch * 2 +
    Math.max(0, -rig.squash) * 14;
  const paddle = Math.sin(rig.timeSec * 11) * 1.6 * slide;

  const hip = place(t, 15, 20.4);
  const chest = place(t, 15.7, 14.8);
  const head = frame(place(headT, 16.2, 10.4 - slide * 2.2), (0.5 + rig.look * 0.4) * rig.facing, 0.12 - rig.look * 0.1);
  const front = { surface: SURFACE.feather, marks: MARKS.paleFront };
  const dark = { surface: SURFACE.feather };
  const prims: PhotoPrimitive[] = [
    cone(hip, chest, 5.55 - slide * 0.8, 3.9 - slide * 0.4, { ...front, blend: 1.6, core: true }),
    ball(place(t, 15.2, 18.2), 5.5 - slide * 0.9, { ...front, blend: 2, core: true }),
    cone(chest, head.origin, 3.8, 3.4, { ...front, blend: 1.5 }),
    ball(head.origin, 3.65, { ...dark, blend: 0.9 }),
    // The emperor's golden ear patches and throat.
    ball(inFrame(head, -0.3, -1.3, 2.75), 1.35, { surface: SURFACE.feather, slot: SLOT.accent, blend: 1.2 }),
    ball(inFrame(head, -0.3, -1.3, -2.75), 1.35, { surface: SURFACE.feather, slot: SLOT.accent, blend: 1.2 }),
    ball(inFrame(head, 1.2, -2.9, 0), 2.1, { surface: SURFACE.feather, slot: SLOT.pale, blend: 1.4 }),
    cone(inFrame(head, 2.9, -0.25, 0), inFrame(head, 7.4, -1.15, 0), 1.15, 0.16, {
      surface: SURFACE.keratin, slot: SLOT.dark, blend: 0.4,
    }),
    cone(inFrame(head, 2.7, -1, 0), inFrame(head, 6, -1.45, 0), 0.62, 0.12, {
      surface: SURFACE.keratin, slot: SLOT.pink, blend: 0.2,
    }),
    cone(place(t, 11.4, 21.4), place(t, 8.4, 23.6), 1.6, 0.45, { ...dark, blend: 1 }),
  ];
  // Flippers: held out for balance, rowing on the belly slide.
  for (const side of [-1, 1] as const) {
    const shoulder = place(t, 14.9, 14.3, side * 4.2);
    const elbow = place(
      t,
      13.2 - flap * 0.4 - slide * 1.5,
      18.6 - flap * 0.8 - paddle * side * 0.5,
      side * (5.6 + flap * 0.3),
    );
    const tip = place(
      t,
      12.2 - flap * 0.9 - slide * 2.6,
      22 - flap * 1.5 - paddle * side,
      side * (5.6 + flap * 0.6),
    );
    prims.push(
      flattened(cone(shoulder, elbow, 1.3, 1.25, { ...dark, blend: 0.7, joined: true }), SHAPE.flatSide, 0.42),
      flattened(cone(elbow, tip, 1.25, 0.45, { ...dark, blend: 0.4, joined: true }), SHAPE.flatSide, 0.4),
    );
  }
  const eyes = pair(head, 2.85, 0.55, 2.2, { radius: 0.66, open: open(rig), pupil: -0.86, outward: 0.8 });
  prims.push(...eyeBalls(eyes));

  const kick = Math.sin(rig.timeSec * 16) * slide;
  const foot = { surface: SURFACE.keratin, slot: SLOT.dark };
  for (const [step, side, k] of [
    [far, -1, kick],
    [near, 1, -kick],
  ] as const) {
    const back: Vec3 = [step.x - 1 - slide * (step.x - 6.5), step.y - 0.9 - slide * (1.6 - k), side * 2.1];
    const toe: Vec3 = [step.x + 1.7 - slide * (step.x - 6.3), step.y - 0.8 - slide * (1.8 - k), side * 2.4];
    prims.push(
      flattened(cone(back, toe, 1.05, 0.9, { ...foot, blend: 0.3, leg: true }), SHAPE.flatUp, 0.65),
      cone(place(t, 14.6, 21.6, side * 2), back, 1.2, 0.9, { ...dark, blend: 0.8, leg: true }),
    );
  }
  const colors = naturalColors(tint, PENGUIN);
  return {
    prims,
    eyes,
    whiskers: [],
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase: hip,
    colors,
    fuzz: 0.14,
    label: labelAt(place(t, 16.4, 18.8), rig, 4),
    under: colors[1],
    gel: 1,
    shadow: { x: mixNumber(15, 13, slide), width: 9 + slide * 4 },
  };
}

const OWL: PhotoColors = [
  "#80603f",
  "#dbc7a0",
  "#3c2a1c",
  "#c9a14a",
  "#24180f",
  "#b7845a",
  "#f0a21c",
];

export function buildOwl(rig: Rig, tint: string | null): PhotoModel {
  const fly = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight;
  const beat = Math.sin(rig.phase * TAU);
  const rock = beat * 0.17 * move * (1 - fly);
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig, 0.028, 1.9),
    lean: rig.lean * 0.5 + rock + fly * 0.3,
    bob: gaitBob(rig, 1.6, 0) + beat * 0.9 * fly,
    lift: mixNumber(1.3, 2.6, fly),
  });
  const headT = rotateAbout(
    t,
    { x: 16, y: 13 },
    -rig.look * 0.34 - rock * 0.8,
    Math.sin(rig.phase * TAU * 2) * 1.1 * move * (1 - fly) + rig.look * 0.8,
    -rig.dragY * 0.3 - beat * 0.5 * fly,
  );
  const near = footOf("owl", rig, 0);
  const far = footOf("owl", rig, 1);
  const raise = fly * (4 + beat * 4) + Math.max(0, -rig.squash) * 16 + rig.twitch * 1.2;

  const hip = place(t, 14.2, 19.2);
  const chest = place(t, 15.4, 15.4);
  // An owl watches whoever watches it: the face turns well to the viewer.
  const head = frame(place(headT, 16.2, 10), (0.95 + rig.look * 0.3) * rig.facing, 0.04);
  const bars = { surface: SURFACE.feather, marks: MARKS.featherBars };
  const disc = { surface: SURFACE.feather, slot: SLOT.pale, marks: MARKS.owlDisc };
  const prims: PhotoPrimitive[] = [
    cone(hip, chest, 5.15, 4.7, { ...bars, blend: 1.6, core: true }),
    ball(place(t, 16.3, 18.3), 4, { ...bars, slot: SLOT.pale, blend: 1.6, core: true }),
    ball(head.origin, 4.75, { ...bars, blend: 1.3 }),
    ball(inFrame(head, -0.3, 0.1, 1.7), 4.4, { ...bars, blend: 1 }),
    ball(inFrame(head, -0.3, 0.1, -1.7), 4.4, { ...bars, blend: 1 }),
    flattened(ball(inFrame(head, 3.45, -0.15, 2.05), 2.55, { ...disc, blend: 0.5 }), SHAPE.flatHead, 0.36),
    flattened(ball(inFrame(head, 3.45, -0.15, -2.05), 2.55, { ...disc, blend: 0.5 }), SHAPE.flatHead, 0.36),
    cone(inFrame(head, 3.75, 2.55, 3.4), inFrame(head, 4.45, 0.85, 0.35), 0.35, 0.4, { ...bars, slot: SLOT.coat, blend: 0.9 }),
    cone(inFrame(head, 3.75, 2.55, -3.4), inFrame(head, 4.45, 0.85, -0.35), 0.35, 0.4, { ...bars, slot: SLOT.coat, blend: 0.9 }),
    cone(inFrame(head, 4.5, -0.55, 0), inFrame(head, 5.25, -2.2, 0), 0.68, 0.1, {
      surface: SURFACE.keratin, slot: SLOT.accent, blend: 0.2,
    }),
  ];
  const tufts = rig.dragX * 0.3 + rig.twitch * 0.6;
  for (const side of [-1, 1] as const) {
    prims.push(
      flattened(
        cone(inFrame(head, 0.6, 3.5, side * 3), inFrame(head, 0.1 - tufts, 6.3, side * 4.8), 1.05, 0.12, {
          surface: SURFACE.feather, slot: SLOT.stripe, blend: 0.6,
        }),
        SHAPE.flatHead,
        0.6,
      ),
    );
    // Folded wings down the flanks, beating wide in flight.
    const shoulder = place(t, 16.2, 15.4, side * 4.3);
    const wrist = place(t, 12.4 - fly, 19 - raise * 0.9, side * (4.8 + raise * 0.5));
    const tip = place(t, 9.4 - fly * 2, 22.4 - raise * 1.35, side * (4.1 + raise * 0.9));
    prims.push(
      flattened(cone(shoulder, wrist, 2.45, 1.9, { ...bars, slot: SLOT.coat, blend: 0.8, joined: true }), SHAPE.flatSide, 0.48),
      flattened(cone(wrist, tip, 1.9, 0.5, { ...bars, slot: SLOT.stripe, blend: 0.5, joined: true }), SHAPE.flatSide, 0.4),
    );
  }
  prims.push(
    flattened(cone(place(t, 11, 20.6), place(t, 6.6 + rig.dragX * 0.3, 23.8), 2, 1.3, { ...bars, slot: SLOT.stripe, blend: 0.8 }), SHAPE.flatSide, 0.55),
  );
  const eyes = pair(head, 3.35, 0.3, 2.05, { radius: 1.5, open: open(rig), pupil: -0.56, outward: 0.14 });
  prims.push(...eyeBalls(eyes));

  const talon = { surface: SURFACE.keratin, slot: SLOT.accent };
  for (const [step, side, hipX] of [
    [far, -1, 14.2],
    [near, 1, 16],
  ] as const) {
    const root = place(t, hipX, 21.6, side * 2.1);
    const tucked = place(t, hipX - 2.4, 23, side * 1.9);
    const paw: Vec3 = lerp([step.x, step.y - 0.75, side * 2.3], tucked, fly);
    const knee: Vec3 = add(lerp(root, paw, 0.5), [-0.7 - step.lifted * 0.8, 0, 0]);
    prims.push(
      cone(root, knee, 1.55, 0.95, { surface: SURFACE.feather, slot: SLOT.pale, blend: 0.8, joined: true }),
      cone(knee, paw, 0.95, 0.7, { surface: SURFACE.feather, slot: SLOT.pale, blend: 0.4, leg: true }),
      cone(paw, add(paw, [2.5, 0.35, side * 0.5]), 0.55, 0.14, { ...talon, leg: true }),
      cone(paw, add(paw, [2.1, 0.3, -side * 0.7]), 0.55, 0.14, { ...talon, leg: true }),
      cone(paw, add(paw, [-1.7, 0.45, 0]), 0.5, 0.12, { ...talon, leg: true }),
    );
  }
  const colors = naturalColors(tint, OWL);
  return {
    prims,
    eyes,
    whiskers: [],
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase: hip,
    colors,
    fuzz: 0.22,
    label: labelAt(place(t, 16.2, 19.4), rig, 4.2),
    under: colors[1],
    gel: 1,
    shadow: { x: 15, width: 9 * (1 - fly * 0.3) },
  };
}

const HUMMINGBIRD: PhotoColors = [
  "#1d8c64",
  "#e6ece4",
  "#145a4a",
  "#b81f45",
  "#1a1310",
  "#c4607c",
  "#140c08",
];

export function buildHummingbird(rig: Rig, tint: string | null): PhotoModel {
  const move = rig.moveWeight;
  const run = rig.runWeight;
  const beatHz = 6.6;
  const beat = Math.sin(rig.timeSec * TAU * beatHz);
  const hover =
    Math.sin(rig.timeSec * 3.1) * 0.7 * (1 - move * 0.6) + Math.sin(rig.phase * TAU) * 0.9 * move;
  const dart = Math.sin(rig.timeSec * 1.3) * 0.5 * (1 - move);
  const t = bodyTransform(rig, {
    squash: rig.squash * 0.7 + beat * 0.012,
    lean: rig.lean * 1.6 + run * 0.28,
    lift: 2.4 + hover,
    pivot: { x: 15, y: 17 },
  });
  const moved = rotateAbout(t, { x: 15, y: 17 }, 0, dart);
  const headT = rotateAbout(moved, { x: 17.6, y: 14 }, -rig.look * 0.28 - run * 0.2, 0, -rig.dragY * 0.2);
  const hip = place(moved, 13.1, 19.2);
  const chest = place(moved, 17.3, 15.6);
  const head = frame(place(headT, 19.2, 12), (0.35 + rig.look * 0.4) * rig.facing, 0.06);
  const sheen = { surface: SURFACE.feather, marks: MARKS.iridescent };
  const prims: PhotoPrimitive[] = [
    cone(hip, chest, 2.75, 3.2, { ...sheen, blend: 1.2, core: true }),
    ball(place(moved, 15.7, 18.1), 2.85, { surface: SURFACE.feather, slot: SLOT.pale, blend: 1.3, core: true }),
    cone(chest, head.origin, 2.9, 2.6, { ...sheen, blend: 1.2 }),
    ball(head.origin, 2.95, { ...sheen, blend: 0.8 }),
    ball(inFrame(head, 0.9, -1.75, 0), 1.75, { surface: SURFACE.feather, slot: SLOT.accent, blend: 0.9 }),
    cone(inFrame(head, 2.6, 0.05, 0), inFrame(head, 9.4, -0.45, 0), 0.42, 0.1, {
      surface: SURFACE.keratin, slot: SLOT.dark, blend: 0.2,
    }),
  ];
  const fan = Math.sin(rig.timeSec * 4) * 0.5 + rig.dragY * 0.6 + rig.twitch;
  const tail = place(moved, 12.6, 20.2);
  const feather = { surface: SURFACE.feather, slot: SLOT.stripe };
  const blurs: PhotoBlur[] = [];
  for (const side of [-1, 1] as const) {
    prims.push(
      // A forked tail fanning out behind.
      sheet(tail, place(moved, 4.8 + rig.dragX * 0.4, 21 + side * 2.3 + fan, side * 1.2), place(moved, 7.4, 21.3, side * 0.3), 0.18, feather),
      cone(place(moved, 15.6, 20.6, side * 0.9), place(moved, 15, 23.1, side * 1), 0.22, 0.18, {
        surface: SURFACE.matte, slot: SLOT.dark, leg: true,
      }),
    );
    // Wings beat too fast to see, so each is a fan of fading poses.
    const root: Vec3 = place(moved, 15.4, 15.4, side * 2.4);
    for (const lag of [1.8, 1.2, 0.6, 0]) {
      const angle = Math.sin(rig.timeSec * TAU * beatHz - lag) * 1.05 - 0.15;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const reach = (x: number, y: number, z: number): Vec3 =>
        add(root, [x * c - y * s, x * s + y * c, z * side]);
      blurs.push({
        points: [
          root,
          reach(-3, -4.2, 1.7),
          reach(-7, -5.9, 2.9),
          reach(-10.6, -5.6, 3.9),
          reach(-9.4, -3.9, 3.5),
          reach(-5.6, -1.6, 2.4),
        ],
        color: lag === 0 ? "#3f6f63" : "#6f9c90",
        alpha: lag === 0 ? 0.4 : 0.17,
        ...(lag === 0 ? { edge: "#1f3d36" } : {}),
      });
    }
  }
  const eyes = pair(head, 1.9, 0.6, 2.05, { radius: 0.72, open: open(rig), pupil: -0.9, outward: 0.9 });
  prims.push(...eyeBalls(eyes));
  const colors = naturalColors(tint, HUMMINGBIRD);
  return {
    prims,
    eyes,
    whiskers: [],
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase: tail,
    colors,
    fuzz: 0.12,
    label: labelAt(place(moved, 15.2, 17.8), rig, 3),
    under: colors[0],
    gel: 1,
    shadow: { x: 15, width: 6.5 },
    blurs,
  };
}
