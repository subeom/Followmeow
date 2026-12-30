// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Original side-view rigs for the Cat and ten companions. A rig pose goes in,
// a depth-ordered list of style-neutral parts comes out.

import type { RigSpecies } from "./companion-art";
import { GAITS, type FootPose, type Rig } from "./companion-motion";
import { resamplePath, tailAngle, tailPointsInside } from "./tail-motion";
import {
  asLeg,
  blob,
  bodyTransform,
  clamp,
  core,
  ease,
  eye,
  frac,
  GROUND_Y,
  identity,
  joined,
  limb,
  line,
  mixNumber,
  rotateAbout,
  shape,
  tagged,
  TAU,
  torso,
  type Corner,
  type Part,
  type Role,
  type Scene,
  type Transform,
  type Vertex,
} from "./companion-parts";

export { GROUND_Y };
export type { Part, Role, Scene, Vertex };

// The animator tracks each foot; standing feet fill in for still poses.
export function footOf(
  species: RigSpecies,
  rig: Rig,
  index: number,
): FootPose {
  return (
    rig.feet[index] ?? {
      x: GAITS[species].feet[index]!.x,
      y: GROUND_Y,
      planted: true,
      lifted: 0,
    }
  );
}

function leg(
  t: Transform,
  role: Role,
  hipX: number,
  hipY: number,
  foot: FootPose,
  bend: number,
  r: number,
  paw: number,
): Part[] {
  const hip = t(hipX, hipY);
  const ankle = { x: foot.x, y: foot.y - r };
  const knee: [number, number, number] = [
    (hip.x + ankle.x) / 2 + bend * (0.7 + foot.lifted),
    (hip.y + ankle.y) / 2,
    r * 0.95,
  ];
  return [
    limb(identity, role, [
      [hip.x, hip.y, r * 1.2],
      knee,
      [ankle.x, ankle.y, r * 0.85],
    ]),
    limb(identity, role, [
      [ankle.x - 0.1, ankle.y, r * 0.95],
      [ankle.x + paw, ankle.y + r * 0.1, r * 0.8],
    ]),
  ].map(asLeg);
}

type Builder = (rig: Rig) => Scene;

// Two bounces per cycle when walking, one long flight when running.
export function gaitBob(rig: Rig, walk: number, run: number): number {
  const stride = (1 - Math.cos(rig.phase * TAU * 2)) / 2;
  const flight = Math.abs(Math.sin(rig.phase * TAU));
  return -(
    stride * walk * (1 - rig.runWeight) +
    flight * run * rig.runWeight
  ) * rig.moveWeight;
}

export function breathe(rig: Rig, amount = 0.022, rate = 2.3): number {
  return Math.sin(rig.timeSec * rate) * amount * (1 - rig.moveWeight);
}

// How much of the gait is a walk rather than a run or a stand.
export function walkWeight(rig: Rig): number {
  return rig.moveWeight * (1 - rig.runWeight);
}

// How much weight a walking leg carries: it peaks as the body passes over it.
export function legLoad(rig: Rig, species: RigSpecies, index: number): number {
  const local = frac(rig.phase + GAITS[species].feet[index]!.walk);
  return Math.max(0, Math.cos(TAU * (local - rig.duty / 2)));
}

// A walking head reaches forward and dips once per step.
export function stepBob(rig: Rig, weight: number): Vertex {
  return {
    x: Math.sin(rig.phase * TAU * 2) * 0.55 * weight,
    y: Math.cos(rig.phase * TAU * 2) * 0.45 * weight,
  };
}

// A quick rise and settle after a 한/A switch.
function startleArch(rig: Rig): number {
  return rig.startledAgo < 0.7
    ? Math.sqrt(Math.sin((rig.startledAgo / 0.7) * Math.PI))
    : 0;
}

// Segment lengths of the Cat's tail, base to tip.
const CAT_TAIL = [1.8, 1.8, 1.8, 1.8, 1.8, 1.8];

// Sitting is the Cat's resting pose; every point eases between the two layouts.
function cat(rig: Rig): Scene {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const sit = ease(clamp(rig.sit, 0, 1));
  const arch = startleArch(rig);
  const gallop = Math.sin(rig.phase * TAU) * run * move;
  const walk = walkWeight(rig) * (1 - sit);
  const shoulderLoad = legLoad(rig, "cat", 3) * walk;
  const haunchLoad = legLoad(rig, "cat", 2) * walk;
  const t = bodyTransform(rig, {
    squash: rig.squash * (1 - sit * 0.6) + breathe(rig, 0.02) - gallop * 0.12,
    lean:
      rig.lean * 0.4 * (1 - sit) +
      Math.sin(rig.phase * TAU) * 0.1 * run +
      Math.sin(rig.phase * TAU * 2) * 0.03 * walk,
    bob: gaitBob(rig, 0.7, 1.5) - arch * 1.2,
  });
  const at = (standing: number, seated: number): number =>
    mixNumber(standing, seated, sit);
  const hx = at(20.8, 18.8);
  const hy = at(11.8, 10.4) - arch * 0.6;
  const stride = stepBob(rig, walk);
  const head = rotateAbout(
    t,
    { x: hx - 2.5, y: hy + 4.5 },
    -rig.look * 0.24 + Math.sin(rig.phase * TAU * 2 - 1) * 0.04 * move,
    stride.x,
    -rig.look * 0.3 - rig.dragY * 0.22 + stride.y,
  );
  const paws = [0, 1, 2, 3].map((i) => footOf("cat", rig, i));
  const sway = Math.sin(rig.timeSec * 1.7) * (1 - move * 0.5);
  const flick = rig.twitch * 0.9;
  // Carried out behind with a curled tip, streaming at a run, wrapped round
  // the paws when sat, arched and bushy when startled.
  const carried = tailAngle(rig);
  const standingTail = tailPointsInside(
    [7.6, 18.4, 0],
    CAT_TAIL,
    (s) => {
      const angle = carried(s);
      return { lift: angle.lift + flick * 0.6 * s * s, swing: angle.swing };
    },
    2.4,
    (x, y) => t(x, y).x,
  );
  const seatedTail = resamplePath(
    [
      [8, 23.2, 1.5],
      [5.4, 25, 1.4],
      [11, 25.4, 1.2],
      [15.6, 25 - flick * 1.4 - Math.max(0, sway) * 0.6, 0.9],
    ],
    CAT_TAIL.length,
  );
  const wrapped = sit * (1 - arch);
  const radii = [1.35, 1.3, 1.24, 1.17, 1.09, 1, 0.88];
  const tail = standingTail.map(([x, y], i) => {
    const [sx, sy, sr] = seatedTail[i]!;
    return [
      mixNumber(x, sx!, wrapped),
      mixNumber(y, sy!, wrapped),
      mixNumber(radii[i]!, sr!, wrapped) * (1 + 0.7 * arch),
    ] as [number, number, number];
  });
  const tip = tail.at(-1)!;
  const ear = rig.twitch * 0.8 + rig.dragX * 0.35;
  const flatten = arch * 2.2 + run * 1.4;
  const tailPart = limb(t, "main", tail);
  // A grey tip keeps the tail readable when it curls round the paws.
  const tipFrom = tail[4]!.map((c, k) => mixNumber(c, tail[5]![k]!, 0.3));
  const tailTip = limb(t, "far", [
    [tipFrom[0]!, tipFrom[1]!, tipFrom[2]! * 0.92],
    [tail[5]![0], tail[5]![1], tail[5]![2] * 0.92],
    [tip[0], tip[1], tip[2] * 0.92],
  ]);
  const parts: Part[] = [
    ...leg(t, "far", at(9.8, 12), at(20.4, 21.8), paws[0]!, at(0.9, 0.2), 1.05, 0.9),
    ...leg(t, "far", at(17, 16), at(20.2, 18), paws[1]!, at(-0.3, 0), 1, 0.9),
    ...(sit > 0.5 ? [] : [tailPart, tailTip]),
    shape(head, "far", [
      [hx - 3.8, hy - 2.4],
      [hx - 3.4 + ear - flatten, hy - 8 + rig.dragY * 0.4 + flatten * 1.4, 1],
      [hx - 0.2, hy - 4.2],
    ]),
    // Haunch, back and chest roll from a level trunk into an upright sit.
    torso(
      blob(t, "main", at(10.4, 11.6), at(19.2, 21.6) - arch - haunchLoad * 0.9, at(4.4, 4.5), at(3.9, 4.3)),
    ),
    // The shoulder blade lifts over the near fore leg as it takes the weight.
    ...(walk > 0.01
      ? [torso(blob(t, "main", 16.2, 17.4 - shoulderLoad * 1.1, 2.7, 2.5))]
      : []),
    torso(
      limb(t, "main", [
        [at(11, 12.2), at(19, 20.6) - arch * 2.4, at(3.7, 3.9)],
        [at(14, 14.6), at(18.6, 18.6) - arch * 2, at(3.6, 3.7)],
        [at(17, 16.6), at(18.8, 16.6) - arch * 0.5, at(3.7, 3.3)],
      ]),
    ),
    torso(
      blob(t, "belly", at(15, 15.6), at(20.2, 19.6) - arch * 1.4, at(4.6, 3.9), at(3.2, 4.3)),
    ),
    ...(arch > 0.2
      ? [
          core(shape(t, "main", [
            [8.6, 16.4],
            [10, 13.4 - arch * 1.4, 1],
            [11.6, 15.2],
            [13.6, 12.6 - arch * 1.6, 1],
            [15, 15],
            [17, 13.4 - arch * 1.2, 1],
            [17.6, 17],
            [12, 18],
          ])),
        ]
      : []),
    ...leg(t, "main", at(11, 13), at(20.8, 22.2), paws[2]!, at(0.9, -0.6), 1.15, 1),
    ...leg(t, "main", at(18, 17.8), at(20.6, 18.2), paws[3]!, at(-0.3, 0), 1.1, 1),
    ...(sit > 0.5 ? [tailPart, tailTip] : []),
    blob(head, "main", hx, hy, 5.1, 4.6, [
      [157.5, 1.5],
      [135, 0.9],
      [22.5, 0.8],
    ]),
    shape(head, "main", [
      [hx + 0.6, hy - 4.2],
      [hx + 3.8 + ear - flatten, hy - 8.4 + rig.dragY * 0.4 + flatten * 1.6, 1],
      [hx + 4.6, hy - 1.8],
    ]),
    shape(head, "accent", [
      [hx + 1.8, hy - 4.1],
      [hx + 3.6 + ear * 0.8 - flatten, hy - 6.6 + rig.dragY * 0.3 + flatten * 1.2, 1],
      [hx + 3.9, hy - 2.7],
    ]),
    blob(head, "belly", hx + 3, hy + 2.1, 2.3, 1.7),
    shape(head, "accent", [
      [hx + 4.4, hy + 0.7],
      [hx + 5.8, hy + 0.8],
      [hx + 5, hy + 1.8, 1],
    ]),
    line(head, "dark", 0.35, [
      [hx + 5, hy + 1.8],
      [hx + 4.6, hy + 2.8],
      [hx + 3.4, hy + 2.9],
    ]),
    line(head, "dark", 0.22, [
      [hx + 4.4, hy + 1.8],
      [hx + 8.6, hy + 1.1],
    ]),
    line(head, "dark", 0.22, [
      [hx + 4.3, hy + 2.4],
      [hx + 8.3, hy + 3.2],
    ]),
    eye(head, hx + 1.3, hy - 0.9, 1.3),
  ];
  return {
    parts,
    label: t(at(14.6, 15.6), at(19.8, 19.8) - arch),
    crown: head(hx, hy - 6.4),
    tail: t(tip[0], tip[1]),
    feet: paws,
    airborne: run > 0.5 && paws.every((foot) => !foot.planted),
    anchors: {
      mouth: head(hx + 4.6, hy + 3),
      face: head(hx + 2, hy - 0.8),
      // Sitting, the parcel slides back off the shoulders, clear of the head.
      saddle: t(at(9.8, 9.2), at(15.2, 18.4)),
    },
  };
}

function fox(rig: Rig): Scene {
  const run = rig.runWeight;
  // The gallop stretches in flight and gathers on landing.
  const gallop = Math.sin(rig.phase * TAU) * run * rig.moveWeight;
  const walk = walkWeight(rig);
  const shoulderLoad = legLoad(rig, "fox", 3) * walk;
  const haunchLoad = legLoad(rig, "fox", 2) * walk;
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig) - gallop * 0.12,
    lean:
      rig.lean * 0.4 +
      Math.sin(rig.phase * TAU) * 0.11 * run +
      Math.sin(rig.phase * TAU * 2) * 0.035 * walk,
    bob: gaitBob(rig, 0.8, 1.5),
  });
  const stride = stepBob(rig, walk);
  const head = rotateAbout(
    t,
    { x: 18, y: 17 },
    -rig.look * 0.22 + Math.sin(rig.phase * TAU * 2 - 1) * 0.04 * rig.moveWeight,
    stride.x,
    -rig.look * 0.3 - rig.dragY * 0.25 + stride.y,
  );
  const feet = [0, 1, 2, 3].map((i) => footOf("fox", rig, i));
  const wag = Math.sin(rig.timeSec * 2.1) * (1 - rig.moveWeight * 0.6);
  const swing = Math.sin(rig.phase * TAU - 1.4) * rig.moveWeight;
  const dx = rig.dragX * 0.35;
  const droop = run * 3.4;
  const tailPoints: [number, number, number][] = [
    [8, 19, 1.3],
    [5 + dx * 0.4, 17 + wag * 0.3 + droop * 0.3 - rig.dragY * 0.3, 2.4],
    [3.8 + dx, 13.6 + wag + swing + droop - rig.dragY * 0.8, 2.7],
    [5.2 + dx * 1.2, 10.4 + wag * 1.6 + swing * 1.6 + droop * 1.5 - rig.dragY, 0.6],
  ];
  const tip = tailPoints[3]!;
  const ear = rig.twitch * 0.9 + rig.dragX * 0.45;
  const parts: Part[] = [
    ...leg(t, "far", 9.6, 20.5, feet[0]!, 0.9, 1.15, 0.8),
    ...leg(t, "far", 17, 20.5, feet[1]!, -0.3, 1.1, 0.8),
    limb(t, "main", tailPoints),
    limb(t, "belly", [
      [(tailPoints[2]![0] + tip[0]) / 2, (tailPoints[2]![1] + tip[1]) / 2, 1.5],
      [tip[0], tip[1], 0.6],
    ]),
    shape(head, "far", [
      [17.6, 9],
      [16.8 + ear * 0.7, 3.4 + rig.dragY * 0.4, 1],
      [21.4, 7.4],
    ]),
    torso(blob(t, "main", 12.8, 19.4, 7.2, 4.5)),
    // Shoulder and haunch roll up in turn over the near legs.
    ...(walk > 0.01
      ? [
          torso(blob(t, "main", 16.4, 17.8 - shoulderLoad * 0.9, 2.8, 2.6)),
          torso(blob(t, "main", 9.8, 18.4 - haunchLoad * 0.7, 3, 2.8)),
        ]
      : []),
    torso(blob(t, "belly", 14.2, 20.2, 4.9, 3.4)),
    ...leg(t, "main", 10.2, 20.8, feet[2]!, 0.9, 1.2, 0.9),
    ...leg(t, "main", 17.8, 20.8, feet[3]!, -0.3, 1.15, 0.9),
    blob(head, "main", 20.6, 11.8, 5.2, 4.9, [
      [157.5, 1.9],
      [135, 0.8],
    ]),
    shape(head, "main", [
      [21.2, 7.8],
      [23.2 + ear, 2.6 + rig.dragY * 0.4, 1],
      [25, 9.2],
    ]),
    shape(head, "accent", [
      [22.3, 7.6],
      [23.2 + ear * 0.8, 4.6 + rig.dragY * 0.4, 1],
      [24, 8.4],
    ]),
    shape(head, "belly", [
      [20.4, 12.6],
      [24.4, 11.8],
      [27.4, 13.4, 1],
      [24.6, 15.4],
      [20.4, 15.6],
    ]),
    blob(head, "dark", 27, 13, 0.85, 0.75),
    line(head, "dark", 0.4, [
      [25.2, 14.3],
      [23.8, 14.8],
    ]),
    eye(head, 22.2, 10.6, 1.15),
  ];
  return {
    parts,
    label: t(14, 20),
    crown: head(20.6, 5),
    tail: t(tip[0], tip[1]),
    feet,
    airborne: run > 0.5 && feet.every((foot) => !foot.planted),
  };
}

// Bunny, owl and the walking bird hop or step around the same clock.
export function hopArc(rig: Rig): number {
  const p = frac(rig.phase);
  if (p < rig.duty) {
    return 0;
  }
  return Math.sin(((p - rig.duty) / (1 - rig.duty)) * Math.PI);
}

function bunny(rig: Rig): Scene {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const air = hopArc(rig) * move;
  const p = frac(rig.phase);
  const crouch =
    p < rig.duty ? Math.sin((p / rig.duty) * Math.PI) * 0.15 * move : -0.09 * air;
  const t = bodyTransform(rig, {
    squash: rig.squash + crouch + breathe(rig, 0.03, 3.1),
    lean:
      rig.lean * 0.4 +
      (p < rig.duty ? 0.08 : Math.cos(((p - rig.duty) / (1 - rig.duty)) * Math.PI) * -0.2) *
        move,
    lift: air * (2.2 + run * 1.8),
  });
  const head = rotateAbout(
    t,
    { x: 17, y: 17 },
    -rig.look * 0.2,
    0,
    -rig.look * 0.3 - rig.dragY * 0.2,
  );
  const hind = footOf("bunny", rig, 0);
  const front = footOf("bunny", rig, 1);
  const footLift = air * (1.8 + run);
  const hindFoot = { ...hind, y: hind.y - footLift, lifted: air };
  const frontFoot = { ...front, y: front.y - footLift * 0.7, lifted: air };
  const flop = rig.dragX * 0.8 - run * 2.6 * move;
  const bounce = rig.dragY * 0.9 + air * -0.8 + (p < rig.duty ? 1.2 * move : 0);
  // Feet stay in ground space; only the hips follow the body's squash and lean.
  const hindLeg = (role: Role, x: number, foot: number): Part[] => {
    const hip = t(x, 22.6);
    return [
      limb(identity, role, [
        [hip.x, hip.y, 1.3],
        [hindFoot.x + foot - air * 1.8, hindFoot.y - 1 + air * 0.8, 1.05],
        [hindFoot.x + foot + 2.8 - air * 2.4, hindFoot.y - 1 + air * 1.4, 1],
      ]),
    ].map(asLeg);
  };
  const ear = (role: Role, x: number, phase: number): Part =>
    limb(head, role, [
      [x, 9, 1.3],
      [x - 0.6 + flop * 0.6, 6.4 + bounce * 0.4 + run * move, 1.75],
      [
        x - 0.9 + flop * 1.3 + rig.twitch * phase,
        4.2 + bounce * 0.7 + run * 2.6 * move,
        0.9,
      ],
    ]);
  const parts: Part[] = [
    ...leg(t, "far", 17.2, 21, { ...frontFoot, x: frontFoot.x - 1.3 }, -0.2, 0.95, 0.8),
    ...hindLeg("far", 9, -1.4),
    ear("far", 17.4, -1),
    blob(t, "belly", 6.2, 18.6 - rig.dragY * 0.4, 2.3, 2.3),
    torso(blob(t, "main", 12.6, 19.4, 6.4, 5)),
    torso(blob(t, "belly", 14.2, 20.2, 4.6, 3.8)),
    ...leg(t, "main", 18, 21, frontFoot, -0.2, 1.05, 0.9),
    asLeg(blob(t, "main", 9.6, 21.2, 2.9, 2.8)),
    ...hindLeg("main", 10, 0),
    blob(head, "main", 20, 12.6, 5.3, 4.8),
    ear("main", 20.6, 1),
    limb(head, "accent", [
      [20.4 + flop * 0.3, 7.6, 0.45],
      [20 + flop * 0.7, 5.6 + bounce * 0.5 + run * move, 0.75],
      [19.7 + flop * 1.1, 4 + bounce * 0.85 + run * 2 * move, 0.35],
    ]),
    blob(head, "belly", 23, 14.6, 2.5, 1.9),
    blob(head, "accent", 24.9, 13.5 + Math.sin(rig.timeSec * 13) * 0.12, 0.75, 0.6),
    line(head, "dark", 0.22, [
      [23.2, 15.2],
      [27, 15.6],
    ]),
    line(head, "dark", 0.22, [
      [23.3, 14.5],
      [27.2, 13.8],
    ]),
    eye(head, 21.8, 11.4, 1.2),
  ];
  return {
    parts,
    label: t(13.6, 20),
    crown: head(20, 5),
    tail: t(5, 19),
    feet: [hindFoot, frontFoot],
    airborne: air > 0.1,
  };
}

function penguin(rig: Rig): Scene {
  const slide = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight * (1 - slide);
  const waddle = Math.sin(rig.phase * TAU) * 0.17 * move;
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig),
    lean: waddle + rig.lean * 0.2 * (1 - slide) + slide * 1.3,
    bob: -Math.abs(Math.cos(rig.phase * TAU)) * 0.8 * move + slide * 2.2,
    pivot: { x: 15, y: 20.5 },
  });
  const head = rotateAbout(
    t,
    { x: 15.5, y: 14 },
    -waddle * 0.6 - rig.look * 0.3 - slide * 1.05,
    -slide * 0.4,
    -rig.dragY * 0.2,
  );
  const near = footOf("penguin", rig, 0);
  const far = footOf("penguin", rig, 1);
  const kick = Math.sin(rig.timeSec * 16) * slide;
  const webbed = (role: Role, foot: FootPose, k: number): Part =>
    asLeg(limb(identity, role, [
      [
        foot.x - 1 - slide * (foot.x - 6.5),
        foot.y - 0.95 - slide * (1.6 - k),
        0.95,
      ],
      [
        foot.x + 1.7 - slide * (foot.x - 6.3),
        foot.y - 0.85 - slide * (1.8 - k),
        0.8,
      ],
    ]));
  const flap =
    Math.sin(rig.phase * TAU + 0.6) * 1.2 * move +
    Math.sin(rig.timeSec * 2) * 0.4 * (1 - rig.moveWeight) +
    rig.twitch * 2 +
    Math.max(0, -rig.squash) * 14;
  const paddle = Math.sin(rig.timeSec * 11) * 1.6 * slide;
  const parts: Part[] = [
    webbed("accentFar", far, kick),
    limb(t, "far", [
      [19.6, 15.4, 1.5],
      [22.3 + flap * 0.3 - slide * 6, 19 - flap - slide + paddle, 1.1],
      [23 + flap * 0.4 - slide * 10, 21 - flap * 1.4 - slide * 2 + paddle, 0.5],
    ]),
    // Sliding on the belly draws the body out long and narrow.
    core(blob(t, "main", 15, 18 - slide, 6.6 - slide * 1.8, 7 + slide * 1.6)),
    core(blob(t, "belly", 16.4 - slide * 0.6, 19.4 - slide, 4.9 - slide * 1.2, 5.3 + slide * 1.2)),
    webbed("accent", near, -kick),
    blob(head, "main", 16, 10.6 - slide * 2.2, 5.3, 5),
    blob(head, "belly", 18, 11.4 - slide * 2.2, 3.2, 3.3),
    shape(head, "accent", [
      [19.8, 11.2 - slide * 2.2],
      [24.6, 12.6 - slide * 2.2, 1],
      [19.6, 14 - slide * 2.2],
    ]),
    eye(head, 18.6, 9.9 - slide * 2.2, 1.05),
    joined(limb(t, "main", [
      [10.6, 15, 1.9],
      [8 - flap * 0.5 - slide * 0.5, 19.4 - flap + slide * 1.5 - paddle, 1.6],
      [7.2 - flap * 0.9, 22.4 - flap * 1.6 + slide * 2 - paddle * 1.4, 0.6],
    ])),
  ];
  return {
    parts,
    label: t(15.6, 19.6),
    crown: head(16, 5),
    tail: t(9, 23),
    feet: slide > 0.5 ? [] : [near, far],
    airborne: false,
  };
}

// A wide head with a heart-shaped face, side tufts and a long pointed wing keep
// it from reading as a cat; legs stand clear of the body so the strut shows.
function owl(rig: Rig): Scene {
  const fly = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight;
  const beat = Math.sin(rig.phase * TAU);
  // A rolling two-footed strut on the ground.
  const rock = Math.sin(rig.phase * TAU) * 0.17 * move * (1 - fly);
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig, 0.028, 1.9),
    lean: rig.lean * 0.5 + rock + fly * 0.3,
    bob: gaitBob(rig, 1.6, 0) + beat * 0.9 * fly,
    // Perched high enough that the strutting legs show.
    lift: mixNumber(1.3, 2.6, fly),
  });
  // The head stays level while the body bobs, then snaps to look around.
  const head = rotateAbout(
    t,
    { x: 16, y: 13 },
    -rig.look * 0.34 - rock * 0.8,
    Math.sin(rig.phase * TAU * 2) * 1.1 * move * (1 - fly) + rig.look * 0.8,
    -rig.dragY * 0.3 - beat * 0.5 * fly,
  );
  const near = footOf("owl", rig, 0);
  const far = footOf("owl", rig, 1);
  const leggy = (role: Role, hipX: number, foot: FootPose): Part[] => {
    const hip = t(hipX, 21.6);
    const tucked = t(hipX - 2.4, 23);
    const x = mixNumber(foot.x, tucked.x, fly);
    const y = mixNumber(foot.y, tucked.y, fly);
    return [
      limb(identity, role, [
        [hip.x, hip.y, 1.6],
        [(hip.x + x) / 2 - 0.8 - foot.lifted * 0.8, (hip.y + y) / 2, 0.9],
        [x, y - 0.9, 0.8],
      ]),
      // Three talons: two forward, one back.
      shape(identity, role, [
        [x - 2.1, y - 0.1, 1],
        [x - 0.5, y - 1.6],
        [x + 0.9, y - 1.7],
        [x + 3, y - 0.6, 1],
        [x + 1, y - 0.4],
        [x + 2.2, y + 0.25, 1],
      ]),
    ].map(asLeg);
  };
  const raise =
    fly * (4 + beat * 4) +
    Math.max(0, -rig.squash) * 16 +
    rig.twitch * 1.2;
  // Folded wings are darker than the body and stop above the legs.
  const wing = (x: number, spread: number): Part =>
    joined(shape(t, "far", [
      [x + 4.6, 14.8],
      [x + 1, 15.4 - raise * 0.4],
      [x - 4.6 - spread, 20 - raise * 1.3, 1],
      [x - 2 - spread * 0.6, 19.8 - raise],
      [x - 3 - spread * 0.6, 22.2 - raise * 0.9, 1],
      [x - 0.2, 20.6 - raise * 0.6],
      [x - 0.4, 22.6 - raise * 0.5, 1],
      [x + 3.2, 20 - raise * 0.2],
      [x + 5.4, 17.4],
    ]));
  const tufts = rig.dragX * 0.3 + rig.twitch * 0.6;
  const parts: Part[] = [
    wing(17, -fly * 1.5),
    ...leggy("accentFar", 14.2, far),
    shape(t, "far", [
      [10, 20],
      [5.2 + rig.dragX * 0.3, 23, 1],
      [8.4, 22.6],
      [9 + rig.dragX * 0.2, 24.4, 1],
      [12.6, 22.4],
    ]),
    core(blob(t, "main", 14.4, 17.8, 5.8, 5.4)),
    core(blob(t, "belly", 16.1, 18.4, 4.2, 4.3)),
    ...leggy("accent", 16, near),
    // Horn-like tufts point out sideways, never straight up like cat ears.
    tagged(
      shape(head, "far", [
        [11.6, 6.4],
        [6.6 + tufts, 3.4 + rig.twitch * 0.5, 1],
        [13.6, 5],
      ]),
      "tuft",
    ),
    tagged(
      shape(head, "far", [
        [19, 5],
        [25.4 + tufts, 3.2 - rig.twitch * 0.5, 1],
        [21.6, 6.8],
      ]),
      "tuft",
    ),
    blob(head, "main", 16.2, 9.8, 7, 5.1),
    tagged(blob(head, "belly", 14.4, 10.2, 3.3, 3.4), "disc"),
    tagged(blob(head, "belly", 19.4, 10.2, 3, 3.4), "disc"),
    // The V of the brow meets the hooked beak.
    shape(head, "far", [
      [10.6, 6.6, 1],
      [14.6, 6.8],
      [17.2, 9.4, 1],
      [19.6, 6.8],
      [23, 6.6, 1],
      [19, 8.2],
      [17.2, 11.4, 1],
      [15.2, 8.2],
    ]),
    eye(head, 14.4, 10.1, 1.7),
    eye(head, 19.8, 10.1, 1.55),
    shape(head, "accent", [
      [16, 10.8],
      [18.4, 10.8],
      [17.8, 12.4],
      [16.8, 14.2, 1],
    ]),
    wing(11.4, fly * 1.8),
  ];
  return {
    parts,
    label: t(16, 19.2),
    crown: head(16.2, 3),
    tail: t(7, 23),
    feet: fly > 0.5 ? [] : [near, far],
    airborne: fly > 0.5,
  };
}

function dragon(rig: Rig): Scene {
  const fly = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight;
  const beat = Math.sin(rig.phase * TAU);
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig, 0.035, 1.6),
    lean: rig.lean * 0.5 + Math.sin(rig.phase * TAU) * 0.08 * move,
    bob: gaitBob(rig, 1, 0) + beat * 1.1 * fly,
    lift: fly * 2.6,
  });
  const stride = stepBob(rig, move * (1 - fly));
  const head = rotateAbout(
    t,
    { x: 18, y: 17 },
    -rig.look * 0.25 + Math.sin(rig.phase * TAU * 2 - 1.2) * 0.07 * move * (1 - fly),
    stride.x,
    -rig.dragY * 0.35 - beat * 0.4 * fly + stride.y,
  );
  const near = footOf("dragon", rig, 0);
  const far = footOf("dragon", rig, 1);
  const tucked = (foot: FootPose): FootPose => ({
    ...foot,
    x: foot.x - 2.5 * fly,
    y: foot.y - 3.6 * fly,
  });
  const flapAngle =
    beat * 0.75 * fly +
    Math.sin(rig.timeSec * 1.6) * 0.1 * (1 - move) +
    Math.sin(rig.phase * TAU * 2) * 0.12 * move * (1 - fly) +
    rig.dragY * 0.08;
  const wingAt = (dx: number, role: Role): Part =>
    shape(rotateAbout(t, { x: 13, y: 16 }, flapAngle, dx, 0), role, [
      [13.6, 16],
      [11.6, 9.6],
      [9.4 - fly, 4.6 - fly, 1],
      [8, 9.4],
      [4 - fly * 2, 9.8, 1],
      [6, 12.6],
      [3.6 - fly, 15.8, 1],
      [8, 15.2],
      [11, 17.4],
    ]);
  const sway = Math.sin(rig.phase * TAU - 1.8) * move + Math.sin(rig.timeSec * 1.7) * (1 - move);
  const tail: [number, number, number][] = [
    [10, 21, 2.3],
    [6.4 + rig.dragX * 0.3, 23 + sway * 0.4, 1.7],
    [3.4 + rig.dragX * 0.6, 22 + sway * 1.1 - rig.dragY * 0.4, 1.1],
    [2.4 + rig.dragX * 0.7, 19 + sway * 1.8 - rig.dragY * 0.8, 0.5],
  ];
  const end = tail[3]!;
  const parts: Part[] = [
    wingAt(3.4, "accentFar"),
    ...leg(t, "far", 11.4, 21, tucked(far), 1, 1.5, 1.1),
    limb(t, "main", tail),
    shape(t, "accent", [
      [end[0] - 1.6, end[1] + 0.6],
      [end[0] + 0.2, end[1] - 2.4, 1],
      [end[0] + 1.8, end[1] + 0.4],
    ]),
    shape(head, "accent", [
      [17.2, 8],
      [13.8 + rig.dragX * 0.2, 4.8, 1],
      [19.4, 7],
    ]),
    torso(blob(t, "main", 13.6, 19.4, 6, 5)),
    torso(blob(t, "belly", 15, 20.2, 4.3, 3.9)),
    ...leg(t, "main", 13.6, 21.4, tucked(near), 1, 1.6, 1.2),
    torso(
      limb(t, "main", [
        [16.4, 17, 2.4],
        [19.4, 13.4, 2.4],
      ]),
    ),
    blob(head, "main", 20.6, 11, 4.6, 4.1),
    blob(head, "main", 24.4, 12.8, 3.4, 2.4),
    shape(head, "accent", [
      [20, 7.6],
      [18.6 + rig.dragX * 0.2, 3.2, 1],
      [22.4, 7.2],
    ]),
    blob(head, "dark", 26.4, 12, 0.45, 0.4),
    line(head, "dark", 0.45, [
      [23, 14],
      [25.2, 14.4],
      [27.2, 13.4],
    ]),
    eye(head, 21.8, 10, 1.3),
    limb(t, "main", [
      [18.6, 18.2, 1.1],
      [20.6, 19.8 + beat * 0.7 * move, 0.9],
      [22, 19 + beat * 0.9 * move, 0.7],
    ]),
  ];
  return {
    parts,
    label: t(14.6, 20),
    crown: head(21, 3.5),
    tail: t(end[0], end[1]),
    feet: fly > 0.5 ? [] : [near, far],
    airborne: fly > 0.5,
  };
}

// Long jointed legs with big feet and arms swinging outside the torso, so the
// march reads even at icon size.
function robot(rig: Rig): Scene {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const swing = Math.sin(rig.phase * TAU) * move;
  const t = bodyTransform(rig, {
    squash: rig.squash * 0.5 + breathe(rig, 0.012, 4),
    lean: rig.lean * 0.9,
    bob: gaitBob(rig, 1.3, 1.6),
    lift: 1.4,
  });
  const head = rotateAbout(
    t,
    { x: 15.5, y: 12 },
    Math.sin(rig.phase * TAU * 2) * 0.03 * move,
    rig.look * 1.4,
    -rig.dragY * 0.35,
  );
  const near = footOf("robot", rig, 0);
  const far = footOf("robot", rig, 1);
  const stride = (role: Role, hipX: number, foot: FootPose): Part[] => {
    const hip = t(hipX, 21.2);
    const kneeX = (hip.x + foot.x) / 2 + 0.9 * (0.7 + foot.lifted * 1.6);
    const kneeY = (hip.y + foot.y - 1.2) / 2 - foot.lifted * 0.4;
    const bright: Role = role === "far" ? "accentFar" : "accent";
    return [
      ...leg(t, role, hipX, 21.2, foot, 0.9 + foot.lifted * 0.6, 1.3, 1.9),
      blob(identity, role === "far" ? "far" : "main", kneeX, kneeY, 0.8, 0.8),
      // Big bright boots make every step read.
      shape(identity, bright, [
        [foot.x - 1.4, foot.y - 2],
        [foot.x + 1.3, foot.y - 2],
        [foot.x + 3, foot.y - 0.1, 1],
        [foot.x - 1.5, foot.y - 0.1, 1],
      ]),
    ].map(asLeg);
  };
  const arm = (role: Role, x: number, angle: number): Part[] => {
    const bend = 0.35 + run * 1;
    const elbow: [number, number, number] = [
      x + Math.sin(angle) * 3,
      14.6 + Math.cos(angle) * 3,
      0.9,
    ];
    const hx = elbow[0] + Math.sin(angle + bend) * 2.8;
    const hy = elbow[1] + Math.cos(angle + bend) * 2.8;
    return [
      limb(t, role, [[x, 14.4, 1.2], elbow, [hx, hy, 0.75]]),
      blob(t, role === "far" ? "accentFar" : "accent", hx, hy, 1.15, 1.15),
    ];
  };
  const wobble = rig.dragX * 0.9;
  const reach = 0.75 + run * 0.35;
  const parts: Part[] = [
    ...arm("far", 19.6, -swing * reach + 0.45),
    ...stride("far", 14.6, far),
    limb(t, "far", [
      [15, 4.6, 0.5],
      [15 + wobble * 0.6, 3.2, 0.45],
      [15 + wobble * 1.4, 2 + rig.dragY * 0.5, 0.4],
    ]),
    blob(t, "accent", 15 + wobble * 1.4, 1.8 + rig.dragY * 0.5, 1.15, 1.15),
    shape(t, "far", [
      [14.4, 10.8, 1],
      [17.2, 10.8, 1],
      [17.2, 13.4, 1],
      [14.4, 13.4, 1],
    ]),
    core(shape(t, "main", [
      [10.8, 13.4],
      [13, 12.6, 1],
      [18.8, 12.6, 1],
      [20.8, 13.4],
      [20.4, 20.4],
      [18.4, 21.2, 1],
      [12.8, 21.2, 1],
      [11.2, 20.4],
    ])),
    core(shape(t, "belly", [
      [12.2, 13.8, 1],
      [19.4, 13.8, 1],
      [19.4, 19.9, 1],
      [12.2, 19.9, 1],
    ])),
    core(shape(t, "far", [
      [12.8, 21, 1],
      [18.8, 21, 1],
      [17.8, 22.4],
      [13.8, 22.4],
    ])),
    ...stride("main", 16.6, near),
    shape(head, "main", [
      [10.6, 5.4],
      [13, 4.2, 1],
      [19.4, 4.2, 1],
      [22.2, 5.4],
      [22.4, 10.6],
      [20.2, 11.8, 1],
      [11.8, 11.8, 1],
      [10, 10.6],
    ]),
    blob(head, "accent", 10.4, 8, 1.3, 1.9),
    shape(head, "dark", [
      [13.4, 5.9, 1],
      [21.6, 5.9],
      [21.8, 10],
      [13.4, 10, 1],
    ]),
    eye(head, 16, 7.9, 1.1),
    eye(head, 19.6, 7.9, 1.1),
    ...arm("main", 11, swing * reach - 0.45),
  ];
  return {
    parts,
    label: t(15.8, 16.8),
    crown: head(16, 3),
    tail: t(9, 18),
    feet: [near, far],
    airborne: run > 0.5 && !near.planted && !far.planted,
  };
}

function ghost(rig: Rig): Scene {
  const run = rig.runWeight;
  const move = rig.moveWeight;
  const float = Math.sin(rig.timeSec * 2.2) * 0.9 * (1 - move * 0.5) +
    Math.sin(rig.phase * TAU) * 0.8 * move;
  const t = bodyTransform(rig, {
    squash: rig.squash * 0.9 + Math.sin(rig.timeSec * 2.2 + 1.6) * 0.025,
    lean: rig.lean * 1.8,
    lift: 1.8 + float,
    pivot: { x: 15, y: 13 },
  });
  const wave = rig.timeSec * (3 + move * 5);
  const trail = -rig.dragX * (1.3 + run);
  const hem: Corner[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const u = i / 8;
    const down = i % 2 === 0 ? 1.4 : -0.7;
    const x = 22 - u * 14 - trail * (0.4 + u * 0.9);
    const y = 22.6 + down + Math.sin(wave - i * 0.9) * 0.8 - run * u * 1.6;
    hem.push(i % 2 === 0 ? [x, y] : [x, y, 1]);
  }
  const arm = rig.dragY * 0.9 + Math.sin(wave * 0.7) * 0.6;
  const head = rotateAbout(t, { x: 15.5, y: 14 }, -rig.look * 0.2, rig.look * 0.7);
  const parts: Part[] = [
    limb(t, "far", [
      [20.6, 16.4, 1.6],
      [24.4 - run * 3, 16.8 - arm - rig.twitch, 0.8],
    ]),
    core(shape(t, "main", [
      [15, 4.6],
      [20, 6],
      [22.6, 10.4],
      [22.8, 17],
      ...hem,
      [7.6 - trail * 0.4, 16],
      [7.6, 10.4],
      [10.2, 6],
    ])),
    limb(t, "main", [
      [9.6, 16.4, 1.8],
      [5.4 - run * 0.6, 17.6 + arm * 1.3 - rig.twitch, 0.9],
    ]),
    blob(head, "accent", 14, 13.4, 1.4, 0.9),
    blob(head, "accent", 22, 13.4, 1.1, 0.9),
    eye(head, 16, 10.6, 1.5),
    eye(head, 20.6, 10.6, 1.4),
    blob(head, "dark", 18.6, 13.6, 0.9, 0.8 + run * 0.7),
  ];
  return {
    parts,
    label: t(15, 18.4),
    crown: head(15, 3),
    tail: t(9, 23),
    feet: [],
    airborne: true,
  };
}

function jellyfish(rig: Rig): Scene {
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
  const rx = 9.4 * (1 - contract * 0.16);
  const ry = 7.4 * (1 + contract * 0.12);
  const rim = 15.6 - contract * 0.8;
  const tentacle = (x: number, i: number, role: Role, r: number): Part => {
    const points: [number, number, number][] = [];
    const root = 15 + (x - 15) * (1 - contract * 0.18);
    for (let k = 0; k <= 4; k += 1) {
      const u = k / 4;
      const wave = Math.sin(rig.timeSec * (2.6 + move * 3) - k * 1.15 + i * 1.7);
      points.push([
        root + wave * u * 1.3 + rig.dragX * u * u * 2 + (x - 15) * contract * -0.12 * u,
        rim - 0.6 + u * (8.6 - move * 0.8 + contract * 1.2) + rig.dragY * u * 0.6 -
          rig.runWeight * u * u * 3,
        r * (1 - u * 0.65),
      ]);
    }
    return limb(t, role, points);
  };
  const dome: Corner[] = [
    [15, rim - ry - 3.4],
    [15 + rx * 0.72, rim - ry - 1.6],
    [15 + rx, rim - 3],
    [15 + rx * 0.96, rim + 0.8, 1],
    [15 + rx * 0.5, rim - 0.4],
    [15 + rx * 0.22, rim + 0.7],
    [15 - rx * 0.1, rim - 0.4],
    [15 - rx * 0.45, rim + 0.7],
    [15 - rx * 0.7, rim - 0.4],
    [15 - rx * 0.96, rim + 0.8, 1],
    [15 - rx, rim - 3],
    [15 - rx * 0.72, rim - ry - 1.6],
  ];
  const parts: Part[] = [
    tentacle(10, 0, "accentFar", 1),
    tentacle(20, 1, "accentFar", 1),
    tentacle(8.4, 2, "accent", 1.15),
    tentacle(13.4, 3, "accent", 1.15),
    tentacle(17.6, 4, "accent", 1.15),
    tentacle(21.8, 5, "accent", 1.15),
    core(shape(t, "main", dome)),
    core(blob(t, "belly", 15, 11.8, 5.4, 3.6)),
    blob(t, "accent", 11, rim - 2.2, 1.1, 0.75),
    blob(t, "accent", 21.6, rim - 2.2, 1.1, 0.75),
    eye(t, 14, 6.6, 1.05),
    eye(t, 19.6, 6.6, 1.05),
  ];
  return {
    parts,
    label: t(15.4, 11.8),
    crown: t(15, 3),
    tail: t(12, 22),
    feet: [],
    airborne: true,
  };
}

function axolotl(rig: Rig): Scene {
  const swim = ease(clamp(rig.runWeight, 0, 1));
  const move = rig.moveWeight;
  const wiggle = rig.phase * TAU;
  const t = bodyTransform(rig, {
    squash: rig.squash + breathe(rig),
    lean: rig.lean * 0.3 + Math.sin(wiggle) * 0.07 * swim,
    bob: gaitBob(rig, 0.5, 0) + Math.sin(wiggle - 0.8) * 0.8 * swim,
    lift: swim * 2.4,
  });
  const head = rotateAbout(
    t,
    { x: 18, y: 20 },
    -rig.look * 0.18 - Math.sin(wiggle) * 0.08 * move,
    0,
    Math.sin(wiggle + 1.2) * 0.5 * swim,
  );
  const feet = [0, 1, 2, 3].map((i) => footOf("axolotl", rig, i));
  const tuck = (foot: FootPose): FootPose => ({
    ...foot,
    x: foot.x - swim * 2.6,
    y: foot.y - swim * 2.8,
  });
  const sway = (u: number): number =>
    Math.sin(wiggle * (move > 0.1 ? 1 : 0) + rig.timeSec * 2.4 * (1 - move) - u * 2.6) *
    (0.8 + move * 1.2) * u;
  const gill = (role: Role, x: number, y: number, tx: number, ty: number, i: number): Part => {
    const flutter = Math.sin(rig.timeSec * 3 + i * 1.9) * 0.5 + rig.dragY * 0.5 + rig.twitch;
    return limb(head, role, [
      [x, y, 1],
      [(x + tx) / 2 + rig.dragX * 0.35, (y + ty) / 2 + flutter * 0.4, 1.15],
      [tx + rig.dragX * 0.9, ty + flutter, 0.4],
    ]);
  };
  const parts: Part[] = [
    ...leg(t, "far", 9.4, 22, tuck(feet[0]!), -0.5, 0.95, 0.8),
    ...leg(t, "far", 17.4, 22, tuck(feet[1]!), 0.5, 0.95, 0.8),
    limb(t, "accent", [
      [9, 20, 2.6],
      [5 + rig.dragX * 0.2, 19.4 + sway(0.6), 2.3],
      [2.4 + rig.dragX * 0.4, 18.6 + sway(1), 0.5],
    ]),
    limb(t, "main", [
      [10, 20.6, 2.9],
      [6 + rig.dragX * 0.2, 20.4 + sway(0.55), 1.7],
      [3.2 + rig.dragX * 0.4, 19.4 + sway(0.95), 0.4],
    ]),
    gill("accentFar", 23.6, 12.4, 27, 7.6, 0),
    gill("accentFar", 24.4, 14.4, 28, 12.6, 1),
    torso(blob(t, "main", 13.2, 20.2, 6.6, 4.2)),
    torso(blob(t, "belly", 14.6, 20.8, 4.9, 3.2)),
    ...leg(t, "main", 11, 22.4, tuck(feet[2]!), -0.5, 1.05, 0.9),
    ...leg(t, "main", 18.8, 22.4, tuck(feet[3]!), 0.5, 1.05, 0.9),
    gill("accent", 17, 12, 13.6, 6.4, 2),
    gill("accent", 16, 14, 10.8, 10.6, 3),
    gill("accent", 16, 16.4, 11.2, 15, 4),
    blob(head, "main", 20.4, 14.8, 6, 4.6),
    blob(head, "accent", 18.4, 16.6, 1.2, 0.8),
    eye(head, 20.6, 13.6, 1),
    eye(head, 25, 13.6, 0.95),
    line(head, "dark", 0.45, [
      [21.6, 16.2],
      [23.2, 17.2],
      [24.8, 16.2],
    ]),
  ];
  return {
    parts,
    label: t(14.2, 20.8),
    crown: head(20, 8),
    tail: t(3, 19),
    feet: swim > 0.5 ? [] : feet,
    airborne: swim > 0.5,
  };
}

function hummingbird(rig: Rig): Scene {
  const move = rig.moveWeight;
  const run = rig.runWeight;
  // Any faster and the stop-motion styles alias it into a slow flap.
  const beatHz = 6.6;
  const beat = Math.sin(rig.timeSec * TAU * beatHz);
  const hover = Math.sin(rig.timeSec * 3.1) * 0.7 * (1 - move * 0.6) +
    Math.sin(rig.phase * TAU) * 0.9 * move;
  const dart = Math.sin(rig.timeSec * 1.3) * 0.5 * (1 - move);
  const t = bodyTransform(rig, {
    squash: rig.squash * 0.7 + beat * 0.012,
    lean: rig.lean * 1.6 + run * 0.28,
    lift: 2.4 + hover,
    pivot: { x: 15, y: 17 },
  });
  const moved = rotateAbout(t, { x: 15, y: 17 }, 0, dart);
  const head = rotateAbout(
    moved,
    { x: 17.6, y: 14 },
    -rig.look * 0.28 - run * 0.2,
    0,
    -rig.dragY * 0.2,
  );
  const wing = (role: Role, dx: number, lag: number): Part => {
    const angle = Math.sin(rig.timeSec * TAU * beatHz - lag) * 1.05 - 0.15;
    return joined(shape(rotateAbout(moved, { x: 14.6, y: 15 }, angle, dx, 0), role, [
      [16, 14.6],
      [11.4, 11],
      [5.4, 8.6, 1],
      [7.6, 12.4],
      [8, 14.6, 1],
      [11, 15.6],
      [14, 16.8],
    ]));
  };
  const fan = Math.sin(rig.timeSec * 4) * 0.5 + rig.dragY * 0.6 + rig.twitch;
  const parts: Part[] = [
    wing("accentFar", 2.6, 0.9),
    shape(moved, "accent", [
      [11, 18],
      [4 + rig.dragX * 0.4, 19.4 + fan, 1],
      [7.8, 21],
      [4.6 + rig.dragX * 0.4, 24 + fan, 1],
      [12.6, 21.4],
    ]),
    line(moved, "dark", 0.45, [
      [14.6, 21],
      [13.8, 22.8],
      [14.8, 23],
    ]),
    line(moved, "dark", 0.45, [
      [16.6, 20.6],
      [16.4, 22.4],
      [17.4, 22.4],
    ]),
    core(shape(moved, "main", [
      [19.4, 13],
      [20.6, 17],
      [18, 20.6],
      [13.6, 22],
      [9.6, 20.4, 1],
      [10, 16.4],
      [13.6, 13.6],
    ])),
    core(blob(moved, "belly", 15.2, 17.8, 3.9, 3.5)),
    blob(head, "main", 19.6, 11.6, 4, 3.8, [[225, 0.9]]),
    blob(head, "belly", 20.8, 13.6, 2.3, 1.5),
    shape(head, "dark", [
      [22.8, 10.8, 1],
      [29, 11.6, 1],
      [22.8, 12.4, 1],
    ]),
    eye(head, 21, 10.9, 1.05),
    wing("accent", -0.6, 0),
  ];
  return {
    parts,
    label: moved(15, 17.6),
    crown: head(19.6, 5),
    tail: moved(5, 22),
    feet: [],
    airborne: true,
  };
}

const BUILDERS: Readonly<Record<RigSpecies, Builder>> = {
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

export function buildScene(species: RigSpecies, rig: Rig): Scene {
  return BUILDERS[species](rig);
}
