# Followmeow Deskflow Pursuit and Glyph Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Followmeow's spring/arc motion and HTML label timer with exact Deskflow v2.0.32 pursuit, facing, and clipped SVG glyph behavior, then release and install v0.4.3.

**Architecture:** A pure `pursuit.ts` owns bounded position, velocity, heading, motion, and stopped time. `FacingController` owns the 280 ms mirror transition, the main controller owns sample-to-8 ms integration, and the renderer owns no timers: it receives validated frame state and updates clipped SVG text/path attributes only.

**Tech Stack:** Electron 37, TypeScript, Vitest, jsdom, inline SVG/HTML/CSS, esbuild, Electron Builder, GitHub Actions.

---

## File map

### Exact movement model

- Create: `src/domain/pursuit.ts`
- Create: `src/domain/facing.ts`
- Modify: `src/main/follow-controller.ts`
- Modify: `src/domain/types.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/domain/motion.ts` until obsolete, then delete
- Test: `tests/domain/pursuit.test.ts`
- Test: `tests/domain/facing.test.ts`
- Test: `tests/main/follow-controller.test.ts`

`pursuit.ts` owns only the Deskflow bounded position step. `facing.ts` owns the
dead-zone and 280 ms mirror transition. `FollowController` owns target sampling,
8 ms substeps, lean state, and strict frame emission.

### Clipped SVG glyph

- Modify: `src/domain/cat-render.ts`
- Modify: `src/renderer/view-model.ts`
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.ts`
- Modify: `src/renderer/index.css`
- Delete: `src/renderer/glyph-transition.ts`
- Test: `tests/renderer/view-model.test.ts`
- Test: `tests/runtime/bootstrap.test.ts`
- Delete: `tests/renderer/glyph-transition.test.ts`

The view model exposes current/previous glyph, opacity, exact font preference,
upright target rect, and near/bridge clip path. The renderer writes only stable
SVG attributes and never owns a timer.

### Scale and gap

- Modify: `src/domain/types.ts`
- Modify: `src/domain/settings.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/domain/geometry.ts`
- Modify: `src/main/tray.ts`
- Modify: `src/settings/index.html`
- Modify: `src/settings/index.ts`
- Test: `tests/domain/settings.test.ts`
- Test: `tests/domain/geometry.test.ts`
- Test: `tests/main/tray.test.ts`
- Test: `tests/settings/window.test.ts`

### Release

- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `README.md`
- Modify: `docs/RELEASE_NOTES.md`
- Test: `tests/baseline.test.ts`

---

### Task 1: Port Deskflow pursuit as a pure function

**Files:**
- Create: `src/domain/pursuit.ts`
- Test: `tests/domain/pursuit.test.ts`

- [ ] **Step 1: Write the failing exact-speed tests**

Create `tests/domain/pursuit.test.ts` with the desired API:

```ts
const origin = initialPursuitState({ x: 0, y: 0 });

const walk = advancePursuit(origin, {
  target: { x: 20, y: 0 },
  targetSpeed: 0,
  elapsedMs: 8,
  initialize: false,
  reducedMotion: false,
  speedMultiplier: 1,
});

expect(walk?.distanceMoved).toBeCloseTo(0.96, 9);
expect(walk?.state.motionState).toBe("walk");
```

Also assert:

```ts
for (const [multiplier, walkDistance, runDistance] of [
  [0.5, 0.48, 2.88],
  [1, 0.96, 5.76],
  [2, 1.92, 11.52],
] as const) {
  expect(
    advancePursuit(origin, {
      target: { x: 20, y: 0 },
      targetSpeed: 0,
      elapsedMs: 8,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: multiplier,
    })?.distanceMoved,
  ).toBeCloseTo(walkDistance, 9);
  expect(
    advancePursuit(origin, {
      target: { x: 100, y: 0 },
      targetSpeed: 0,
      elapsedMs: 8,
      initialize: false,
      reducedMotion: false,
      speedMultiplier: multiplier,
    })?.distanceMoved,
  ).toBeCloseTo(runDistance, 9);
}
```

Add boundary tests for target 47/48, target speed 259.999/260, prior Run at
distance 13/12, reached distance 0.25, 179/1 ms Idle settle, invalid input, and
initial/Reduced Motion exact target.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/pursuit.test.ts
```

Expected: FAIL because `src/domain/pursuit.ts` does not exist.

- [ ] **Step 3: Implement the exact pure Deskflow step**

Create:

```ts
export type PursuitState = Readonly<{
  position: Point;
  velocity: Point;
  headingRadians: number;
  stoppedMs: number;
  motionState: "idle" | "walk" | "run";
  initialized: boolean;
}>;

export type PursuitStep = Readonly<{
  state: PursuitState;
  movement: Point;
  distanceMoved: number;
  speed: number;
  reached: boolean;
}>;
```

Constants:

```ts
const WALK_SPEED = 120;
const RUN_SPEED = 720;
const RUN_TARGET_SPEED = 260;
const RUN_DISTANCE = 48;
const RUN_HYSTERESIS = 12;
const REACHED_DISTANCE = 0.25;
const FRAME_CAP_MS = 8;
const HEADING_RATE = 10;
const SETTLE_MS = 180;
```

Port normalized angle, finite target/state checks, direct initialize/reduced
behavior, exact line interpolation, speed gate, hysteresis, 8 ms cap, velocity,
heading turn, and 180 ms stopped transition. Return `null` for invalid state.

- [ ] **Step 4: Verify GREEN**

```bash
npm test -- --run tests/domain/pursuit.test.ts
npm run check
```

Expected: exact numeric tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/domain/pursuit.ts tests/domain/pursuit.test.ts
git commit -m "feat: port Deskflow Cat pursuit"
```

### Task 2: Port exact facing and bounded lean

**Files:**
- Create: `src/domain/facing.ts`
- Test: `tests/domain/facing.test.ts`

- [ ] **Step 1: Write failing Deskflow facing tests**

```ts
const state = initialFacingState(true);
const atStart = advanceFacing(state, false, 0, false);
expect(atStart.frame).toEqual({
  facesRight: true,
  turning: true,
  horizontalScale: 1,
  progress: 0,
});
const at140 = advanceFacing(atStart.state, false, 140, false);
expect(at140.frame.facesRight).toBe(false);
expect(at140.frame.horizontalScale).toBeCloseTo(0.8, 12);
const at280 = advanceFacing(at140.state, false, 280, false);
expect(at280.frame).toMatchObject({
  facesRight: false,
  turning: false,
  horizontalScale: 1,
  progress: 1,
});
```

Assert motionX `-0.25`, `0`, `0.25` retains old facing; `±0.250001` changes.
Assert Reduced Motion immediately completes.

Write lean tests:

```ts
advanceCatLean(
  0,
  { x: 0, y: 0 },
  { x: 20, y: -20 },
  8,
  true,
  false,
  true,
).toBeCloseTo(Math.PI / 2?...)
```

Use the exact requested-heading helper with AppKit Y-up caller input and assert
the 8 ms turn increment is at most 0.08 rad, neutral state is 0/pi by facing,
and the visual relative heading remains within ±20°.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/facing.test.ts
```

- [ ] **Step 3: Implement `FacingState/Frame` and `advanceCatLean`**

Port the 280 ms formula and 0.25 dead zone exactly. Store source/target facing
and start time. `advanceCatLean` uses cursor-to-companion delta, maximum 8 ms,
10 rad/s normalized angle, and returns neutral heading when not moving or
Reduced Motion.

- [ ] **Step 4: Verify GREEN**

```bash
npm test -- --run tests/domain/facing.test.ts
npm run check
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/facing.ts tests/domain/facing.test.ts
git commit -m "feat: port Deskflow Cat facing state"
```

### Task 3: Replace FollowController spring state with exact 8 ms pursuit

**Files:**
- Modify: `src/main/follow-controller.ts`
- Modify: `src/domain/types.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `tests/main/follow-controller.test.ts`
- Modify: `tests/domain/contracts.test.ts`
- Modify: `tests/performance/idle-pipeline.test.ts`

- [ ] **Step 1: Write failing controller integration tests**

Require:

- 16 ms sample emits after two exact 8 ms pursuit steps;
- 1000-point target cannot move more than 11.52 DIP in the two-sample interval
  at speed multiplier 1.0 Run (5.76 x 2);
- target speed is computed from clamped target origin deltas;
- motion state comes directly from pursuit (`walk`, `run`, `idle`);
- no `SpringFollower`, `TurnTracker`, `TurnArc`, or `TiltSpring` dependency is
  exposed by the controller;
- `facingScaleX` and current facing transition fields pass strict IPC;
- static 36,000 samples still emit one frame.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/main/follow-controller.test.ts tests/domain/contracts.test.ts tests/performance/idle-pipeline.test.ts
```

Expected: FAIL on missing pursuit frame fields and current spring/arc behavior.

- [ ] **Step 3: Integrate pure pursuit, facing, and lean**

Refactor `tick`:

1. validate sample/display;
2. compute one clamped target origin;
3. compute target speed:

```ts
const elapsedTargetMs = current.observedAtMs - previousTargetAtMs;
const targetSpeed =
  elapsedTargetMs > 0
    ? (Math.hypot(target.x - previousTarget.x, target.y - previousTarget.y) * 1000) /
      elapsedTargetMs
    : 0;
```

4. choose substep count:

```ts
const stepCount = Math.max(
  1,
  Math.min(MAX_FRAME_STEPS, Math.round(elapsedMs / 8)),
);
const stepMs = Math.min(8, elapsedMs / stepCount);
```

5. call `advancePursuit` for each step with the same target and target speed;
6. for each step update `advanceCatLean` using the current visible center;
7. aggregate movement X for `advanceFacing`;
8. update Cat pose transition from the final pursuit motion state;
9. emit one strict frame containing `facingScaleX` and lean heading.

Initial state uses `initialize: true`, placing the Cat at target. Reduced Motion
directly targets. Invalid pursuit result hides as `screen-unknown`.

- [ ] **Step 4: Remove obsolete motion state only after focused GREEN**

After the new controller tests pass, delete imports/usages of:

- `SpringFollower`;
- `TurnTracker`;
- `TurnArc`;
- `TiltSpring`;
- `chooseMotionState`;
- `TURN_DISPLACEMENT_DIP`;
- `MAX_FRAME_STEPS` if replaced by a dedicated 8 ms constant.

Do not remove `src/domain/motion.ts` until `rg` proves no source or test imports
remain.

- [ ] **Step 5: Verify focused and performance tests**

```bash
npm test -- --run tests/domain/pursuit.test.ts tests/domain/facing.test.ts tests/main/follow-controller.test.ts tests/domain/contracts.test.ts tests/performance/idle-pipeline.test.ts
npm run check
```

- [ ] **Step 6: Commit**

```bash
git add src/domain src/main/follow-controller.ts tests/domain tests/main/follow-controller.test.ts tests/performance
git commit -m "feat: use Deskflow Cat pursuit"
```

### Task 4: Add exact SVG glyph view-model state

**Files:**
- Modify: `src/domain/cat-render.ts`
- Modify: `src/renderer/view-model.ts`
- Test: `tests/domain/cat-render.test.ts`
- Test: `tests/renderer/view-model.test.ts`

- [ ] **Step 1: Write failing preference and geometry tests**

Add pure assertions:

```ts
expect(catLabelPreference("A", "idle")).toEqual({
  pointSize: 8,
  minimumPointSize: 7.2,
});
expect(catLabelPreference("한", "run")).toEqual({
  pointSize: 6.1,
  minimumPointSize: 5.8,
});
expect(catLabelPreferenceForTransition("한", frameAtWeight(0.5))).toEqual({
  pointSize: 6.6,
  minimumPointSize: 6.15,
});
```

For both glyphs, every motion, five sizes, two facings, 14 transition
samples, and startle extrema, require:

- inner rect is 8 x 7 logical before display scale;
- font size is between minimum and point preference;
- target center maps through the exact `28-y` final transform;
- clip path contains the current near/bridge endpoint;
- glyph geometry is axis-upright and has no facing/heading transform.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/cat-render.test.ts tests/renderer/view-model.test.ts
```

- [ ] **Step 3: Implement exact label preference and SVG glyph layout**

Add:

```ts
export function catLabelPreference(
  glyph: "A" | "한",
  motion: "idle" | "walk" | "run",
): CatLabelPreference;
```

Extend the view model with:

```ts
glyphs: Readonly<{
  previous: "" | "A" | "한";
  current: "" | "A" | "한";
  previousOpacity: number;
  currentOpacity: number;
  fontSize: number;
  minimumFontSize: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  clipPath: string;
  clipX: number;
  clipY: number;
}>;
```

The center comes from the exact transformed Cat endpoint. For transition
intermediate state, `clipPath` is `bridgePath`, not the concatenated visual
union. For a stable endpoint, clip path is the near path.

- [ ] **Step 4: Verify GREEN**

```bash
npm test -- --run tests/domain/cat-render.test.ts tests/renderer/view-model.test.ts
npm run check
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/cat-render.ts src/renderer/view-model.ts tests/domain/cat-render.test.ts tests/renderer/view-model.test.ts
git commit -m "feat: model clipped Deskflow glyph"
```

### Task 5: Replace HTML glyph timer with clipped SVG text

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.ts`
- Modify: `src/renderer/index.css`
- Delete: `src/renderer/glyph-transition.ts`
- Delete: `tests/renderer/glyph-transition.test.ts`
- Test: `tests/renderer/security.test.ts`
- Test: `tests/runtime/bootstrap.test.ts`

- [ ] **Step 1: Write failing DOM/runtime tests**

Require stable SVG:

```ts
expect(document.querySelector("#followmeow-glyph")).toBeNull();
expect(document.querySelector("#cat-glyph-previous")).toBeInstanceOf(SVGTextElement);
expect(document.querySelector("#cat-glyph-current")).toBeInstanceOf(SVGTextElement);
expect(document.querySelector("#cat-glyph-body-clip-path")).toBeInstanceOf(SVGPathElement);
expect(document.querySelector("#cat-glyph-box-clip-rect")).toBeInstanceOf(SVGRectElement);
```

Trigger a source transition with progress 0, 0.5, and 1. Assert exact opacity,
no timers/fade attributes, no blank state, text never updates with `innerHTML`,
and the reduced-motion frame is immediate.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/renderer/security.test.ts tests/runtime/bootstrap.test.ts
```

- [ ] **Step 3: Implement timer-free SVG label**

HTML:

```html
<defs>
  <clipPath id="cat-glyph-body-clip">
    <path id="cat-glyph-body-clip-path" />
  </clipPath>
  <clipPath id="cat-glyph-box-clip">
    <rect id="cat-glyph-box-clip-rect" />
  </clipPath>
</defs>
<g id="cat-label" clip-path="url(#cat-glyph-body-clip)">
  <g clip-path="url(#cat-glyph-box-clip)">
    <text id="cat-glyph-previous" text-anchor="middle" dominant-baseline="central" />
    <text id="cat-glyph-current" text-anchor="middle" dominant-baseline="central" />
  </g>
</g>
```

Renderer updates `d`, rect x/y/width/height, text x/y/font-size/fill/opacity, and
`textContent`. The label group is outside `#cat-body`, preserving upright text.
Remove all CSS glyph timer/facing-position rules and `GlyphTransition` import.

- [ ] **Step 4: Verify runtime CSP and contained labels**

```bash
npm test -- --run tests/renderer tests/runtime/bootstrap.test.ts
npm run build
npm run test:runtime:clean
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer tests/renderer tests/runtime
git commit -m "feat: render clipped Cat glyph in SVG"
```

### Task 6: Align 33 x 31 scale and migrate 4/7/10 gaps

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/settings.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/domain/geometry.ts`
- Modify: `src/main/tray.ts`
- Modify: `src/settings/index.ts`
- Modify: `src/settings/index.html`
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.css`
- Modify: `src/renderer/index.ts`
- Test: `tests/domain/settings.test.ts`
- Test: `tests/domain/geometry.test.ts`
- Test: `tests/main/tray.test.ts`
- Test: `tests/settings/window.test.ts`
- Test: `tests/runtime/bootstrap.test.ts`

- [ ] **Step 1: Write failing migration and scale tests**

Require:

```ts
expect(overlaySizeForPercent(50)).toEqual({ width: 33, height: 31 });
expect(OVERLAY_SIZE).toEqual({ width: 66, height: 62 });
expect(decodeSettings({ cursorGapDip: 24 }, "darwin").settings.cursorGapDip)
  .toBe(4);
expect(decodeSettings({ cursorGapDip: 34 }, "darwin").settings.cursorGapDip)
  .toBe(7);
expect(decodeSettings({ cursorGapDip: 48 }, "darwin").settings.cursorGapDip)
  .toBe(10);
```

Assert canonical values are only `4 | 7 | 10`, default7, tray/UI values are
4/7/10, malformed25 warns and defaults7, and explicit old valid75 Cat size
remains75.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/settings.test.ts tests/domain/geometry.test.ts tests/main/tray.test.ts tests/settings/window.test.ts tests/runtime/bootstrap.test.ts
```

- [ ] **Step 3: Implement scale and migration**

Set `OVERLAY_SIZE={width:66,height:62}`, `DISPLAY_MARGIN_DIP=7`,
`FOLLOWER_GAP_DIP=7`. Change app/tray/settings gap union and values. Decode old
24/34/48 into 4/7/10 before canonical validation.

Set SVG viewBox `0 0 30 28`; final Y conversion becomes `28-y`. Keep
`preserveAspectRatio=xMidYMid meet`. Renderer canvas uses 33 x 31 at 50, so one
logical point is 1.1 displayed pixels.

- [ ] **Step 4: Verify focused GREEN**

```bash
npm test -- --run tests/domain/settings.test.ts tests/domain/geometry.test.ts tests/main/tray.test.ts tests/settings/window.test.ts tests/runtime/bootstrap.test.ts
npm run check
```

- [ ] **Step 5: Commit**

```bash
git add src/domain src/main/tray.ts src/settings src/renderer tests/domain tests/main/tray.test.ts tests/settings tests/runtime
git commit -m "fix: align Cat scale and cursor gap to Deskflow"
```

### Task 7: Remove obsolete motion and document v0.4.3

**Files:**
- Delete: `src/domain/motion.ts`
- Delete: `tests/domain/motion.test.ts`
- Modify: `src/domain/types.ts`
- Modify: `README.md`
- Modify: `docs/RELEASE_NOTES.md`
- Modify: `package.json`
- Modify: `package-lock.json`
- Test: `tests/baseline.test.ts`

- [ ] **Step 1: Prove no obsolete motion imports remain**

```bash
rg -n 'SpringFollower|TurnTracker|TurnArc|TiltSpring|chooseMotionState|GlyphTransition|followmeow-glyph' src tests
```

Expected before deletion: only stale obsolete files/imports. Do not delete
until `Tasks 3 and 5` focused suites are green.

- [ ] **Step 2: Delete obsolete files and frame fields**

Remove `tiltDegrees`, `turn` motion, old 96/120/240 timer code, and any stale
renderer CSS. Ensure `MotionState` is only idle/walk/run and strict contract
exact keys match.

- [ ] **Step 3: Run the complete source gate**

```bash
npm run check
npm test
npm run build
npm run test:runtime:clean
npm audit --omit=dev
git diff --check
```

Expected: 235+ tests pass, runtime CSP passes, no audit finding.

- [ ] **Step 4: Update v0.4.3 metadata and docs**

```bash
npm version 0.4.3 --no-git-tag-version
```

Add Release Notes for bounded Deskflow pursuit, clipped SVG glyph, 33 x 31 at
50%, and 4/7/10 gap migration. Update README controls and default wording.

- [ ] **Step 5: Re-run all source gates**

```bash
npm test -- --run tests/baseline.test.ts
npm test
npm run check
npm run build
npm run test:runtime:clean
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: prepare Followmeow 0.4.3"
```

### Task 8: Package, review, publish, and install

**Files:**
- No source edit unless a gate exposes a blocker.

- [ ] **Step 1: Package and verify all four targets**

```bash
npm run package:mac:x64
npm run package:mac:arm64
npm run package:win:x64
npm run package:win:arm64
npm run verify:mac:x64
npm run verify:mac:arm64
npm run verify:win:x64
npm run verify:win:arm64
npm run verify:icons:mac
npm run verify:icons:win
node scripts/verify-deskflow-provenance.mjs mac x64
node scripts/verify-deskflow-provenance.mjs mac arm64
node scripts/verify-deskflow-provenance.mjs win x64
node scripts/verify-deskflow-provenance.mjs win arm64
```

- [ ] **Step 2: Run independent release review**

Review the complete v0.4.2..HEAD diff for pursuit parity, glyph containment,
strict IPC/CSP, dead state removal, scale/gap migration, performance, and release
blockers. Fix blockers with new RED tests and rerun all gates.

- [ ] **Step 3: Push with owner helper and run exact-head CI**

Use the process-only `COPILOT_GH_ACCOUNT_github_2E_com_subeom` credential helper
override. Verify the remote branch SHA equals HEAD. Wait for all four CI jobs
and ASAR provenance steps.

- [ ] **Step 4: Fast-forward main and publish v0.4.3**

Confirm origin/main is an ancestor. Push `HEAD:main`, create only new tag
`v0.4.3`, and wait for four package jobs plus publish. Do not move any existing
tag and do not open a PR.

- [ ] **Step 5: Install ARM64 and set local canonical values**

Terminate only the exact `/Applications/Followmeow.app` PID. Back up the 0.4.2
bundle to `/Applications/Followmeow-v0.4.2-backup.app` if absent. Download the
GitHub v0.4.3 arm64 zip and verify version, Mach-O, icon, and SHA-256. Install
the bundle, remove quarantine only from that bundle, then update
`$HOME/Library/Application Support/Followmeow/settings.json`:

```ts
settings.catSizePercent = 50;
settings.cursorGapDip = 7;
```

Write no other setting, preserve `enabled`, and parse the resulting file.
Launch and require the process to remain alive at least 30 seconds. Verify
installed v0.4.3, arm64, icon hash, ASAR provenance, and local size/gap values.

- [ ] **Step 6: Final handoff**

```bash
git status --short
git log -1 --format='%H %s'
```

Require a clean worktree. Report exact SHA/tag, test count, CI/Release URLs,
artifact sizes, arm64 archive hash, installed PID/lifetime, source provenance,
and the limitation that no physical pixel observation was available if that
remains true.
