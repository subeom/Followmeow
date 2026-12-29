// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Fits the 한/A label, outline included, inside a companion's trunk: the largest
// size up to the preferred one that lies on the body, clear of the head, legs,
// tail and anything else drawn over it, as near its usual spot as that allows.
// Units are view-box units.

export type Point = Readonly<{ x: number; y: number }>;
export type Polygon = readonly Point[];

// Cells around the label's usual spot, blocked until the region frees them.
export type LabelCells = Readonly<{
  x0: number;
  y0: number;
  cols: number;
  rows: number;
  size: number;
  blocked: Uint8Array;
}>;

// Paints a companion into the cells in drawing order: its trunk frees them and
// whatever is drawn over the trunk blocks them again.
export type LabelRegion = (cells: LabelCells) => void;

// Half the label's size at its preferred size, outline included, and its centre
// relative to the point the glyph is anchored at.
export type Footprint = Readonly<{ halfW: number; halfH: number; dx: number; dy: number }>;

export type LabelPlacement = Readonly<{
  // Where the glyph is anchored, and how far the label shrinks.
  x: number;
  y: number;
  scale: number;
  // The free area around it, to clip the drawing to.
  clip: string;
}>;

const CELL = 0.2;
// Kept clear around the label, a cell.
const MARGIN = 0.2;
// Thinner lines would slip between cell centres.
const THINNEST = 0.3;
// How far from its usual spot the label may move.
const REACH = 4;
const STEP = 0.2;
// Smaller than this it is no label at all; the clip still keeps it on the body.
const MIN_SCALE = 0.2;
// How far past the footprint the clip extends.
const CLIP_ROOM = 1;

// The 한/A label as drawGlyphs writes it: the font size of each letter in units,
// and its heavy rounded ink per em as measured in the app (width, height and how
// far its centre sits above the middle baseline).
export const LABEL_GLYPHS = {
  한: { size: 6, width: 0.827, height: 0.876, rise: 0.124 },
  A: { size: 6.8, width: 0.633, height: 0.686, rise: 0.134 },
} as const;
// How far below the anchor the middle baseline goes.
export const LABEL_DROP = 0.25;
// Outline widths, the clay letter's lip, and the hologram display's padding.
export const HALO_WIDTH = 1.2;
export const ANIME_HALO_WIDTH = 1.3;
export const CLAY_LIP: Point = { x: 0.25, y: 0.35 };
export const PANEL_PAD = 0.5;

// The label's size at full strength: both letters, so a switch never resizes
// it, plus `pad` on every side and a lip below right.
export function labelFootprint(glyphScale: number, pad: number, lip: Point = { x: 0, y: 0 }): Footprint {
  let halfW = 0;
  let top = Infinity;
  let bottom = -Infinity;
  for (const glyph of Object.values(LABEL_GLYPHS)) {
    const size = glyph.size * glyphScale;
    halfW = Math.max(halfW, (glyph.width * size) / 2);
    top = Math.min(top, LABEL_DROP - (glyph.rise + glyph.height / 2) * size);
    bottom = Math.max(bottom, LABEL_DROP + (glyph.height / 2 - glyph.rise) * size);
  }
  top -= pad;
  bottom += pad + lip.y;
  return { halfW: halfW + pad + lip.x / 2, halfH: (bottom - top) / 2, dx: lip.x / 2, dy: (top + bottom) / 2 };
}

export function fillCells(cells: LabelCells, polygon: Polygon, blocked: 0 | 1): void {
  if (polygon.length < 3) return;
  let top = Infinity;
  let bottom = -Infinity;
  for (const p of polygon) {
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  const { x0, y0, cols, rows, size } = cells;
  const first = Math.max(0, Math.ceil((top - y0) / size - 0.5));
  const last = Math.min(rows - 1, Math.floor((bottom - y0) / size - 0.5));
  const crossings: number[] = [];
  for (let row = first; row <= last; row += 1) {
    const y = y0 + (row + 0.5) * size;
    crossings.length = 0;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
      const a = polygon[i]!;
      const b = polygon[j]!;
      if (a.y > y !== b.y > y) {
        crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    crossings.sort((p, q) => p - q);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil((crossings[k]! - x0) / size - 0.5));
      const to = Math.min(cols - 1, Math.floor((crossings[k + 1]! - x0) / size - 0.5));
      for (let col = from; col <= to; col += 1) cells.blocked[row * cols + col] = blocked;
    }
  }
}

// Blocks what a line of the given width covers.
export function blockLine(cells: LabelCells, points: Polygon, width: number): void {
  const { x0, y0, cols, rows, size } = cells;
  const reach = Math.max(width, THINNEST) / 2;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const first = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach - y0) / size));
    const last = Math.min(rows - 1, Math.floor((Math.max(a.y, b.y) + reach - y0) / size));
    const from = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach - x0) / size));
    const to = Math.min(cols - 1, Math.floor((Math.max(a.x, b.x) + reach - x0) / size));
    for (let row = first; row <= last; row += 1) {
      for (let col = from; col <= to; col += 1) {
        const px = x0 + (col + 0.5) * size - a.x;
        const py = y0 + (row + 0.5) * size - a.y;
        const t = length === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / length));
        if (Math.hypot(px - t * dx, py - t * dy) <= reach) cells.blocked[row * cols + col] = 1;
      }
    }
  }
}

// Blocks a shape and a rim of the given width around it, for its outline.
export function blockShape(cells: LabelCells, polygon: Polygon, rim = 0): void {
  fillCells(cells, polygon, 1);
  if (rim > 0 && polygon.length > 1) blockLine(cells, [...polygon, polygon[0]!], rim);
}

// Keeps the label at least `rim` inside a silhouette, for an outline drawn
// along it.
export function blockEdge(cells: LabelCells, silhouette: readonly Polygon[], rim: number): void {
  const { cols, rows, size } = cells;
  const outside = new Uint8Array(cols * rows).fill(1);
  for (const shape of silhouette) fillCells({ ...cells, blocked: outside }, shape, 0);
  // Cell centres sit up to a cell off the edge itself.
  const limit = rim + size;
  const reach = Math.ceil(limit / size);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const at = row * cols + col;
      // Only the outside cells along the edge reach into the shape.
      if (
        outside[at] !== 1 ||
        (outside[at - 1] !== 0 && outside[at + 1] !== 0 && outside[at - cols] !== 0 && outside[at + cols] !== 0)
      ) {
        continue;
      }
      for (let y = Math.max(0, row - reach); y <= Math.min(rows - 1, row + reach); y += 1) {
        for (let x = Math.max(0, col - reach); x <= Math.min(cols - 1, col + reach); x += 1) {
          if (Math.hypot(x - col, y - row) * size <= limit) cells.blocked[y * cols + x] = 1;
        }
      }
    }
  }
}

type PaintedOp = Readonly<{ kind: "fill" | "stroke"; path: string; width?: number; alpha?: number }>;

// Blocks what draw ops paint over the body, unless they are barely there.
export function blockOps(cells: LabelCells, ops: readonly PaintedOp[]): void {
  for (const op of ops) {
    if ((op.alpha ?? 1) < 0.15) continue;
    for (const shape of pathPolygons(op.path)) {
      if (op.kind === "fill") fillCells(cells, shape, 1);
      else blockLine(cells, shape, op.width ?? 0.5);
    }
  }
}

// Points along a smooth closed outline, as smoothPath draws it.
export function outline(points: readonly (Point & Readonly<{ sharp?: boolean }>)[], samples = 5): Point[] {
  const count = points.length;
  const at = (i: number) => points[((i % count) + count) % count]!;
  const out: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const [before, from, to, after] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const k1 = from.sharp ? 0 : 1 / 6;
    const k2 = to.sharp ? 0 : 1 / 6;
    const c1 = { x: from.x + (to.x - before.x) * k1, y: from.y + (to.y - before.y) * k1 };
    const c2 = { x: to.x - (after.x - from.x) * k2, y: to.y - (after.y - from.y) * k2 };
    for (let s = 0; s < samples; s += 1) out.push(cubic(from, c1, c2, to, s / samples));
  }
  return out;
}

function cubic(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
  };
}

export function circle(x: number, y: number, r: number, sides = 10): Point[] {
  return Array.from({ length: sides }, (_unused, i) => ({
    x: x + Math.cos((i / sides) * Math.PI * 2) * r,
    y: y + Math.sin((i / sides) * Math.PI * 2) * r,
  }));
}

export function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: readonly Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

// The closed shapes of path data made of absolute M, L, C and Z.
export function pathPolygons(d: string): Point[][] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: Point[][] = [];
  let shape: Point[] = [];
  let i = 0;
  const point = (): Point => ({ x: Number(tokens[i++]), y: Number(tokens[i++]) });
  const flush = () => {
    if (shape.length > 1) out.push(shape);
    shape = [];
  };
  let command = "";
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (/[MLCZ]/.test(token)) {
      command = token;
      i += 1;
    }
    if (command === "M") {
      flush();
      shape.push(point());
      command = "L";
    } else if (command === "L") {
      shape.push(point());
    } else if (command === "C") {
      const from = shape.at(-1)!;
      const [c1, c2, to] = [point(), point(), point()];
      for (let s = 1; s <= 5; s += 1) shape.push(cubic(from, c1, c2, to, s / 5));
    } else if (command === "Z") {
      if (shape.length > 0) shape.push(shape[0]!);
      flush();
      command = "";
    } else {
      i += 1;
    }
  }
  flush();
  return out;
}

type Grid = LabelCells & Readonly<{ sums: Int32Array }>;

function gridFor(region: LabelRegion, preferred: Point, footprint: Footprint): Grid {
  const spanX = footprint.halfW + REACH + CLIP_ROOM;
  const spanY = footprint.halfH + REACH + CLIP_ROOM;
  const cols = Math.ceil((2 * spanX) / CELL);
  const rows = Math.ceil((2 * spanY) / CELL);
  const cells: LabelCells = {
    x0: preferred.x - spanX,
    y0: preferred.y - spanY,
    cols,
    rows,
    size: CELL,
    blocked: new Uint8Array(cols * rows).fill(1),
  };
  region(cells);
  const stride = cols + 1;
  const sums = new Int32Array(stride * (rows + 1));
  for (let row = 0; row < rows; row += 1) {
    let line = 0;
    for (let col = 0; col < cols; col += 1) {
      line += cells.blocked[row * cols + col]!;
      sums[(row + 1) * stride + col + 1] = sums[row * stride + col + 1]! + line;
    }
  }
  return { ...cells, sums };
}

// Offsets from where the search starts, nearest first and sideways before up
// or down.
const OFFSETS: readonly Point[] = (() => {
  const steps = Math.round(REACH / STEP);
  const out: Point[] = [];
  for (let i = -steps; i <= steps; i += 1) {
    for (let j = -steps; j <= steps; j += 1) out.push({ x: i * STEP, y: j * STEP });
  }
  const distance = (p: Point) => Math.round((p.x * p.x + p.y * p.y) / (STEP * STEP));
  return out.sort((p, q) => distance(p) - distance(q) || Math.abs(p.y) - Math.abs(q.y));
})();

function free(grid: Grid, cx: number, cy: number, halfW: number, halfH: number): boolean {
  const left = Math.floor((cx - halfW - grid.x0) / CELL);
  const right = Math.floor((cx + halfW - grid.x0) / CELL) + 1;
  const top = Math.floor((cy - halfH - grid.y0) / CELL);
  const bottom = Math.floor((cy + halfH - grid.y0) / CELL) + 1;
  if (left < 0 || top < 0 || right > grid.cols || bottom > grid.rows) return false;
  const s = grid.sums;
  const stride = grid.cols + 1;
  return s[bottom * stride + right]! - s[top * stride + right]! - s[bottom * stride + left]! + s[top * stride + left]! === 0;
}

function nearest(grid: Grid, from: Point, footprint: Footprint, scale: number): Point | null {
  const halfW = footprint.halfW * scale + MARGIN;
  const halfH = footprint.halfH * scale + MARGIN;
  for (const offset of OFFSETS) {
    const x = from.x + offset.x;
    const y = from.y + offset.y;
    if (free(grid, x, y, halfW, halfH)) return { x, y };
  }
  return null;
}

// The largest scale with a free spot, and that spot.
function largest(grid: Grid, preferred: Point, footprint: Footprint): Readonly<{ at: Point; scale: number }> {
  const whole = nearest(grid, preferred, footprint, 1);
  if (whole !== null) return { at: whole, scale: 1 };
  let low = MIN_SCALE;
  let high = 1;
  let at = nearest(grid, preferred, footprint, low) ?? preferred;
  for (let i = 0; i < 7; i += 1) {
    const mid = (low + high) / 2;
    const found = nearest(grid, preferred, footprint, mid);
    if (found === null) {
      high = mid;
    } else {
      low = mid;
      at = found;
    }
  }
  return { at, scale: low };
}

function rectPath(x1: number, y1: number, x2: number, y2: number): string {
  return `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z`;
}

// The free cells around the label, as rows of rectangles. Cells sampled at
// their centres can overhang an edge, so those next to blocked ones are left out.
function freeArea(grid: Grid, centre: Point, halfW: number, halfH: number): string {
  const clampCol = (value: number) => Math.max(1, Math.min(grid.cols - 1, value));
  const clampRow = (value: number) => Math.max(1, Math.min(grid.rows - 1, value));
  const left = clampCol(Math.floor((centre.x - halfW - grid.x0) / CELL));
  const right = clampCol(Math.ceil((centre.x + halfW - grid.x0) / CELL));
  const top = clampRow(Math.floor((centre.y - halfH - grid.y0) / CELL));
  const bottom = clampRow(Math.ceil((centre.y + halfH - grid.y0) / CELL));
  const at = (origin: number, cell: number) => Math.round((origin + cell * CELL) * 100) / 100;
  const inner = (row: number, col: number): boolean => {
    const i = row * grid.cols + col;
    const b = grid.blocked;
    return b[i] === 0 && b[i - 1] === 0 && b[i + 1] === 0 && b[i - grid.cols] === 0 && b[i + grid.cols] === 0;
  };
  const parts: string[] = [];
  for (let row = top; row < bottom; row += 1) {
    let start = -1;
    for (let col = left; col <= right; col += 1) {
      const open = col < right && inner(row, col);
      if (open && start < 0) start = col;
      if (!open && start >= 0) {
        parts.push(rectPath(at(grid.x0, start), at(grid.y0, row), at(grid.x0, col), at(grid.y0, row + 1)));
        start = -1;
      }
    }
  }
  return parts.join(" ");
}

function preferredCentre(anchor: Point, footprint: Footprint): Point {
  return { x: anchor.x + footprint.dx, y: anchor.y + footprint.dy };
}

function placement(grid: Grid, centre: Point, footprint: Footprint, scale: number): LabelPlacement {
  const halfW = footprint.halfW * scale;
  const halfH = footprint.halfH * scale;
  // The label's own box, verified free, is never clipped, with room for
  // anti-aliasing: the free cells stop one short of blocked ones, which can graze it.
  const boxW = halfW + MARGIN / 2;
  const boxH = halfH + MARGIN / 2;
  const box = free(grid, centre.x, centre.y, halfW + MARGIN, halfH + MARGIN)
    ? rectPath(centre.x - boxW, centre.y - boxH, centre.x + boxW, centre.y + boxH)
    : "";
  const clip = `${freeArea(grid, centre, halfW + CLIP_ROOM, halfH + CLIP_ROOM)} ${box}`.trim();
  return {
    x: centre.x - footprint.dx * scale,
    y: centre.y - footprint.dy * scale,
    scale,
    // Nothing free: clip to nothing rather than not at all.
    clip: clip === "" ? "M 0 0 Z" : clip,
  };
}

export function fitLabel(region: LabelRegion, anchor: Point, footprint: Footprint): LabelPlacement {
  const preferred = preferredCentre(anchor, footprint);
  const grid = gridFor(region, preferred, footprint);
  const best = largest(grid, preferred, footprint);
  return placement(grid, best.at, footprint, best.scale);
}

// A walk or run cycle: the label keeps the smallest size it needed lately.
const HOLD_SEC = 1.2;
// How fast it grows back, in full sizes per second.
const GROW_PER_SEC = 0.5;

// Keeps an animated label steady: it shrinks at once, grows back gently and
// moves no further than it has to.
export class LabelStabilizer {
  private recent: { at: number; scale: number }[] = [];
  private scale = 1;
  private offset: Point = { x: 0, y: 0 };
  private at: number | null = null;

  // A passing frame, such as a turn's, gets its own fit and is not held.
  place(region: LabelRegion, anchor: Point, footprint: Footprint, timeSec: number, passing = false): LabelPlacement {
    if (passing) {
      return fitLabel(region, anchor, footprint);
    }
    const preferred = preferredCentre(anchor, footprint);
    const grid = gridFor(region, preferred, footprint);
    const best = largest(grid, preferred, footprint);
    const elapsed = this.at === null ? null : timeSec - this.at;
    if (elapsed === null || elapsed < 0 || elapsed > HOLD_SEC) {
      this.recent = [];
      this.offset = { x: 0, y: 0 };
    }
    this.at = timeSec;
    this.recent.push({ at: timeSec, scale: best.scale });
    this.recent = this.recent.filter((entry) => entry.at > timeSec - HOLD_SEC);
    const target = Math.min(...this.recent.map((entry) => entry.scale));
    this.scale =
      this.recent.length === 1 ? target : Math.min(target, this.scale + GROW_PER_SEC * (elapsed ?? 0));
    // Start from where it was, drifting home.
    const from = { x: preferred.x + this.offset.x * 0.9, y: preferred.y + this.offset.y * 0.9 };
    const centre = nearest(grid, from, footprint, this.scale) ?? best.at;
    this.offset = { x: centre.x - preferred.x, y: centre.y - preferred.y };
    return placement(grid, centre, footprint, this.scale);
  }
}
