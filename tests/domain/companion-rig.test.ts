// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { describe, expect, it, vi } from "vitest";
import {
  ART_STYLES,
  RIG_SPECIES,
  rigArtStyle,
} from "../../src/domain/companion-art";
import {
  CompanionAnimator,
  stillRig,
  type MotionInput,
  type Rig,
} from "../../src/domain/companion-motion";
import {
  paintCompanion,
  SPECIES_PALETTES,
  turnYaw,
  type DrawOp,
} from "../../src/domain/companion-paint";
import { GROUND_Y, type Scene } from "../../src/domain/companion-parts";
import { OIL_PAINTER } from "../../src/domain/paint-oil";
import { jellyWarp } from "../../src/domain/paint-watercolor";
import { MAX_PRIMS, SHAPE, SLOT, type Vec3 } from "../../src/domain/photo-kit";
import { buildPhoto, photoYaw, projectPhoto } from "../../src/domain/photo-scene";
import { buildScene } from "../../src/domain/companion-species";
import { buildTurnScene } from "../../src/domain/companion-turn";
import { CompanionStage, groundSpeed } from "../../src/renderer/companion-canvas";

function input(
  motion: MotionInput["motion"],
  speed: number,
  extra: Partial<MotionInput> = {},
): MotionInput {
  return {
    motion,
    speed,
    travel: 0,
    facesRight: true,
    startled: false,
    ...extra,
  };
}

// The window travels as far as the reported speed says it does.
const travelled = new WeakMap<CompanionAnimator, number>();

function run(
  animator: CompanionAnimator,
  state: MotionInput,
  seconds: number,
  each?: (rig: Rig) => void,
): Rig {
  let travel = travelled.get(animator) ?? 0;
  let rig = animator.step({ ...state, travel }, 0);
  for (let t = 0; t < seconds; t += 1 / 60) {
    travel += (state.facesRight ? 1 : -1) * (state.speed / 60);
    rig = animator.step({ ...state, travel }, 1 / 60);
    each?.(rig);
  }
  travelled.set(animator, travel);
  return rig;
}

// Side pose plus the three-quarter and front poses used while turning.
function scenes(species: (typeof RIG_SPECIES)[number], rig: Rig): Scene[] {
  return [
    buildScene(species, rig),
    buildTurnScene(species, rig, Math.PI / 4),
    buildTurnScene(species, rig, Math.PI / 2),
  ];
}

describe("rigged companions", () => {
  it("never slides a planted foot through start, walk, run and stop", () => {
    for (const species of ["cat", "fox", "owl", "robot", "dragon", "axolotl"] as const) {
      for (const direction of [1, -1]) {
        const animator = new CompanionAnimator(species, "anime");
        const anchors = new Map<number, number>();
        let travel = 0;
        let worst = 0;
        let planted = 0;
        for (const [motion, speed, seconds] of [
          // Long enough for the Cat to sit, so it also starts from sitting.
          ["idle", 0, 1.5],
          ["walk", 36, 1.5],
          ["run", 200, 1],
          ["walk", 36, 0.5],
          ["idle", 0, 1],
        ] as const) {
          for (let t = 0; t < seconds; t += 1 / 60) {
            travel += direction * (speed / 60);
            const rig = animator.step(
              input(motion, speed, { travel, facesRight: direction > 0 }),
              1 / 60,
            );
            rig.feet.forEach((foot, index) => {
              if (!foot.planted) {
                anchors.delete(index);
                return;
              }
              planted += 1;
              // Where the foot sits on the desktop; left-facing art is mirrored.
              const world = travel + direction * foot.x;
              const anchor = anchors.get(index) ?? world;
              anchors.set(index, anchor);
              worst = Math.max(worst, Math.abs(world - anchor));
            });
          }
        }
        expect(planted, species).toBeGreaterThan(60);
        expect(worst, species).toBeLessThan(0.01);
      }
    }
  });

  it("anticipates a start, overshoots a stop and eases between states", () => {
    const animator = new CompanionAnimator("fox", "clay");
    run(animator, input("idle", 0), 1);
    let crouch = 0;
    let previous = 0;
    let largestJump = 0;
    run(animator, input("walk", 40), 0.4, (rig) => {
      crouch = Math.max(crouch, rig.squash);
      largestJump = Math.max(largestJump, rig.moveWeight - previous);
      previous = rig.moveWeight;
    });
    expect(crouch).toBeGreaterThan(0.04);
    expect(largestJump).toBeLessThan(0.25);
    let leanBack = 0;
    const rested = run(animator, input("idle", 0), 1.5, (rig) => {
      leanBack = Math.min(leanBack, rig.lean);
    });
    expect(leanBack).toBeLessThan(-0.02);
    expect(Math.abs(rested.squash)).toBeLessThan(0.02);
    expect(rested.moveWeight).toBeLessThan(0.01);
  });

  it("sits the Cat down when it rests and stands it up to walk", () => {
    const animator = new CompanionAnimator("cat", "anime");
    expect(run(animator, input("idle", 0), 2.5).sit).toBeGreaterThan(0.95);
    expect(run(animator, input("walk", 40), 0.5).sit).toBeLessThan(0.05);
  });

  it("turns around through three-quarter and front poses", () => {
    const animator = new CompanionAnimator("bunny", "anime");
    run(animator, input("walk", 40), 0.2);
    const yaws: number[] = [];
    run(animator, input("walk", 40, { facesRight: false }), 0.5, (rig) => {
      const yaw = turnYaw(rig.facing, "anime");
      if (yaws.at(-1) !== yaw) {
        yaws.push(yaw);
      }
    });
    expect(yaws).toEqual([Math.PI / 4, Math.PI / 2, Math.PI / 4, 0]);
  });

  it("keeps every character full width all the way through a turn", () => {
    for (const species of RIG_SPECIES) {
      for (const artStyle of ART_STYLES) {
        const animator = new CompanionAnimator(species, artStyle);
        const rig = run(animator, input("walk", 40), 0.5);
        for (const facing of [1, 0.7, 0.45, 0.2, 0, -0.2, -0.45, -0.7, -1]) {
          const { ops } = paintCompanion({
            species,
            artStyle,
            rig: { ...rig, facing },
            flat: true,
          });
          const xs = ops.flatMap((op) =>
            [...op.path.matchAll(/(-?\d+(?:\.\d+)?) -?\d/g)].map((match) =>
              Number(match[1]),
            ),
          );
          // A 3D head-on view is naturally narrower than the drawn turn poses.
          // Without its data the 3D model paints as the Realistic cat.
          expect(
            Math.max(...xs) - Math.min(...xs),
            `${species} ${artStyle} facing ${facing}`,
          ).toBeGreaterThan(artStyle === "photo" || artStyle === "model" ? 7 : 12);
        }
      }
    }
  });

  it("keeps every species, state and turn pose inside the view box", () => {
    const outside = new Set<string>();
    for (const species of RIG_SPECIES) {
      for (const artStyle of ART_STYLES) {
        const animator = new CompanionAnimator(species, artStyle);
        let frame = 0;
        for (const [motion, speed, seconds] of [
          ["idle", 0, 6],
          ["walk", 60, 2],
          ["run", 250, 2],
          ["idle", 0, 1],
        ] as const) {
          run(animator, input(motion, speed), seconds, (rig) => {
            frame += 1;
            const poses =
              frame % 4 === 0 ? scenes(species, rig) : [buildScene(species, rig)];
            for (const part of poses.flatMap((scene) => scene.parts)) {
              if (part.kind === "eye") continue;
              for (const point of part.points) {
                const { x, y } =
                  artStyle === "watercolor" ? jellyWarp(point, rig) : point;
                // The painter scales by 0.92 about (15, 26).
                const px = 15 + (x - 15) * 0.92;
                const py = 26 + (y - 26) * 0.92;
                if (!(px >= -0.3 && px <= 30.3 && py >= -0.3 && py <= 28.3)) {
                  outside.add(`${species} ${artStyle} ${motion} ${px.toFixed(0)},${py.toFixed(0)}`);
                }
              }
            }
          });
        }
      }
    }
    expect([...outside]).toEqual([]);
  });

  it("keeps faces clear of the 한/A label in every state", () => {
    const covered = new Set<string>();
    for (const species of RIG_SPECIES) {
      const animator = new CompanionAnimator(species, "anime");
      for (const [motion, speed] of [
        ["idle", 0],
        ["walk", 40],
        ["run", 250],
      ] as const) {
        run(animator, input(motion, speed), 3, (rig) => {
          for (const scene of scenes(species, rig)) {
            for (const part of scene.parts) {
              if (
                part.kind === "eye" &&
                Math.abs(part.x - scene.label.x) < 2.8 &&
                Math.abs(part.y - scene.label.y) < 2.8
              ) {
                covered.add(`${species} ${motion}`);
              }
            }
          }
        });
      }
    }
    expect([...covered]).toEqual([]);
  });

  it("offers the classic art to the Cat only", () => {
    expect(rigArtStyle("cat", "classic")).toBeNull();
    expect(rigArtStyle("cat", "clay")).toBe("clay");
    expect(rigArtStyle("fox", "classic")).toBe("anime");
    expect(rigArtStyle("copilot", "scifi")).toBeNull();
  });

  it("measures ground speed from window movement and lets it decay", () => {
    const samples = [0, 16, 32, 48, 64].map((at) => ({
      at,
      x: at * 0.12,
      y: 0,
    }));
    expect(groundSpeed(samples, 70)).toBeCloseTo(120, 5);
    expect(groundSpeed(samples, 600)).toBeLessThan(15);
    expect(groundSpeed([], 0)).toBe(0);
  });

  it("quakes watercolor like jelly while the paws stay planted", () => {
    const animator = new CompanionAnimator("cat", "watercolor");
    const rig = run(animator, input("walk", 40), 0.5);
    const paw = { x: 12, y: GROUND_Y };
    const ear = { x: 22, y: 6 };
    expect(jellyWarp(paw, rig)).toEqual(paw);
    expect(jellyWarp(ear, rig)).not.toEqual(
      jellyWarp(ear, { ...rig, timeSec: rig.timeSec + 0.2 }),
    );
    // Reduce motion draws a still pose, which the jelly leaves alone.
    expect(jellyWarp(ear, stillRig("cat", "idle", 0))).toEqual(ear);
  });

  it("carries oil brush strokes with a moving form instead of re-rolling them", () => {
    const rig = stillRig("cat", "idle", 0);
    const paint = (dx: number): DrawOp[] => {
      const ops: DrawOp[] = [];
      const points = [[8, 16], [16, 12], [22, 18], [15, 23]].map(([x, y]) => ({
        x: x! + dx,
        y: y!,
      }));
      OIL_PAINTER.parts({
        ops,
        palette: SPECIES_PALETTES.cat,
        rig,
        scene: {
          ...buildScene("cat", rig),
          parts: [{ kind: "solid", role: "main", form: "blob", points }],
        },
        screen: { x: (v) => v, y: (v) => v, point: (p) => p, direction: 1 },
        flat: false,
        bold: 1,
      });
      return ops;
    };
    const [still, moved] = [paint(0), paint(3)];
    expect(still.length).toBeGreaterThan(10);
    expect(moved.map((op) => [op.kind, op.color])).toEqual(
      still.map((op) => [op.kind, op.color]),
    );
    const startX = (op: DrawOp) => Number(op.path.split(" ")[1]);
    for (const [i, op] of moved.entries()) {
      expect(startX(op) - startX(still[i]!)).toBeCloseTo(3, 1);
    }
  });

  it("keeps the realistic Cat's paws on the rig's feet, facing either way", () => {
    const animator = new CompanionAnimator("cat", "photo");
    const rig = run(animator, input("walk", 40), 0.5);
    for (const facing of [1, -1]) {
      const paws = (shift: number): number[] =>
        buildPhoto(
          "cat",
          { ...rig, facing, feet: rig.feet.map((foot) => ({ ...foot, x: foot.x + shift })) },
          null,
        )
          .prims.filter((p) => p.slot === SLOT.pale && p.a[1] > 23)
          .map((p) => projectPhoto(p.a, photoYaw(facing))[0]);
      const [still, moved] = [paws(0), paws(1)];
      expect(still).toHaveLength(4);
      for (const [i, x] of moved.entries()) {
        expect(x - still[i]!).toBeCloseTo(facing, 5);
      }
    }
  });

  it("keeps every realistic animal in the window, facing the viewer", () => {
    const outside = new Set<string>();
    const away = new Set<string>();
    for (const species of RIG_SPECIES) {
      const animator = new CompanionAnimator(species, "photo");
      for (const [motion, speed, seconds, startled] of [
        ["idle", 0, 3, false],
        ["walk", 60, 1, false],
        ["run", 250, 1, false],
        ["idle", 0, 1, true],
      ] as const) {
        let frame = 0;
        run(animator, input(motion, speed, { startled }), seconds, (rig) => {
          frame += 1;
          if (frame % 6 !== 0) return;
          for (const facing of [1, 0, -1]) {
            const scene = buildPhoto(species, { ...rig, facing }, null);
            expect(scene.prims.length, species).toBeLessThanOrEqual(MAX_PRIMS);
            const yaw = photoYaw(facing);
            // Screen space, as the painter scales by 0.92 about (15, 26).
            const screen = (p: Vec3): [number, number, number] => {
              const [x, y, z] = projectPhoto(p, yaw);
              return [15 + (x - 15) * 0.92, 26 + (y - 26) * 0.92, z];
            };
            // Robots and jellyfish have no face to turn.
            if (species !== "robot" && species !== "jellyfish") {
              const { origin, forward } = scene.head;
              const nose: Vec3 = [
                origin[0] + forward[0],
                origin[1] + forward[1],
                origin[2] + forward[2],
              ];
              if (screen(nose)[2] - screen(origin)[2] <= 0) away.add(`${species} ${facing}`);
            }
            for (const prim of scene.prims) {
              const ends =
                prim.shape === SHAPE.box
                  ? [[prim.a, Math.max(prim.b[0], prim.b[1])] as const]
                  : prim.shape === SHAPE.dome
                    ? [[prim.a, prim.ra] as const]
                    : ([[prim.a, prim.ra], [prim.b, prim.rb]] as const);
              for (const [end, r] of ends) {
                const [x, y] = screen(end);
                const reach = r * 0.92 - 0.3;
                if (x - reach < 0 || x + reach > 30 || y - reach < 0 || y + reach > 28) {
                  outside.add(`${species} ${motion} ${facing} ${x.toFixed(0)},${y.toFixed(0)} r${r}`);
                }
              }
            }
          }
        });
      }
    }
    expect([...away]).toEqual([]);
    expect([...outside].slice(0, 20)).toEqual([]);
  });

  it("draws the realistic style as the anime rig when WebGL2 is unavailable", () => {
    vi.stubGlobal("Path2D", class {});
    const calls: string[] = [];
    const context = new Proxy<Record<string | symbol, unknown>>(
      {},
      {
        get: (target, key) =>
          key in target ? target[key] : () => calls.push(String(key)),
        set: (target, key, value) => {
          target[key] = value;
          return true;
        },
      },
    );
    const fakeCanvas = (): HTMLCanvasElement =>
      ({
        width: 0,
        height: 0,
        getContext: (kind: string) => (kind === "2d" ? context : null),
        addEventListener: () => {},
        ownerDocument: { createElement: fakeCanvas },
      }) as unknown as HTMLCanvasElement;
    const stage = new CompanionStage(fakeCanvas());
    stage.update(
      {
        species: "fox",
        artStyle: "photo",
        motion: "idle",
        facesRight: true,
        x: 0,
        y: 0,
        width: 66,
        height: 62,
        coat: null,
        startled: false,
        reducedMotion: false,
        glyphs: [],
      },
      0,
    );
    stage.tick(0);
    expect(calls).not.toContain("drawImage");
    // The drawn fox has far more shapes than the shadow left under a raster.
    expect(calls.filter((name) => name === "fill").length).toBeGreaterThan(20);
    vi.unstubAllGlobals();
  });

  it("tips the body, label included, about its middle and leaves the ground level", () => {
    vi.stubGlobal("Path2D", class {});
    type Matrix = [number, number, number, number, number, number];
    const times = (m: Matrix, [a, b, c, d, e, f]: Matrix): Matrix => [
      m[0] * a + m[2] * b,
      m[1] * a + m[3] * b,
      m[0] * c + m[2] * d,
      m[1] * c + m[3] * d,
      m[0] * e + m[2] * f + m[4],
      m[1] * e + m[3] * f + m[5],
    ];
    let matrix: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    // The transform in force for each shape and letter drawn.
    const drawn: { kind: string; angle: number }[] = [];
    const record = (kind: string) => () => drawn.push({ kind, angle: Math.atan2(matrix[1], matrix[0]) });
    const context = {
      save: () => stack.push(matrix),
      restore: () => (matrix = stack.pop()!),
      translate: (x: number, y: number) => (matrix = times(matrix, [1, 0, 0, 1, x, y])),
      scale: (x: number, y: number) => (matrix = times(matrix, [x, 0, 0, y, 0, 0])),
      transform: (...m: Matrix) => (matrix = times(matrix, m)),
      setTransform: () => (matrix = [1, 0, 0, 1, 0, 0]),
      clearRect: () => {},
      clip: () => {},
      fill: record("fill"),
      stroke: record("stroke"),
      fillText: record("label"),
      strokeText: record("label"),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
      addEventListener: () => {},
      ownerDocument: {},
    } as unknown as HTMLCanvasElement;
    const stage = new CompanionStage(canvas);
    stage.update(
      {
        species: "fox",
        artStyle: "anime",
        motion: "walk",
        facesRight: true,
        x: 0,
        y: 0,
        width: 132,
        height: 124,
        coat: null,
        startled: false,
        reducedMotion: false,
        pitch: 0.4,
        glyphs: [{ text: "한", opacity: 1 }],
      },
      0,
    );
    stage.tick(0);
    const ground = paintCompanion({ species: "fox", artStyle: "anime", rig: stage.pose }).backdrop!;
    expect(ground).toBeGreaterThan(0);
    expect(drawn.slice(0, ground).map((d) => d.angle)).toEqual(Array(ground).fill(0));
    // Facing right, nose up turns counter-clockwise; everything else with it.
    for (const { angle } of drawn.slice(ground)) expect(angle).toBeCloseTo(-0.4, 6);
    expect(drawn.some((d) => d.kind === "label")).toBe(true);
    vi.unstubAllGlobals();
  });

  it("draws different shapes, not recolours", () => {
    // The 3D model draws its own mesh; its flat stand-in is the Realistic cat.
    const styles = ART_STYLES.filter((artStyle) => artStyle !== "model");
    for (const species of RIG_SPECIES) {
      const animator = new CompanionAnimator(species, "anime");
      const rig = run(animator, input("walk", 40), 0.5);
      const outlines = styles.map((artStyle) =>
        paintCompanion({ species, artStyle, rig, flat: true })
          .ops.map((op) => op.path)
          .join("|"),
      );
      expect(new Set(outlines).size, species).toBe(styles.length);
      for (const outline of outlines) {
        expect(outline, species).not.toMatch(/NaN|Infinity|e-/);
      }
    }
  });
});
