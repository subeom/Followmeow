// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The realistic Cat: a British Shorthair tabby with digitigrade legs, shoulder
// and hip weight shifts, a sit, a gallop, a startled arch and a bushy tail.

import { GROUND_Y, type Rig } from "./companion-motion";
import { footOf, gaitBob, legLoad, walkWeight } from "./companion-species";
import { mix } from "./paint-common";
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
  mixNumber,
  pair,
  SHAPE,
  SLOT,
  SURFACE,
  type PhotoModel,
  type PhotoPrimitive,
  type Vec3,
} from "./photo-kit";

// Seen a little toward the face, so planted paws are spread to match.
const COS_BASE_YAW = Math.cos(0.26);

// Rest positions of the paws relative to the gait's four feet: hind far, front
// far, hind near, front near. Offsets only, so planted paws never slide.
const PAW_OFFSET = [0.6, 0.6, -0.4, -0.4] as const;

// A coat tint as a believable tabby: white cats get a silver saddle, pastels
// are muted and dark coats keep their markings subtle.
export function photoCoat(tint: string): Readonly<{
  coat: string;
  pale: string;
  stripe: string;
}> {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(tint.slice(i, i + 2), 16));
  const light = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255;
  if (light > 0.85) {
    return {
      coat: mix(tint, "#8a8075", 0.62),
      pale: mix(tint, "#f3ede3", 0.55),
      stripe: mix(tint, "#3a332d", 0.82),
    };
  }
  if (light > 0.38) {
    const coat = mix(tint, "#77736f", 0.32);
    return {
      coat,
      pale: mix(tint, "#fbf6ee", 0.62),
      stripe: mix(coat, "#2e2622", 0.42),
    };
  }
  return {
    coat: tint,
    pale: mix(tint, "#cfc8c0", 0.55),
    stripe: mix(tint, "#08060a", 0.55),
  };
}

export function buildCat(rig: Rig, tint: string | null): PhotoModel {
  const move = rig.moveWeight;
  const run = rig.runWeight * move;
  const startle =
    rig.startledAgo < 0.7 ? Math.sqrt(Math.sin((rig.startledAgo / 0.7) * Math.PI)) : 0;
  // A startled cat springs up out of its sit.
  const sit =
    Math.max(0, Math.min(1, rig.sit * rig.sit * (3 - 2 * rig.sit))) * (1 - startle);
  const walk = walkWeight(rig) * (1 - sit);
  const gallop = Math.sin(rig.phase * Math.PI * 2) * run * (1 - sit);
  const gathered = Math.max(0, -gallop);
  // Idle breathing and tail sway step at 10 fps, so a resting cat rarely redraws.
  const time = move > 0.05 ? rig.timeSec : Math.floor(rig.timeSec * 10) / 10;
  const breath = Math.sin(time * 2.3) * 0.06 * (1 - move);
  const bob = gaitBob(rig, 0.3, 1.1) * (1 - sit);
  const shoulderDip = (legLoad(rig, "cat", 1) + legLoad(rig, "cat", 3) - 0.9) * walk;
  const hipDip = (legLoad(rig, "cat", 0) + legLoad(rig, "cat", 2) - 0.9) * walk;

  // Squash and lean move the body but never the feet.
  const squash = rig.squash * (1 - sit * 0.6);
  const lean = rig.lean * 0.45 * (1 - sit);
  const body = (p: Vec3): Vec3 => {
    const x = p[0] - 14;
    const y = p[1] - 22;
    const turned: Vec3 = [
      14 + x * Math.cos(lean) - y * Math.sin(lean),
      22 + x * Math.sin(lean) + y * Math.cos(lean),
      p[2],
    ];
    return [
      15 + (turned[0] - 15) * (1 + squash * 0.05),
      GROUND_Y + (turned[1] - GROUND_Y) * (1 - squash * 0.07),
      turned[2],
    ];
  };

  const hip = body([
    mixNumber(10.4 - gallop * 1.1, 11.8, sit),
    mixNumber(17.5 - hipDip * 0.45 + bob - startle * 0.4, 21.6, sit),
    0,
  ]);
  const chest = body([
    mixNumber(17.2 + gallop * 1.1, 16.9, sit),
    mixNumber(17.8 - shoulderDip * 0.45 + bob + breath, 17.7 + breath, sit),
    0,
  ]);
  const middle = add(lerp(hip, chest, 0.5), [
    0,
    mixNumber(0.65, 0.5, sit) - gathered * 1.5 - startle * 2.1 + rig.dragY * 0.05,
    0,
  ]);
  const headAt = body([
    mixNumber(20.5, 19.3, sit) + run * 1.1 - startle * 0.4 + Math.sin(rig.phase * Math.PI * 4) * 0.25 * walk,
    mixNumber(13, 11.9, sit) + run * 1.3 + bob * 0.6 - shoulderDip * 0.3 +
      Math.cos(rig.phase * Math.PI * 4) * 0.3 * walk - rig.dragY * 0.2 - rig.look * 0.25 + breath * 0.6,
    0,
  ]);
  // Turning flips which side is nearest, so what leans toward the viewer flips.
  const nearSide = rig.facing;
  const head = frame(
    headAt,
    (0.44 + rig.look * 0.55) * nearSide,
    0.08 - rig.look * 0.12 + Math.sin(rig.phase * Math.PI * 4 - 1) * 0.04 * move + run * 0.1,
  );

  const torso = { marks: MARKS.tabbyTorso };
  const skull = { marks: MARKS.tabbyHead };
  const pale = { slot: SLOT.pale };
  const prims: PhotoPrimitive[] = [
    cone(hip, middle, mixNumber(3.2, 3.5, sit) + breath, 3.3 + breath, { ...torso, blend: 1.2, core: true }),
    cone(middle, chest, 3.3 + breath, 3.45 + breath, { ...torso, blend: 1.2, core: true }),
    ball(add(hip, [-0.6, -0.1, 0]), mixNumber(2.95, 3.6, sit), { ...torso, blend: 1.4, core: true }),
    ball(add(chest, [0.9, 0.85, 0]), 2.85, { ...pale, blend: 1.5, core: true }),
    cone(add(chest, [0.8, -1.3, 0]), inFrame(head, -1.1, -1.4, 0), 2.85, 2.55, { ...torso, blend: 1.3, joined: true }),
    // Head: skull, cheeks, muzzle, bridge, nose and mouth.
    ball(head.origin, 3.85, { ...skull, blend: 0.9 }),
    ball(inFrame(head, 0.9, -1.25, 1.95), 1.95, { ...skull, blend: 0.9 }),
    ball(inFrame(head, 0.9, -1.25, -1.95), 1.95, { ...skull, blend: 0.9 }),
    ball(inFrame(head, 2.95, -1.25, 0.6), 1.08, { ...pale, blend: 0.55 }),
    ball(inFrame(head, 2.95, -1.25, -0.6), 1.08, { ...pale, blend: 0.55 }),
    ball(inFrame(head, 2.55, -2.25, 0), 0.78, { ...pale, blend: 0.6 }),
    cone(inFrame(head, 2.45, 0.45, 0), inFrame(head, 3.55, -0.35, 0), 1.0, 0.6, { ...skull, blend: 0.8 }),
    cone(inFrame(head, 3.93, -0.5, -0.32), inFrame(head, 3.93, -0.5, 0.32), 0.22, 0.22, {
      surface: SURFACE.keratin, slot: SLOT.pink, blend: 0.1,
    }),
    cone(inFrame(head, 3.99, -0.5, 0), inFrame(head, 4.05, -0.82, 0), 0.24, 0.14, {
      surface: SURFACE.keratin, slot: SLOT.pink, blend: 0.12,
    }),
    ...[
      [[4.03, -0.92, 0], [4.0, -1.38, 0]],
      [[4.0, -1.38, 0], [3.72, -1.62, 0.5]],
      [[4.0, -1.38, 0], [3.72, -1.62, -0.5]],
    ].map(([from, to]) =>
      cone(
        inFrame(head, from![0]!, from![1]!, from![2]!),
        inFrame(head, to![0]!, to![1]!, to![2]!),
        0.035,
        0.03,
        { surface: SURFACE.matte, slot: SLOT.dark },
      ),
    ),
  ];

  // Ears flatten back when startled or running; the near one flicks.
  for (const side of [-1, 1] as const) {
    const back = startle * 1.3 + run * 0.6 + (side > 0 ? rig.twitch * 0.45 : 0) - rig.dragX * 0.08;
    const drop = back * 0.55;
    prims.push(
      flattened(
        cone(inFrame(head, -0.5, 2.5, side * 2.15), inFrame(head, -0.55 - back, 5.0 - drop, side * 2.8), 1.55, 0.25, {
          ...skull, blend: 0.5,
        }),
        SHAPE.flatHead,
        0.55,
      ),
      flattened(
        cone(inFrame(head, 0.15, 2.85, side * 2.2), inFrame(head, 0.02 - back, 4.45 - drop, side * 2.65), 0.95, 0.1, {
          surface: SURFACE.skin, slot: SLOT.pink,
        }),
        SHAPE.flatHead,
        0.35,
      ),
    );
  }

  const wide = rig.startledAgo < 0.6;
  const eyes = pair(head, 2.68, 0.3, 1.55, {
    radius: 1.25,
    open: eyeOpen(
      rig.blink,
      rig.stoppedAgo < 0.9 && rig.moveWeight < 0.5,
      rig.idleFor > 14,
      wide,
    ),
    pupil: wide ? 0.55 : rig.idleFor > 3 ? 0.3 : 0.2,
  });
  prims.push(...eyeBalls(eyes));

  const whiskers = ([-1, 1] as const).flatMap((side) =>
    [0.55, -0.05, -0.65].map((tilt) => [
      inFrame(head, 3.65, -1.1 + tilt * 0.25, side * 0.9),
      inFrame(head, 3.75, -1.1 + tilt * 0.9, side * 2.8),
      inFrame(head, 3.25, -1.35 + tilt * 1.75 + rig.dragY * 0.1, side * 4.6),
    ]),
  );

  // Legs: digitigrade, with elbows bending back and knees forward.
  const limb = { marks: MARKS.tabbyLimb };
  let pawSum = 0;
  for (let i = 0; i < 4; i += 1) {
    const foot = footOf("cat", rig, i);
    const side = i < 2 ? -1 : 1;
    const front = i % 2 === 1;
    const lifted = foot.lifted;
    const pawX = 15 + (foot.x + PAW_OFFSET[i]! - 15) / COS_BASE_YAW;
    pawSum += pawX;
    const paw: Vec3 = [pawX, foot.y - 0.82, side * (front ? 1.75 : 2)];
    if (front) {
      const shoulder = add(chest, [0.45, mixNumber(0.95, 1.7, sit), side * 2]);
      prims.push(...foreLeg(shoulder, paw, lifted, 1, [3.15, 3], limb, pale));
    } else {
      const root = add(hip, [-0.2, 0.1, side * 2]);
      const standHock = add(paw, [-1.35 - 0.45 * lifted, -2.05 + 0.4 * lifted, 0]);
      const hock = lerp(standHock, add(paw, [-2.6, -0.25, 0]), sit);
      const knee = lerp(joint(root, hock, 3.45, 3.25, 1), add(paw, [1.5, -2.85, 0]), sit);
      prims.push(
        ...hindLeg(root, paw, knee, hock, lifted, 1, mixNumber(2.35, 2.75, sit), limb, pale),
      );
    }
  }

  // Tail: an upright curve walking, streaming at a run, wrapped round when
  // sitting, bolt upright and bushy when startled.
  const tailBase = add(hip, [mixNumber(-2.4, -1.6, sit), mixNumber(-1.3, 1.8, sit), 0]);
  const sway = Math.sin(time * 1.7) * (1 - move * 0.5);
  const swing = Math.sin(rig.phase * Math.PI * 2 - 1.2) * move;
  const standing: Vec3[] = [[0, 0, 0], [-2.3, -1.1, 0], [-3.55, -3.7, 0], [-3.3, -6.5, 0], [-1.9, -7.9, 0]];
  const running: Vec3[] = [[0, 0, 0], [-2.3, -0.7, 0], [-4.5, -1.3, 0], [-6.4, -2.4, 0], [-7.3, -3.9, 0]];
  const upright: Vec3[] = [[0, 0, 0], [-1.1, -2.6, 0], [-1.4, -5.2, 0], [-1.1, -7.7, 0], [-0.4, -9.6, 0]];
  const flick = rig.twitch * 1.3;
  const seated: Vec3[] = [
    [tailBase[0], tailBase[1], 0.3 * nearSide],
    [7.2, 25, 1.4 * nearSide],
    [9.6, 25.3, 3.2 * nearSide],
    [13.6, 25.3, 3.9 * nearSide],
    [17 + sway * 0.3, 24.8 - flick - Math.max(0, sway) * 0.4, 3.5 * nearSide],
  ];
  const tail = standing.map((offset, i) => {
    const t = i / 4;
    const moving = lerp(offset, running[i]!, run);
    const posed = add(tailBase, lerp(moving, upright[i]!, startle));
    const loose: Vec3 = [
      posed[0] + rig.dragX * 0.4 * t + sway * 0.35 * t,
      posed[1] + swing * 0.5 * t - rig.dragY * 0.35 * t - (i === 4 ? flick * 0.6 : 0),
      posed[2] + (sway * 0.9 + swing * 0.5) * t,
    ];
    return lerp(loose, seated[i]!, sit);
  });
  const bush = 1 + startle * 0.8;
  const radii = [1.2, 1.18, 1.12, 1.02, 0.82];
  for (let i = 0; i < 4; i += 1) {
    prims.push(
      cone(tail[i]!, tail[i + 1]!, radii[i]! * bush, radii[i + 1]! * bush, {
        marks: MARKS.tabbyTail,
        blend: i === 0 ? 0.9 : 0.35,
      }),
    );
  }

  // Head-on, the label drops to the chest so it never covers the face.
  const headOn = 1 - Math.abs(nearSide);
  const label = add(lerp(hip, chest, mixNumber(0.52, 0.62, sit)), [
    0,
    mixNumber(0.7, 1.3, sit) + headOn * 3,
    3.2 * nearSide,
  ]);
  const { coat, pale: white, stripe } = photoCoat(tint ?? "#f2f3f5");
  return {
    prims,
    eyes,
    whiskers,
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase,
    colors: [coat, white, stripe, "#6b5a4e", "#2a1c18", "#b8676c", "#e3a526"],
    fuzz: 0.3,
    label,
    under: coat,
    gel: 1,
    anchors: {
      mouth: inFrame(head, 4.3, -1.4, 0),
      face: inFrame(head, 3.8, 0.5, 0),
      saddle: add(lerp(hip, chest, 0.3), [0, -3.6, 0]),
    },
    shadow: {
      x: mixNumber(pawSum / 4, 14, sit * 0.5),
      width: mixNumber(9.5, 8, sit),
    },
  };
}
