// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Draws a rigged companion on a canvas and keeps it performing between the
// frames the main process sends. The preview page uses this same class.

import type { ArtStyle, RigSpecies } from "../domain/companion-art";
import {
  CompanionAnimator,
  REST_RIG,
  stillRig,
  type Rig,
} from "../domain/companion-motion";
import {
  FIT,
  MODEL_CAT_STAND_IN,
  paintCompanion,
  placeLabel,
  PoseSampler,
  type DrawOp,
  type Painting,
} from "../domain/companion-paint";
import { catGlyphColorForBody } from "../domain/cat-render";
import type { ClipboardComedyFrame } from "../domain/clipboard-comedy";
import {
  ANIME_HALO_WIDTH,
  CLAY_LIP,
  HALO_WIDTH,
  LABEL_DROP,
  LABEL_GLYPHS,
  LabelStabilizer,
} from "../domain/label-fit";
import { pitchTransform } from "../domain/pitch";
import { modelCatAsset } from "../domain/model-cat-asset";
import type { MotionState } from "../domain/types";
import { loadModelCat } from "./model-cat-loader";
import { ModelCatRenderer } from "./model-cat-renderer";
import { PhotoRenderer } from "./photo-renderer";

export type StageInput = Readonly<{
  species: RigSpecies;
  artStyle: ArtStyle;
  motion: MotionState;
  facesRight: boolean;
  // Window origin and size on the desktop, used to measure ground speed.
  x: number;
  y: number;
  width: number;
  height: number;
  coat: string | null;
  // The long-haired Cat's auto coat: a solid natural colour (see PaintOptions).
  solidCoat?: boolean;
  // Clipboard comedy props, for the Cat.
  clipboard?: ClipboardComedyFrame;
  startled: boolean;
  reducedMotion: boolean;
  // Tip toward travel, nose-up positive.
  pitch?: number;
  glyphs: readonly Readonly<{ text: "" | "A" | "한"; opacity: number }>[];
}>;

const SPEED_WINDOW_MS = 120;
// Idle acting is slow, so it does not need the full display refresh rate.
const IDLE_TICK_MS = 40;

export type WindowSample = Readonly<{ at: number; x: number; y: number }>;

// Desktop pixels per second the window covered over the recent samples.
export function groundSpeed(
  samples: readonly WindowSample[],
  nowMs: number,
): number {
  const first = samples[0];
  const last = samples.at(-1);
  if (first === undefined || last === undefined) {
    return 0;
  }
  let distance = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const from = samples[i - 1]!;
    const to = samples[i]!;
    // The body tips toward its travel, so climbing strides like walking.
    distance += Math.hypot(to.x - from.x, to.y - from.y);
  }
  return distance / recentSeconds(first, last, nowMs);
}

// The net velocity over the recent samples, for what trails behind the body.
export function groundVelocity(
  samples: readonly WindowSample[],
  nowMs: number,
): Readonly<{ x: number; y: number }> {
  const first = samples[0];
  const last = samples.at(-1);
  if (first === undefined || last === undefined) {
    return { x: 0, y: 0 };
  }
  const seconds = recentSeconds(first, last, nowMs);
  return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
}

// While frames keep arriving, measure between them; once they stop, the
// elapsed time grows and the speed decays.
function recentSeconds(first: WindowSample, last: WindowSample, nowMs: number): number {
  const end = nowMs - last.at < 40 ? last.at : nowMs;
  return Math.max(0.016, (end - first.at) / 1000);
}

// One WebGL context per page and renderer, shared by every stage (browsers cap
// the count).
const photoRenderers = new WeakMap<Document, PhotoRenderer>();
const modelRenderers = new WeakMap<Document, ModelCatRenderer>();

function photoRenderer(document: Document): PhotoRenderer {
  let renderer = photoRenderers.get(document);
  if (renderer === undefined) {
    renderer = new PhotoRenderer(document);
    photoRenderers.set(document, renderer);
  }
  return renderer;
}

function modelRenderer(document: Document): ModelCatRenderer {
  let renderer = modelRenderers.get(document);
  if (renderer === undefined) {
    renderer = new ModelCatRenderer(document);
    modelRenderers.set(document, renderer);
  }
  return renderer;
}

export class CompanionStage {
  private input: StageInput | null = null;
  private animator: CompanionAnimator | null = null;
  private sampler = new PoseSampler();
  private stabilizer = new LabelStabilizer();
  private actor = "";
  private samples: WindowSample[] = [];
  private lastTickMs: number | null = null;
  private lastDrawKey = "";
  // The coat's lag and the time when last drawn.
  private drawnFur: readonly number[] = [];
  private drawnAt = 0;
  private jumped = false;
  // Distance walked along the body, in rig units, for the planted feet.
  private travel = 0;
  private lastPoint: Readonly<{ x: number; y: number }> | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  update(input: StageInput, nowMs: number): void {
    const actor = `${input.species}:${input.artStyle}`;
    if (actor !== this.actor) {
      this.actor = actor;
      this.animator = new CompanionAnimator(input.species, input.artStyle);
      this.sampler = new PoseSampler();
      this.stabilizer = new LabelStabilizer();
    }
    const last = this.samples.at(-1);
    if (last !== undefined && Math.hypot(input.x - last.x, input.y - last.y) > 200) {
      this.samples = [];
      this.jumped = true;
    }
    if (
      this.input !== null &&
      (this.input.width !== input.width || this.input.height !== input.height)
    ) {
      this.jumped = true;
    }
    this.samples.push({ at: nowMs, x: input.x, y: input.y });
    this.input = input;
    this.advanceTravel(input);
    if (input.artStyle === "model" && modelCatAsset() === null && !this.awaitingModel) {
      this.awaitingModel = true;
      void loadModelCat(this.canvas.ownerDocument).then((loaded) => {
        if (loaded) this.redraw();
      });
    }
  }

  stop(): void {
    this.input = null;
    this.actor = "";
    this.animator = null;
    this.samples = [];
    this.lastTickMs = null;
    this.lastDrawKey = "";
    this.jumped = false;
    this.lastPoint = null;
  }

  // Positions are rounded like the window bounds, so planted feet stay on one
  // pixel. Moving on a tipped body, its feet stride along the tip.
  private advanceTravel(input: StageInput): void {
    const x = Math.round(input.x);
    const y = Math.round(input.y);
    const units = viewScale(input.width, input.height) * FIT;
    if (this.lastPoint === null || this.jumped) {
      this.travel = x / units;
    } else {
      const facing = input.facesRight ? 1 : -1;
      const pitch = input.pitch ?? 0;
      this.travel +=
        ((x - this.lastPoint.x) * Math.cos(pitch) -
          facing * (y - this.lastPoint.y) * Math.sin(pitch)) /
        units;
    }
    this.lastPoint = { x, y };
  }

  // The animation state after the latest tick, for inspection and tests.
  get pose(): Rig {
    return this.lastRig;
  }

  private lastRig: Rig = REST_RIG;
  private shown: Rig | null = null;
  private awaitingModel = false;

  // Paints the latest frame again, for assets that finish loading.
  private redraw(): void {
    this.lastDrawKey = "";
    if (this.input !== null && this.shown !== null) {
      this.draw(this.input, this.shown);
    }
  }

  tick(nowMs: number): void {
    const input = this.input;
    if (input === null || this.animator === null) {
      return;
    }
    const elapsed =
      this.lastTickMs === null ? 0 : (nowMs - this.lastTickMs) / 1000;
    if (
      !input.reducedMotion &&
      input.motion === "idle" &&
      this.lastTickMs !== null &&
      nowMs - this.lastTickMs < IDLE_TICK_MS
    ) {
      return;
    }
    this.lastTickMs = nowMs;
    let rig: Rig;
    if (input.reducedMotion) {
      rig = {
        ...stillRig(input.species, "idle", 0),
        facing: input.facesRight ? 1 : -1,
      };
    } else {
      // Also trims the samples to the recent ones the velocity uses.
      const speed = this.speed(input, nowMs);
      const units = viewScale(input.width, input.height) * FIT;
      const velocity = groundVelocity(this.samples, nowMs);
      this.lastRig = this.animator.step(
        {
          motion: input.motion,
          speed,
          travel: this.travel,
          facesRight: input.facesRight,
          startled: input.startled,
          jumped: this.jumped,
          velocity: { x: velocity.x / units, y: velocity.y / units },
          pitch: input.pitch ?? 0,
        },
        elapsed,
      );
      this.jumped = false;
      rig = this.sampler.sample(this.lastRig, input.artStyle);
    }
    this.draw(input, rig);
  }

  // View-box units per second, from how far the window actually travelled.
  // The painter draws at FIT scale, so the rig has to stride that much further.
  private speed(input: StageInput, nowMs: number): number {
    while (
      this.samples.length > 1 &&
      this.samples[0]!.at < nowMs - SPEED_WINDOW_MS
    ) {
      this.samples.shift();
    }
    return (
      groundSpeed(this.samples, nowMs) /
      viewScale(input.width, input.height) /
      FIT
    );
  }

  private draw(input: StageInput, rig: Rig): void {
    this.shown = rig;
    const ratio = globalThis.devicePixelRatio || 1;
    const width = Math.round(input.width * ratio);
    const height = Math.round(input.height * ratio);
    const options = {
      species: input.species,
      artStyle: input.artStyle,
      rig,
      coat: input.coat,
      solidCoat: input.solidCoat === true,
      pixelsPerUnit: viewScale(input.width, input.height),
      ...(input.clipboard === undefined ? {} : { clipboard: input.clipboard }),
    };
    let painting = paintCompanion(options);
    // A 3D render is costly, so changes too small to see do not redraw it.
    const layer = painting.raster;
    const key = JSON.stringify(
      [
        width,
        height,
        painting.ops,
        layer === undefined || !("model" in layer) ? layer : layer.key,
        painting.overlay,
        painting.label,
        input.glyphs,
        // The tip toward travel, to about a third of a degree.
        Math.round((input.pitch ?? 0) * 200),
        Math.round(rig.facing * 50),
      ],
      layer === undefined
        ? undefined
        : (name, value: unknown) =>
            // The coat's lag is weighed separately below.
            name === "sway"
              ? undefined
              : typeof value === "number" && Math.abs(value) < 1e4
                ? Math.round(value * 25) / 25
                : value,
    );
    // The coat alone redraws when its tips move much, else at most ten times a
    // second, so the idle breeze stays cheap.
    const fur = [...rig.fur.trail.flat(), ...rig.fur.tail];
    const moved = fur.reduce((most, bend, i) => Math.max(most, Math.abs(bend - (this.drawnFur[i] ?? 0))), 0);
    if (key === this.lastDrawKey && (moved < 0.05 || (moved < 0.1 && rig.timeSec - this.drawnAt < 0.099))) {
      return;
    }
    this.drawnFur = fur;
    this.drawnAt = rig.timeSec;
    this.lastDrawKey = key;
    let raster: HTMLCanvasElement | null = null;
    // Small renders are supersampled for clean edges, large ones are not.
    const zoom = Math.min(2, Math.max(1, 150 / width));
    const size = [Math.round(width * zoom), Math.round(height * zoom)] as const;
    if (painting.raster !== undefined && "model" in painting.raster) {
      const asset = modelCatAsset();
      raster =
        asset === null
          ? null
          : modelRenderer(this.canvas.ownerDocument).render(asset, painting.raster, ...size, () =>
              this.redraw(),
            );
      if (raster === null) {
        const coat = options.solidCoat ? input.coat : MODEL_CAT_STAND_IN;
        painting = paintCompanion({ ...options, artStyle: "photo", coat });
      }
    }
    if (painting.raster !== undefined && !("model" in painting.raster)) {
      raster = photoRenderer(this.canvas.ownerDocument).render(painting.raster, ...size);
      if (raster === null) {
        painting = paintCompanion({ ...options, artStyle: "anime" });
      }
    }
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const context = this.canvas.getContext("2d");
    if (context === null) {
      return;
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    // The label is fitted only when the picture changes.
    const placed = placeLabel(painting, input.reducedMotion ? undefined : this.stabilizer, rig);
    const tip = pitchTransform(input.species, input.species, input.pitch ?? 0, rig.facing);
    drawPainting(context, input, placed, raster, width, height, tip);
  }
}

function viewScale(width: number, height: number): number {
  return Math.max(0.1, Math.min(width / 30, height / 28));
}

// tip rotates the companion toward its travel; the ground under it stays level
// and fades as the body leaves it.
export function drawPainting(
  context: CanvasRenderingContext2D,
  input: Pick<StageInput, "artStyle" | "glyphs">,
  painting: Painting,
  raster: HTMLCanvasElement | null,
  width: number,
  height: number,
  tip: readonly [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0],
): void {
  const scale = viewScale(width, height);
  const left = (width - 30 * scale) / 2;
  const top = (height - 28 * scale) / 2;
  context.save();
  context.translate(left, top);
  context.scale(scale, scale);
  context.lineJoin = "round";
  context.lineCap = "round";
  const ground = painting.backdrop ?? 0;
  const lifted = Math.min(1, Math.abs(Math.atan2(tip[1], tip[0])) / 0.55);
  for (const op of painting.ops.slice(0, ground)) {
    drawOp(context, { ...op, alpha: (op.alpha ?? 1) * (1 - 0.75 * lifted) }, scale);
  }
  context.transform(...tip);
  for (const op of painting.ops.slice(ground)) {
    drawOp(context, op, scale);
  }
  if (raster !== null) {
    context.save();
    context.imageSmoothingQuality = "high";
    context.drawImage(raster, -left / scale, -top / scale, width / scale, height / scale);
    context.restore();
  }
  for (const op of painting.overlay ?? []) {
    drawOp(context, op, scale);
  }
  if (painting.labelOps !== undefined) {
    context.save();
    if (painting.labelClip !== undefined) {
      context.clip(new Path2D(painting.labelClip));
    }
    for (const op of painting.labelOps) {
      drawOp(context, op, scale);
    }
    context.restore();
  }
  drawGlyphs(context, input, painting, scale);
  context.restore();
}

function drawOp(
  context: CanvasRenderingContext2D,
  op: DrawOp,
  scale: number,
): void {
  const path = new Path2D(op.path);
  context.save();
  if (op.clip !== undefined) {
    context.clip(new Path2D(op.clip));
  }
  context.globalAlpha = Math.min(1, Math.max(0, op.alpha ?? 1));
  let paint: string | CanvasGradient = op.color;
  if (op.gradient !== undefined) {
    const { x0, y0, r0, x1, y1, r1, stops } = op.gradient;
    const gradient = context.createRadialGradient(x0, y0, r0, x1, y1, r1);
    for (const [offset, color] of stops) {
      gradient.addColorStop(offset, color);
    }
    paint = gradient;
  }
  if (op.blur !== undefined && op.blur > 0) {
    // Shadow blur is measured in device pixels, not view units.
    context.shadowColor = op.color;
    context.shadowBlur = op.blur * scale;
  }
  if (op.kind === "fill") {
    context.fillStyle = paint;
    context.fill(path);
  } else {
    context.strokeStyle = paint;
    context.lineWidth = op.width ?? 0.5;
    context.stroke(path);
  }
  context.restore();
}

export function drawGlyphs(
  context: CanvasRenderingContext2D,
  input: Pick<StageInput, "artStyle" | "glyphs">,
  painting: Painting,
  scale: number,
): void {
  // The label, its outline and its glow all shrink with the fit.
  const fit = painting.labelScale ?? 1;
  if (fit <= 0) {
    return;
  }
  for (const { text, opacity } of input.glyphs) {
    if (text === "" || opacity <= 0) {
      continue;
    }
    const color = catGlyphColorForBody(text, painting.labelSurface);
    const size = LABEL_GLYPHS[text].size * painting.glyphScale * fit;
    context.save();
    if (painting.labelClip !== undefined) {
      context.clip(new Path2D(painting.labelClip));
    }
    context.globalAlpha = Math.min(1, opacity);
    context.font = `800 ${size}px "SF Pro Rounded", "Apple SD Gothic Neo", "Segoe UI", "Malgun Gothic", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const { x, y } = painting.label;
    const at = y + LABEL_DROP * fit;
    if (painting.labelHalo !== undefined) {
      context.strokeStyle = painting.labelHalo;
      context.lineWidth = (painting.labelHaloWidth ?? HALO_WIDTH) * fit;
      context.lineJoin = "round";
      context.strokeText(text, x, at);
    } else if (input.artStyle === "anime") {
      context.strokeStyle = "#ffffff";
      context.lineWidth = ANIME_HALO_WIDTH * fit;
      context.lineJoin = "round";
      context.strokeText(text, x, at);
    } else if (input.artStyle === "clay") {
      // Pressed into the clay: a light lip below the letter.
      context.fillStyle = "rgba(255,255,255,0.8)";
      context.fillText(text, x + CLAY_LIP.x * fit, at + CLAY_LIP.y * fit);
    } else {
      context.shadowColor = color;
      context.shadowBlur = 1.4 * scale * fit;
    }
    context.fillStyle = color;
    context.fillText(text, x, at);
    context.restore();
  }
}
