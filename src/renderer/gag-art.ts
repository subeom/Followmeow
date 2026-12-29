// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Props for the copy routines, drawn over the companion in its 30 x 28 view.
// Everything is laid out facing right and mirrored for a left-facing companion.
// Markup uses presentation attributes only; the page allows no inline styles.

import type { ArtStyleChoice } from "../domain/companion-art";
import {
  GAG_DURATION_MS,
  track,
  type ClipboardGag,
} from "../domain/clipboard-gags";

type Theme = Readonly<{
  ink: string;
  width: number;
  paper: string;
  accent: string;
  box: string;
  boxShade: string;
  fish: string;
  star: string;
  key: string;
  light: string;
}>;

const CLASSIC: Theme = {
  ink: "#44505F",
  width: 0.55,
  paper: "#FFFFFF",
  accent: "#5DA9E9",
  box: "#D9A066",
  boxShade: "#B67F4A",
  fish: "#86BDEB",
  star: "#FFCF4A",
  key: "#E5E7EB",
  light: "#7FE3A0",
};

export const GAG_THEMES: Readonly<Record<ArtStyleChoice, Theme>> = Object.freeze({
  classic: CLASSIC,
  anime: {
    ...CLASSIC,
    ink: "#1F1A2E",
    width: 0.75,
    accent: "#FF6FA5",
    box: "#EDB36B",
    boxShade: "#C9854A",
    fish: "#57C8F5",
    star: "#FFE14A",
  },
  clay: {
    ink: "none",
    width: 0,
    paper: "#F4EDE0",
    accent: "#E07A5F",
    box: "#C98B5B",
    boxShade: "#A96F44",
    fish: "#81B29A",
    star: "#F2CC8F",
    key: "#D8CFC0",
    light: "#9BC59D",
  },
  watercolor: {
    ...CLASSIC,
    ink: "#3f4579",
    width: 0.4,
    paper: "rgba(251,246,234,0.92)",
    accent: "rgba(86,122,214,0.82)",
    box: "rgba(196,142,94,0.82)",
    boxShade: "rgba(150,96,70,0.85)",
    fish: "rgba(96,168,214,0.8)",
    star: "rgba(242,196,84,0.9)",
  },
  oil: {
    ...CLASSIC,
    ink: "#231a2e",
    width: 0.8,
    paper: "#FFF1D2",
    accent: "#E8502A",
    box: "#B8763A",
    boxShade: "#7E4A24",
    fish: "#2F86B5",
    star: "#FFC23D",
    key: "#D9CBB6",
    light: "#6FB48C",
  },
  // Props with natural materials next to the realistic Cat.
  photo: {
    ...CLASSIC,
    ink: "#3a2f28",
    width: 0.3,
    paper: "#F7F4EE",
    accent: "#C0583F",
    box: "#B08152",
    boxShade: "#86603B",
    fish: "#7F9AAE",
    star: "#F0C869",
    key: "#D5D3CF",
    light: "#8DB98E",
  },
  // The same natural props next to the 3D model.
  model: {
    ...CLASSIC,
    ink: "#3a2f28",
    width: 0.3,
    paper: "#F7F4EE",
    accent: "#C0583F",
    box: "#B08152",
    boxShade: "#86603B",
    fish: "#7F9AAE",
    star: "#F0C869",
    key: "#D5D3CF",
    light: "#8DB98E",
  },
  scifi: {
    ink: "#9FF3FF",
    width: 0.45,
    paper: "rgba(170,235,255,0.55)",
    accent: "#4DE8FF",
    box: "rgba(40,130,255,0.78)",
    boxShade: "rgba(20,70,190,0.85)",
    fish: "rgba(90,220,255,0.7)",
    star: "#BDF7FF",
    key: "rgba(130,220,255,0.55)",
    light: "#7DFFD0",
  },
});

export type GagArtOptions = Readonly<{
  facesRight: boolean;
  glyph: "" | "A" | "한";
  style: ArtStyleChoice;
}>;

const GROUND = 23.7;

const n = (value: number): string => (Math.round(value * 100) / 100).toString();

function paint(theme: Theme, fill: string, extra = ""): string {
  const stroke =
    theme.ink === "none"
      ? ""
      : ` stroke="${theme.ink}" stroke-width="${n(theme.width)}" stroke-linejoin="round" stroke-linecap="round"`;
  return `fill="${fill}"${stroke}${extra}`;
}

function line(theme: Theme, width = 0.7): string {
  const color = theme.ink === "none" ? theme.boxShade : theme.ink;
  return `fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"`;
}

function group(x: number, y: number, rotate: number, body: string, scale = 1, opacity = 1): string {
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rotate)}) scale(${n(scale)})" opacity="${n(opacity)}">${body}</g>`;
}

function star(theme: Theme, x: number, y: number, r: number, spin: number, opacity = 1): string {
  const points = Array.from({ length: 10 }, (_unused, i) => {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 === 0 ? r : r * 0.45;
    return `${n(Math.cos(angle) * radius)},${n(Math.sin(angle) * radius)}`;
  }).join(" ");
  return group(x, y, spin, `<polygon points="${points}" ${paint(theme, theme.star)}/>`, 1, opacity);
}

function fish(theme: Theme, x: number, y: number, rotate: number, opacity = 1): string {
  return group(
    x,
    y,
    rotate,
    `<path d="M -3.2 0 C -1.6 -2.4 2.4 -2.6 4.2 0 C 2.4 2.6 -1.6 2.4 -3.2 0 Z" ${paint(theme, theme.fish)}/>` +
      `<path d="M -3 0 L -5.6 -2.1 L -4.9 0 L -5.6 2.1 Z" ${paint(theme, theme.fish)}/>` +
      `<circle cx="2.4" cy="-0.5" r="0.55" fill="${theme.ink === "none" ? "#2B2B33" : theme.ink}"/>`,
    1,
    opacity,
  );
}

function pawPrint(color: string): string {
  return (
    `<ellipse cx="0" cy="1.2" rx="2.1" ry="1.7" fill="${color}"/>` +
    `<circle cx="-2.2" cy="-0.9" r="0.85" fill="${color}"/>` +
    `<circle cx="-0.8" cy="-2.1" r="0.9" fill="${color}"/>` +
    `<circle cx="0.9" cy="-2.1" r="0.9" fill="${color}"/>` +
    `<circle cx="2.3" cy="-0.9" r="0.85" fill="${color}"/>`
  );
}

function label(text: string, x: number, y: number, size: number, color: string): string {
  return text === ""
    ? ""
    : `<text x="${n(x)}" y="${n(y)}" text-anchor="middle" dominant-baseline="central" font-family="'Apple SD Gothic Neo','Malgun Gothic',sans-serif" font-weight="700" font-size="${n(size)}" fill="${color}">${text}</text>`;
}

// Each routine draws itself at a time; `x` mirrors a coordinate and `turn`
// mirrors an angle for a left-facing companion.
type Scene = (
  ms: number,
  theme: Theme,
  x: (value: number) => number,
  turn: number,
  options: GagArtOptions,
) => string;

const SCENES: Readonly<Record<ClipboardGag, Scene>> = {
  copier(ms, theme, x, turn) {
    let out = "";
    // The scanner bar sweeps the companion, then flashes.
    if (ms >= 340 && ms < 940) {
      const y = track(ms, [[340, 4], [920, 24, "linear"]]);
      out +=
        `<rect x="2" y="${n(y - 1.6)}" width="26" height="3.2" fill="${theme.light}" opacity="0.35"/>` +
        `<rect x="2" y="${n(y - 0.45)}" width="26" height="0.9" rx="0.45" ${paint(theme, theme.light)}/>`;
    }
    const flash = track(ms, [[880, 0], [930, 0.85, "linear"], [1_120, 0]]);
    if (flash > 0) {
      out += `<rect x="1" y="3" width="28" height="22" rx="6" fill="#FFFFFF" opacity="${n(flash)}"/>`;
    }
    // Out comes the copy: a paw print, not the real thing.
    if (ms >= 1_000 && ms < 2_200) {
      const px = track(ms, [[1_000, 14], [1_380, 6, "out"], [2_150, 3.4]]);
      const py = track(ms, [[1_000, 21], [1_380, 9, "out"], [1_600, 8.2], [2_150, 20, "in"]]);
      const tilt = track(ms, [[1_000, 0], [1_380, -14], [1_700, 10], [1_950, -12], [2_150, 6]]);
      const fade = track(ms, [[1_900, 1], [2_180, 0]]);
      out += group(
        x(px),
        py,
        tilt * turn,
        `<rect x="-4.2" y="-5.2" width="8.4" height="10.4" rx="0.7" ${paint(theme, theme.paper)}/>` +
          group(0, 0.4, 0, pawPrint(theme.accent), 1),
        track(ms, [[1_000, 0.3], [1_250, 1, "out"]]),
        fade,
      );
    }
    return out;
  },

  fishBonk(ms, theme, x, turn) {
    let out = "";
    if (ms < 1_900) {
      // Drops, bonks the head, bounces and flops away behind.
      const fx = track(ms, [[0, 19], [470, 19], [700, 16], [1_100, 8, "linear"], [1_880, -5, "in"]]);
      const fy = track(ms, [[0, -5], [460, 6.4, "in"], [700, 1.6, "out"], [1_100, 21, "in"], [1_300, 17, "out"], [1_480, 21, "in"], [1_880, 22]]);
      const angle = track(ms, [[0, 80], [460, 0], [700, -70], [1_100, -200, "linear"], [1_300, -165], [1_480, -200], [1_880, -250]]);
      out += fish(theme, x(fx), fy, angle * turn);
    }
    if (ms >= 450 && ms < 640) {
      out +=
        `<path d="M ${n(x(14))} 5 L ${n(x(11.6))} 3.6 M ${n(x(16))} 3.4 L ${n(x(15))} 1 M ${n(x(24))} 5 L ${n(x(26.4))} 3.4 M ${n(x(22.4))} 3.4 L ${n(x(23.6))} 1.2" ${line(theme)}/>`;
    }
    if (ms >= 500 && ms < 1_600) {
      const fade = track(ms, [[1_350, 1], [1_580, 0]]);
      for (let i = 0; i < 3; i += 1) {
        const angle = (ms / 1_000) * Math.PI * 2.6 + (i * Math.PI * 2) / 3;
        out += star(theme, x(19 + Math.cos(angle) * 5.4), 4.6 + Math.sin(angle) * 1.7, 1.8, ms / 4 + i * 30, fade);
      }
    }
    return out;
  },

  boxHide(ms, theme, x, turn, options) {
    if (ms >= 2_150) {
      return "";
    }
    // The box drops over the companion, peeks, and pops off.
    const lift = track(ms, [[0, -28], [290, 0, "in"], [370, -1.4, "out"], [460, 0, "in"], [1_820, 0], [2_120, -30, "in"]]);
    const shake = track(ms, [[1_080, 0], [1_140, -1], [1_220, 1], [1_300, -0.6], [1_380, 0]]);
    const spin = track(ms, [[1_820, 0], [2_120, -22]]) * turn;
    const eyes =
      ms > 520 && ms < 1_820
        ? (() => {
            const look = track(ms, [[700, 0], [820, -0.75], [1_050, -0.75], [1_170, 0.75], [1_460, 0.75], [1_580, 0]]) * turn;
            const open = track(ms, [[520, 0], [640, 1], [1_640, 1], [1_690, 0.1], [1_740, 1]]);
            const eye = (cx: number) =>
              `<ellipse cx="${n(cx)}" cy="-3.4" rx="1.55" ry="${n(1.55 * open)}" fill="#FFFFFF"/>` +
              `<circle cx="${n(cx + look)}" cy="-3.4" r="${n(0.8 * open)}" fill="#20232B"/>`;
            return (
              `<rect x="-7.4" y="-5.6" width="14.8" height="4.4" rx="2.2" fill="#20232B" opacity="0.82"/>` +
              eye(-3.3) +
              eye(3.3)
            );
          })()
        : "";
    return group(
      x(15) + shake,
      15.4 + lift,
      spin,
      // Lid flaps, the front face, tape and the input language.
      `<path d="M -11 -8 L -13.6 -11.6 L -2.6 -11.2 L 0 -8 Z" ${paint(theme, theme.boxShade)}/>` +
        `<path d="M 11 -8 L 13.6 -11.6 L 2.6 -11.2 L 0 -8 Z" ${paint(theme, theme.boxShade)}/>` +
        `<rect x="-11.4" y="-8" width="22.8" height="16.4" rx="0.8" ${paint(theme, theme.box)}/>` +
        `<rect x="-2" y="-8" width="4" height="2.2" fill="${theme.boxShade}"/>` +
        eyes +
        label(options.glyph, 0, 3.6, 7.4, theme.ink === "none" ? "#4A2E1C" : theme.ink),
    );
  },

  planeLoop(ms, theme, x, turn) {
    let out = "";
    const HIT = 1_220;
    if (ms >= 320 && ms < HIT) {
      // Out in front, up and over, and back into the head from behind.
      const u = track(ms, [[320, 0], [HIT, 1, "linear"]]);
      const bezier = (a: number, b: number, c: number, d: number) =>
        (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u * u * c + u ** 3 * d;
      const slope = (a: number, b: number, c: number, d: number) =>
        3 * (1 - u) ** 2 * (b - a) + 6 * (1 - u) * u * (c - b) + 3 * u * u * (d - c);
      const px = bezier(23, 30, 6, 9);
      const py = bezier(13, 3, -2, 8);
      const angle = (Math.atan2(slope(13, 3, -2, 8), slope(23, 30, 6, 9) * turn) * 180) / Math.PI;
      out += group(
        x(px),
        py,
        angle,
        `<path d="M 4.4 0 L -3.6 -3 L -1.6 0 L -3.6 3 Z" ${paint(theme, theme.paper)}/>` +
          `<path d="M 4.4 0 L -1.6 0" ${line(theme, 0.45)}/>`,
      );
    }
    if (ms >= HIT && ms < 1_640) {
      const pop = track(ms, [[HIT, 0.4], [HIT + 90, 1.25, "out"], [HIT + 180, 1]]);
      out +=
        group(
          x(20),
          4.8,
          0,
          `<path d="M -0.9 -3.4 L 0.9 -3.4 L 0.45 0.9 L -0.45 0.9 Z" ${paint(theme, theme.accent)}/>` +
            `<circle cx="0" cy="2.6" r="0.95" ${paint(theme, theme.accent)}/>`,
          pop,
        ) +
        `<path d="M ${n(x(8))} 6 L ${n(x(5.6))} 4.4 M ${n(x(8))} 9.6 L ${n(x(5))} 9.8 M ${n(x(9))} 3.6 L ${n(x(8))} 1.6" ${line(theme)}/>`;
    }
    if (ms >= HIT && ms < 2_200) {
      // The crumpled plane drops and rolls off.
      const bx = track(ms, [[HIT, 9], [1_520, 6], [1_900, 3, "linear"]]);
      const by = track(ms, [[HIT, 8], [1_520, 21.6, "in"], [1_660, 18.6, "out"], [1_800, 21.6, "in"]]);
      const fade = track(ms, [[1_950, 1], [2_180, 0]]);
      out += group(
        x(bx),
        by,
        ((ms - HIT) / 2) * -turn,
        `<polygon points="-2.2,-0.6 -0.8,-2.1 1.3,-1.7 2.2,0 1.1,1.9 -1,2 -2,0.9" ${paint(theme, theme.paper)}/>` +
          `<path d="M -1.2 -0.6 L 0.3 0.4 L 1.4 -0.6 M 0.3 0.4 L -0.2 1.6" ${line(theme, 0.35)}/>`,
        1,
        fade,
      );
    }
    return out;
  },

  sneeze(ms, theme, x, turn) {
    let out = "";
    // Three little tickles, one for each "ah".
    for (const [from, size] of [[120, 1], [420, 1.3], [700, 1.7]] as const) {
      if (ms >= from && ms < from + 170) {
        out +=
          `<path d="M ${n(x(27))} 8 l ${n(1.6 * size * turn)} ${n(-1 * size)} M ${n(x(27.4))} 11 l ${n(1.9 * size * turn)} 0 M ${n(x(26.6))} 14 l ${n(1.6 * size * turn)} ${n(1 * size)}" ${line(theme)}/>`;
      }
    }
    if (ms >= 860 && ms < 1_060) {
      out +=
        `<path d="M ${n(x(25))} 8 L ${n(x(29.4))} 5.4 M ${n(x(26))} 12 L ${n(x(29.8))} 12 M ${n(x(25))} 16 L ${n(x(29.4))} 18.6 M ${n(x(23.6))} 5.6 L ${n(x(26))} 2" ${line(theme, 0.9)}/>`;
    }
    if (ms >= 870 && ms < 2_100) {
      // Scraps blow forward, arc back over the companion and drift down.
      const t = (ms - 870) / 1_000;
      const fade = track(ms, [[1_700, 1], [2_080, 0]]);
      for (let i = 0; i < 7; i += 1) {
        const vx = 8 - i * 4.6;
        const vy = -15 + (i % 3) * 4.5;
        const px = Math.min(29, Math.max(1.5, 24 + vx * t * (1 - t * 0.3)));
        const py = Math.min(GROUND - 0.5, 12 + vy * t + 16 * t * t);
        const size = i % 2 === 0 ? 1 : 0.75;
        out += group(
          x(px),
          py,
          (ms / 2.4 + i * 51) * turn,
          `<rect x="-1.5" y="-1.1" width="3" height="2.2" rx="0.3" ${paint(theme, i % 3 === 0 ? theme.accent : theme.paper)}/>`,
          size,
          fade,
        );
      }
    }
    return out;
  },

  keyboard(ms, theme, x, turn) {
    let out = "";
    const slide = track(ms, [[0, 16], [320, 0, "out"], [1_900, 0], [2_180, 16, "in"]]);
    const keys: string[] = [];
    const struck = Math.floor(ms / 55);
    for (let row = 0; row < 2; row += 1) {
      for (let column = 0; column < 5; column += 1) {
        const hit =
          ms > 320 && ms < 1_480 && (struck * 7 + row * 3) % 5 === column;
        keys.push(
          `<rect x="${n(-5.2 + column * 2.15)}" y="${n(-1.7 + row * 1.85 + (hit ? 0.35 : 0))}" width="1.75" height="1.35" rx="0.3" fill="${hit ? theme.star : theme.paper}"/>`,
        );
      }
    }
    out += group(
      x(23.2 + slide),
      23,
      0,
      `<rect x="-6" y="-2.5" width="12" height="4.9" rx="1" ${paint(theme, theme.key)}/>${keys.join("")}`,
    );
    if (ms >= 420 && ms < 1_520) {
      // Code floats up from the paws.
      for (let i = 0; i < 2; i += 1) {
        const from = 420 + i * 420;
        if (ms >= from && ms < from + 680) {
          const rise = (ms - from) / 680;
          out += label(
            i === 0 ? "&lt;/&gt;" : "{ }",
            x(26.4 - i * 1.6),
            13 - rise * 9,
            4.6,
            theme.ink === "none" ? theme.accent : theme.ink,
          );
        }
      }
    }
    if (ms >= 1_520 && ms < 1_700) {
      // The last key, hit hard.
      out +=
        `<path d="M ${n(x(18))} 21.6 L ${n(x(15.6))} 19.8 M ${n(x(28))} 21 L ${n(x(29.6))} 19 M ${n(x(23))} 19 L ${n(x(23))} 16.8" ${line(theme, 0.9)}/>`;
    }
    if (ms >= 1_640 && ms < 2_200) {
      const pop = track(ms, [[1_640, 0.2], [1_780, 1.25, "out"], [1_880, 1]]);
      const fade = track(ms, [[2_020, 1], [2_190, 0]]);
      out += group(
        x(23),
        5.4,
        track(ms, [[1_640, -30], [1_800, 0, "out"]]) * turn,
        `<circle cx="0" cy="0" r="3.4" ${paint(theme, theme.light)}/>` +
          `<path d="M -1.7 0.1 L -0.4 1.5 L 2 -1.3" fill="none" stroke="#163A2A" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round"/>`,
        pop,
        fade,
      );
    }
    return out;
  },
};

export function gagMarkup(
  kind: ClipboardGag,
  ms: number,
  options: GagArtOptions,
): string {
  if (!Number.isFinite(ms) || ms < 0 || ms >= GAG_DURATION_MS[kind]) {
    return "";
  }
  const turn = options.facesRight ? 1 : -1;
  const x = options.facesRight
    ? (value: number) => value
    : (value: number) => 30 - value;
  return SCENES[kind](ms, GAG_THEMES[options.style], x, turn, options);
}
