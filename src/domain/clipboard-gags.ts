// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Short comedy routines played on a new copy. They only ever see the kind and
// size class of the copy, never its contents. Each routine stays inside the
// companion's own window, which is always kept clear of the cursor.

import type {
  ClipboardProp,
  ClipboardWeightTier,
} from "./clipboard-comedy";

export const CLIPBOARD_GAGS = [
  "copier",
  "fishBonk",
  "boxHide",
  "planeLoop",
  "sneeze",
  "keyboard",
] as const;

export type ClipboardGag = (typeof CLIPBOARD_GAGS)[number];

// Announces a running routine; a new id starts it from the beginning.
export type ClipboardGagFrame = Readonly<{ kind: ClipboardGag; id: number }>;

export const GAG_DURATION_MS: Readonly<Record<ClipboardGag, number>> =
  Object.freeze({
    copier: 2_200,
    fishBonk: 2_000,
    boxHide: 2_400,
    planeLoop: 2_200,
    sneeze: 2_200,
    keyboard: 2_200,
  });

// Picks the routine for a copy; `turn` counts earlier routines so that the
// same kind of copy does not repeat the same joke.
export function pickClipboardGag(
  prop: ClipboardProp,
  weightTier: ClipboardWeightTier,
  turn: number,
): ClipboardGag | null {
  if (prop === "none" || weightTier === "none") {
    return null;
  }
  const bulky = weightTier !== "light";
  const choices: Readonly<
    Record<Exclude<ClipboardProp, "none">, readonly ClipboardGag[]>
  > = {
    secret: ["boxHide"],
    fish: ["fishBonk"],
    link: ["planeLoop", "copier"],
    code: ["keyboard", "copier"],
    scroll: bulky ? ["sneeze", "copier"] : ["copier", "planeLoop", "sneeze"],
  };
  const list = choices[prop];
  return list[Math.abs(Math.trunc(turn)) % list.length]!;
}

export type GagPose = Readonly<{
  // In artwork units: dx is forward, dy is downward.
  dx: number;
  dy: number;
  // Squash and stretch about the feet.
  sx: number;
  sy: number;
  // Degrees, positive leaning forward.
  lean: number;
  alpha: number;
}>;

export const REST_GAG_POSE: GagPose = Object.freeze({
  dx: 0,
  dy: 0,
  sx: 1,
  sy: 1,
  lean: 0,
  alpha: 1,
});

export type Ease = "smooth" | "in" | "out" | "linear";

export type Key = readonly [ms: number, value: number, ease?: Ease];

// Value at a time along keyframes; each segment eases as its end key says.
export function track(ms: number, keys: readonly Key[]): number {
  const first = keys[0]!;
  if (ms <= first[0]) {
    return first[1];
  }
  for (let i = 1; i < keys.length; i += 1) {
    const [end, value, ease = "smooth"] = keys[i]!;
    if (ms <= end) {
      const [start, from] = keys[i - 1]!;
      const u = end === start ? 1 : (ms - start) / (end - start);
      const eased =
        ease === "linear"
          ? u
          : ease === "in"
            ? u * u
            : ease === "out"
              ? 1 - (1 - u) * (1 - u)
              : u * u * (3 - 2 * u);
      return from + (value - from) * eased;
    }
  }
  return keys[keys.length - 1]![1];
}

type PoseTracks = Partial<Readonly<Record<keyof GagPose, readonly Key[]>>>;

// Every routine starts and ends at rest.
const POSES: Readonly<Record<ClipboardGag, PoseTracks>> = {
  // Pressed flat under a scanner, then springing back and shaking it off.
  copier: {
    sx: [[0, 1], [260, 0.96], [360, 1.16, "in"], [900, 1.16], [1_040, 0.9, "out"], [1_200, 1.04], [1_340, 1]],
    sy: [[0, 1], [260, 1.06], [360, 0.78, "in"], [900, 0.78], [1_040, 1.14, "out"], [1_200, 0.95], [1_340, 1]],
    lean: [[1_500, 0], [1_600, 8], [1_710, -8], [1_820, 6], [1_930, -4], [2_040, 0]],
  },
  fishBonk: {
    sx: [[360, 1], [440, 0.96], [480, 1.28, "out"], [610, 0.9], [740, 1.07], [860, 0.98], [960, 1]],
    sy: [[360, 1], [440, 1.05], [480, 0.68, "out"], [610, 1.14], [740, 0.92], [860, 1.03], [960, 1]],
    lean: [[520, 0], [720, -9], [920, 8], [1_120, -6], [1_320, 4], [1_520, 0]],
  },
  // Looks up, hides in the box, and hops out.
  boxHide: {
    alpha: [[0, 1], [290, 1], [300, 0, "linear"], [1_880, 0], [1_890, 1, "linear"]],
    lean: [[0, 0], [160, -9], [290, -9], [300, 0, "linear"]],
    sy: [[0, 1], [200, 1.08], [300, 1], [1_880, 0.8, "linear"], [2_060, 1.16], [2_220, 0.92], [2_400, 1]],
    sx: [[1_880, 1], [1_890, 1.14, "linear"], [2_060, 0.9], [2_220, 1.06], [2_400, 1]],
    dy: [[1_890, 0], [2_060, -2.4, "out"], [2_220, 0, "in"]],
  },
  // Wind up, throw, then get clipped from behind.
  planeLoop: {
    lean: [[0, 0], [260, -12], [320, -12], [420, 12, "out"], [640, 0], [1_180, 0], [1_240, 16, "out"], [1_440, -7], [1_640, 4], [1_820, 0]],
    dx: [[0, 0], [300, -1.4], [420, 1.4, "out"], [720, 0], [1_190, 0], [1_250, 1.8, "out"], [1_600, 0]],
    sy: [[1_180, 1], [1_240, 0.86, "out"], [1_420, 1.06], [1_600, 1]],
  },
  // Ah... Ah... AH... CHOO.
  sneeze: {
    sy: [[0, 1], [170, 1.07], [300, 1.03], [440, 1.12], [560, 1.08], [720, 1.2], [840, 1.2], [900, 0.72, "in"], [1_060, 1.08], [1_260, 0.96], [1_460, 1]],
    sx: [[720, 1], [840, 0.94], [900, 1.24, "in"], [1_060, 0.96], [1_260, 1.02], [1_460, 1]],
    lean: [[0, 0], [170, -5], [440, -9], [720, -13], [840, -13], [900, 16, "in"], [1_120, -7], [1_360, 3], [1_580, 0]],
    dx: [[560, 0], [840, -1.4], [900, 2.2, "in"], [1_120, -1.4], [1_520, 0]],
  },
  // A burst of typing, one triumphant hit, done.
  keyboard: {
    lean: [[0, 0], [300, 9], [1_480, 9], [1_600, -9, "out"], [1_800, 0]],
    dy: [[1_520, 0], [1_660, -2.6, "out"], [1_800, 0, "in"]],
    sy: [[1_780, 1], [1_840, 0.86, "out"], [1_980, 1.05], [2_100, 1]],
    sx: [[1_780, 1], [1_840, 1.12, "out"], [1_980, 0.97], [2_100, 1]],
  },
};

export function gagPose(kind: ClipboardGag, ms: number): GagPose {
  if (!Number.isFinite(ms) || ms <= 0 || ms >= GAG_DURATION_MS[kind]) {
    return REST_GAG_POSE;
  }
  const tracks = POSES[kind];
  const at = (key: keyof GagPose): number => {
    const keys = tracks[key];
    return keys === undefined ? REST_GAG_POSE[key] : track(ms, keys);
  };
  // Typing paws patter between the keyframes.
  const patter =
    kind === "keyboard" && ms > 320 && ms < 1_480
      ? -Math.abs(Math.sin((ms / 1_000) * Math.PI * 9)) * 0.9
      : 0;
  return {
    dx: at("dx"),
    dy: at("dy") + patter,
    sx: at("sx"),
    sy: at("sy"),
    lean: at("lean"),
    alpha: at("alpha"),
  };
}
