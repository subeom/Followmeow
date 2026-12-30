// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// The realistic Cat: a long-haired tabby Maine Coon with lynx-tipped ears, a
// ruff, shaggy britches and a plume tail, on digitigrade legs, with shoulder
// and hip weight shifts, a sit, a gallop and a startled arch.

import { GROUND_Y, type Rig } from "./companion-motion";
import { footOf, gaitBob, legLoad, walkWeight } from "./companion-species";
import { sampleFur } from "./fur-motion";
import { mix } from "./paint-common";
import { resamplePath, tailAngle, tailPointsInside } from "./tail-motion";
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
  scale,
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

// The Maine Coon's plume: segment lengths and the radii of its core.
const TAIL_LENGTHS = [1.6, 1.65, 1.7, 1.7, 1.65, 1.6, 1.5];
const TAIL_RADII = [1.15, 1.5, 1.8, 1.95, 1.95, 1.75, 1.45, 1.05];

export function isWhiteCoat(tint: string): boolean {
  return [1, 3, 5].every((i) => Number.parseInt(tint.slice(i, i + 2), 16) >= 235);
}

// A coat tint as a believable tabby: a white coat shows only faint markings,
// pale cats get a silver saddle, pastels are muted and dark coats keep their
// markings subtle.
export function photoCoat(tint: string): Readonly<{
  coat: string;
  pale: string;
  stripe: string;
}> {
  if (isWhiteCoat(tint)) {
    return { coat: "#f3f3f4", pale: "#f9f9f9", stripe: "#e9e9ec" };
  }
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

// The language coat in A: a solid natural blue-grey, paler on the chest, belly,
// muzzle and paws, a touch deeper along the back.
function solidCoat(tint: string): Readonly<{
  coat: string;
  pale: string;
  stripe: string;
}> {
  return { coat: tint, pale: mix(tint, "#ffffff", 0.28), stripe: mix(tint, "#3b4350", 0.1) };
}

// A soft, solid undercoat under the longest hair, so the outline reads plush
// rather than spiky: most in the plume, easing off toward its tip, and some
// under the trunk and ruff. A startled coat is puffed up already.
function fluffed(prims: PhotoPrimitive[], startle: number): PhotoPrimitive[] {
  let tail = 0;
  const calm = 1 - startle;
  return prims.map((prim) => {
    if (prim.marks === MARKS.tabbyTail) {
      const more = (end: number) => 0.45 * (1 - end / TAIL_LENGTHS.length) * calm;
      const swollen = { ...prim, ra: prim.ra + more(tail), rb: prim.rb + more(tail + 1) };
      tail += 1;
      return swollen;
    }
    const more = (prim.fur ?? 0) >= 0.9 ? 0.2 * calm : 0;
    return { ...prim, ra: prim.ra + more, rb: prim.rb + more };
  });
}

// The coat's tips lagging behind the body, in hair lengths: later the further
// back from the head, and the plume also trails its own swinging.
function swayed(prims: PhotoPrimitive[], rig: Rig, headX: number): PhotoPrimitive[] {
  return prims.map((prim) => {
    if ((prim.fur ?? 0) === 0) return prim;
    const back = (headX - (prim.a[0] + prim.b[0]) / 2) / 16;
    const [x, y, z] = sampleFur(rig.fur, back);
    const plume = prim.marks === MARKS.tabbyTail ? 1 : 0;
    return { ...prim, sway: [x, -(y + plume * rig.fur.tail[1]), z + plume * rig.fur.tail[2]] };
  });
}

export function buildCat(rig: Rig, tint: string | null, solid = false): PhotoModel {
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

  const coatTint = tint ?? "#f7f5f2";
  const whiteCoat = isWhiteCoat(coatTint);
  // The white coat and the language coat are groomed, solid long hair.
  const groomed = whiteCoat || solid;
  // Hair lies back along the trunk, down the ruff and out from the nose.
  const back: Vec3 = [-1, 0.45, 0];
  const down: Vec3 = [-0.3, 1, 0];
  const torso = { marks: MARKS.tabbyTorso, fur: 1.0, flow: back };
  const skull = { marks: MARKS.tabbyHead, fur: 0.42, flow: "nose" as const };
  const pale = { slot: SLOT.pale };
  const prims: PhotoPrimitive[] = [
    cone(hip, middle, mixNumber(3.2, 3.5, sit) + breath, 3.3 + breath, { ...torso, blend: 1.2, core: true }),
    cone(middle, chest, 3.3 + breath, 3.45 + breath, { ...torso, blend: 1.2, core: true }),
    ball(add(hip, [-0.6, -0.1, 0]), mixNumber(2.95, 3.6, sit), { ...torso, blend: 1.4, core: true }),
    ball(add(chest, [0.9, 0.85, 0]), 2.85, { ...pale, blend: 1.5, core: true, fur: 1.1, flow: down }),
    cone(add(chest, [0.8, -1.3, 0]), inFrame(head, -1.1, -1.4, 0), 2.85, 2.55, { ...torso, blend: 1.3, joined: true, fur: 1.15, flow: down }),
    // The ruff: a long pale bib down the chest and chops under the cheeks.
    cone(add(chest, [1.55, 0.5, 0]), inFrame(head, -0.05, -2.55, 0), 2.5, 2.05, { ...pale, blend: 1.5, joined: true, fur: 1.4, flow: down }),
    ...([-1, 1] as const).map((side) =>
      ball(inFrame(head, -0.15, -1.75, side * 2.7), 1.6, { ...skull, blend: 1.1, fur: 0.7 }),
    ),
    // Head: skull, cheeks, muzzle, bridge, nose and mouth.
    ball(head.origin, 3.85, { ...skull, blend: 0.9 }),
    ball(inFrame(head, 0.9, -1.25, 1.95), 1.95, { ...skull, blend: 0.9, fur: 0.55 }),
    ball(inFrame(head, 0.9, -1.25, -1.95), 1.95, { ...skull, blend: 0.9, fur: 0.55 }),
    ball(inFrame(head, 2.95, -1.25, 0.6), 1.08, { ...skull, ...pale, blend: 0.55, fur: 0.3 }),
    ball(inFrame(head, 2.95, -1.25, -0.6), 1.08, { ...skull, ...pale, blend: 0.55, fur: 0.3 }),
    ball(inFrame(head, 2.55, -2.25, 0), 0.78, { ...skull, ...pale, blend: 0.6, fur: 0.3 }),
    // A brow ridge over each eye, as the eyes sit under one.
    ...([-1, 1] as const).map((side) =>
      ball(inFrame(head, 2.45, 1.85, side * 1.4), 0.62, { ...skull, blend: 1.1, fur: 0.3 }),
    ),
    cone(inFrame(head, 2.45, 0.45, 0), inFrame(head, 3.55, -0.35, 0), 1.0, 0.6, { ...skull, blend: 0.8 }),
    cone(inFrame(head, 3.93, -0.52, -0.2), inFrame(head, 3.93, -0.52, 0.2), 0.13, 0.13, {
      surface: SURFACE.keratin, slot: SLOT.pink, blend: 0.1,
    }),
    cone(inFrame(head, 3.98, -0.55, 0), inFrame(head, 4.03, -0.76, 0), 0.13, 0.06, {
      surface: SURFACE.keratin, slot: SLOT.pink, blend: 0.12,
    }),
  ];

  // Ears flatten back when startled or running; the near one flicks.
  for (const side of [-1, 1] as const) {
    const back = startle * 1.3 + run * 0.6 + (side > 0 ? rig.twitch * 0.45 : 0) - rig.dragX * 0.08;
    const drop = back * 0.55;
    const point = inFrame(head, -0.55 - back, 4.85 - drop, side * 2.8);
    prims.push(
      flattened(
        cone(inFrame(head, -0.5, 2.5, side * 2.15), point, 1.6, 0.3, {
          ...skull, blend: 0.5,
        }),
        SHAPE.flatHead,
        0.55,
      ),
      flattened(
        cone(inFrame(head, 0.15, 2.85, side * 2.2), inFrame(head, 0.02 - back, 4.3 - drop, side * 2.62), 0.9, 0.1, {
          surface: SURFACE.skin, slot: SLOT.pink,
        }),
        SHAPE.flatHead,
        0.35,
      ),
      // Soft hair growing from inside the ear.
      cone(inFrame(head, 0.3, 2.75, side * 1.9), inFrame(head, 0.4 - back, 3.6 - drop, side * 2.4), 0.3, 0.1, {
        slot: SLOT.pale, blend: 0.1, fur: 0.55, flow: [0, -1, 0.4 * side],
      }),
      // The lynx tuft standing off the tip.
      cone(point, inFrame(head, -0.8 - back * 1.1, 5.55 - drop * 1.1, side * 2.98), 0.26, 0.05, {
        slot: groomed ? SLOT.stripe : SLOT.dark, blend: 0.2, fur: 0.35,
      }),
    );
  }

  const wide = rig.startledAgo < 0.6;
  // Set into the face, with a relaxed rounded pupil: the eyes are drawn on the
  // skin around these spots, where the hair is kept off, with small balls buried
  // behind for the flat icons.
  const spots = pair(head, 2.8, 1.1, 1.51, {
    radius: 0.92,
    open: eyeOpen(
      rig.blink,
      rig.stoppedAgo < 0.9 && rig.moveWeight < 0.5,
      rig.idleFor > 14,
      wide,
    ),
    pupil: wide ? 0.44 : rig.idleFor > 3 ? 0.33 : 0.29,
  });
  const eyes = spots.map((eye) => ({ ...eye, centre: add(eye.centre, scale(eye.forward, 0.6)) }));
  prims.push(
    ...eyeBalls(spots.map((eye) => ({ ...eye, centre: add(eye.centre, scale(eye.forward, -0.3)), radius: 0.55 }))),
  );

  const whiskers = ([-1, 1] as const).flatMap((side) =>
    [0.55, -0.05, -0.65].map((tilt) => [
      inFrame(head, 3.65, -1.1 + tilt * 0.25, side * 0.9),
      inFrame(head, 3.75, -1.1 + tilt * 0.9, side * 2.8),
      inFrame(head, 3.25, -1.35 + tilt * 1.75 + rig.dragY * 0.1, side * 4.6),
    ]),
  );

  // Legs: digitigrade, with elbows bending back and knees forward.
  const limb = { marks: MARKS.tabbyLimb, fur: 0.65 };
  const paws = { ...pale, fur: 0.3 };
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
      prims.push(...foreLeg(shoulder, paw, lifted, 1, [3.15, 3], limb, paws));
    } else {
      const root = add(hip, [-0.2, 0.1, side * 2]);
      const standHock = add(paw, [-1.35 - 0.45 * lifted, -2.05 + 0.4 * lifted, 0]);
      const hock = lerp(standHock, add(paw, [-2.6, -0.25, 0]), sit);
      const knee = lerp(joint(root, hock, 3.45, 3.25, 1), add(paw, [1.5, -2.85, 0]), sit);
      prims.push(
        ...hindLeg(root, paw, knee, hock, lifted, 1, mixNumber(2.35, 2.75, sit), limb, paws),
      );
    }
  }
  // Shaggy britches behind the thighs.
  for (const side of [-1, 1] as const) {
    prims.push(
      ball(add(hip, [-1.7, mixNumber(1.5, 1.2, sit), side * 1.6]), 1.7, {
        marks: MARKS.tabbyLimb, blend: 1.2, joined: true, fur: 1.45, flow: down,
      }),
    );
  }

  // The plume tail, carried low and curled, lagging and swaying behind, bowed
  // to one side so head-on it never stands as a rod. Sitting, it wraps round;
  // startled, it arches and puffs out.
  const tailBase = add(hip, [mixNumber(-2.4, -1.6, sit), mixNumber(-1.3, 1.8, sit), 0]);
  const sway = Math.sin(time * 1.7) * (1 - move * 0.5);
  const flick = rig.twitch * 1.3;
  const carried = tailAngle(rig);
  // Head-on, the tip curls over, so the plume reads as an arc.
  const hook = 1.45 * (1 - Math.abs(nearSide));
  const standing = tailPointsInside(
    [tailBase[0], tailBase[1], tailBase[2]],
    TAIL_LENGTHS,
    (s) => {
      const angle = carried(s);
      return { lift: angle.lift + 0.45 * flick * s * s + hook * s * s * s, swing: angle.swing };
    },
    3.85,
  );
  const seated = resamplePath(
    [
      [tailBase[0], tailBase[1], 0.3 * nearSide],
      [7.2, 24.1, 1.6 * nearSide],
      [9.6, 24.4, 3.4 * nearSide],
      [13.6, 24.4, 4.1 * nearSide],
      [17 + sway * 0.3, 23.9 - flick - Math.max(0, sway) * 0.4, 3.7 * nearSide],
    ],
    TAIL_LENGTHS.length,
  ).map(([x, y, z]): Vec3 => [x!, y!, z!]);
  const wrapped = sit * (1 - startle);
  // Head-on it curves further aside, to show beside the head.
  const bow = 3 + 4 * (1 - Math.abs(nearSide));
  // Sitting down it drops behind first, then wraps forward, clear of the body.
  const drop = Math.sqrt(wrapped);
  const curl = wrapped * wrapped;
  const tail = standing.map(([x, y, z], i) => {
    const t = i / TAIL_LENGTHS.length;
    const [sx, sy, sz] = seated[i]!;
    return [
      mixNumber(x, sx, curl),
      mixNumber(y, sy, drop),
      mixNumber(z + bow * t * t, sz, curl),
    ] as Vec3;
  });
  const puff = (1 + startle * 0.45) * (1 - 0.25 * wrapped);
  for (let i = 0; i < TAIL_LENGTHS.length; i += 1) {
    prims.push(
      cone(tail[i]!, tail[i + 1]!, TAIL_RADII[i]! * puff, TAIL_RADII[i + 1]! * puff, {
        marks: MARKS.tabbyTail,
        blend: i === 0 ? 0.9 : 0.5,
        fur: 1.55,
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
  const { coat, pale: white, stripe } = solid && !whiteCoat ? solidCoat(coatTint) : photoCoat(coatTint);
  return {
    prims: swayed(fluffed(prims, startle), rig, headAt[0]),
    eyes,
    whiskers,
    // The philtrum and the two curves of the mouth, drawn on the muzzle.
    mouth: ([
      [[4.1, -0.88, 0], [4.12, -1.02, 0], [4.12, -1.18, 0]],
      [[4.12, -1.18, 0], [4.1, -1.38, 0.26], [3.92, -1.3, 0.55]],
      [[4.12, -1.18, 0], [4.1, -1.38, -0.26], [3.92, -1.3, -0.55]],
    ] as const).map((line) => line.map(([f, u, s]) => inFrame(head, f, u, s))),
    head: { origin: head.origin, forward: head.forward, up: head.up },
    hip,
    tailBase,
    colors: [coat, white, stripe, "#6b5a4e", "#2a1c18", groomed ? "#d2898f" : "#b8676c", groomed ? "#3f95dd" : "#e3a526"],
    // The long hair drawn over the body makes its own fringe.
    fuzz: 0.08,
    softEyes: true,
    label,
    under: coat,
    gel: 1,
    edge: groomed ? 1 : 0,
    muzzle: inFrame(head, 4.0, -0.75, 0),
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
