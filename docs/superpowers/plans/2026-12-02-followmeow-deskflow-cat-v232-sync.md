# Followmeow Deskflow Cat v2.0.32 Synchronization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port Deskflow v2.0.32 Cat vector artwork and Cat-only state math into Followmeow v0.4.0, retain all v0.3 contracts, publish four Release assets, and install the verified macOS arm64 build.

**Architecture:** Immutable Deskflow-derived path data and pure timestamp-driven Cat state live in focused TypeScript modules. The main controller emits only strict validated Cat animation fields, and a CSP-safe inline SVG renderer applies bounded path/color/transform deltas while deduplicating static frames.

**Tech Stack:** Electron 37, TypeScript, Vitest, jsdom, inline SVG/HTML/CSS, esbuild, Electron Builder, GitHub Actions, `gh`.

---

## File map

### Source provenance

- Create: `artwork/source/deskflow-v2.0.32/NOTICE.md`
- Create: `artwork/source/deskflow-v2.0.32/source-manifest.json`

These files bind the copied vector/data behavior to Deskflow commit
`6755739860769c57861d2ac964dff03d340056d4` and preserve the GPL notice.

### Pure Cat data and state

- Create: `src/domain/cat-artwork.ts`
- Create: `src/domain/cat-idle.ts`
- Create: `src/domain/cat-transition.ts`
- Create: `src/domain/cat-startle.ts`
- Create: `src/domain/cat-render.ts`
- Test: `tests/domain/cat-artwork.test.ts`
- Test: `tests/domain/cat-idle.test.ts`
- Test: `tests/domain/cat-transition.test.ts`
- Test: `tests/domain/cat-startle.test.ts`
- Test: `tests/domain/cat-render.test.ts`

Each module owns one deterministic concern and has no Electron, DOM, wall-clock,
filesystem, or network dependency.

### Frame contract and controller

- Modify: `src/domain/types.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/main/follow-controller.ts`
- Test: `tests/domain/contracts.test.ts`
- Test: `tests/main/follow-controller.test.ts`
- Test: `tests/performance/idle-pipeline.test.ts`

The controller owns sequence, follower state, and Cat state. The validated frame
is the only main-to-renderer representation.

### Inline SVG renderer

- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.css`
- Modify: `src/renderer/index.ts`
- Modify: `src/renderer/view-model.ts`
- Test: `tests/renderer/view-model.test.ts`
- Test: `tests/renderer/security.test.ts`
- Test: `tests/runtime/bootstrap.test.ts`

The renderer creates no HTML from strings, loads no external SVG, and writes
only validated attributes to stable DOM nodes.

### Release metadata and attribution

- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `README.md`
- Modify: `NOTICE`
- Modify: `THIRD_PARTY_NOTICES.md`
- Modify: `docs/RELEASE_NOTES.md` (create if absent in a dedicated documentation
  task only)

---

### Task 1: Preserve exact Deskflow Cat v2.0.32 provenance

**Files:**
- Create: `artwork/source/deskflow-v2.0.32/NOTICE.md`
- Create: `artwork/source/deskflow-v2.0.32/source-manifest.json`
- Test: `tests/docs/license.test.ts`

- [ ] **Step 1: Add a failing provenance test**

Extend `tests/docs/license.test.ts`:

```ts
it("binds the Deskflow-derived Cat assets to v2.0.32", () => {
  const manifest = JSON.parse(
    readFileSync(
      "artwork/source/deskflow-v2.0.32/source-manifest.json",
      "utf8",
    ),
  );
  expect(manifest).toMatchObject({
    upstream: "deskflow",
    revision: "6755739860769c57861d2ac964dff03d340056d4",
    tag: "v2.0.32",
  });
  expect(manifest.paths).toEqual(
    expect.arrayContaining([
      "src/lib/gui/input/MacInputIndicatorCatArtwork.h",
      "src/lib/gui/input/InputIndicatorGeometry.cpp",
      "src/lib/gui/input/MacInputIndicatorPanel.mm",
    ]),
  );
});
```

- [ ] **Step 2: Run the focused test and verify RED**

```bash
npm test -- --run tests/docs/license.test.ts
```

Expected: `ENOENT` for the new manifest.

- [ ] **Step 3: Add immutable provenance records**

Create `NOTICE.md` with Deskflow copyright, GPL-2.0-only plus
LicenseRef-OpenSSL-Exception source license, exact ref, exact paths, and the
statement that only Cat vector data and pure math are independently reexpressed
in TypeScript. Create `source-manifest.json`:

```json
{
  "upstream": "deskflow",
  "revision": "6755739860769c57861d2ac964dff03d340056d4",
  "tag": "v2.0.32",
  "paths": [
    "src/lib/gui/input/MacInputIndicatorCatArtwork.h",
    "src/lib/gui/input/InputIndicatorGeometry.h",
    "src/lib/gui/input/InputIndicatorGeometry.cpp",
    "src/lib/gui/input/MacInputIndicatorPanel.h",
    "src/lib/gui/input/MacInputIndicatorPanel.mm",
    "src/unittests/gui/input/InputIndicatorGeometryTests.mm"
  ],
  "copiedRuntimeCode": false
}
```

- [ ] **Step 4: Re-run the focused test**

Expected: the provenance test passes and existing license checks remain green.

- [ ] **Step 5: Commit**

```bash
git add artwork/source/deskflow-v2.0.32 tests/docs/license.test.ts
git commit -m "docs: record Deskflow Cat v2.0.32 provenance"
```

### Task 2: Port exact Cat path data and source palette

**Files:**
- Create: `src/domain/cat-artwork.ts`
- Test: `tests/domain/cat-artwork.test.ts`

- [ ] **Step 1: Define and write failing artwork contract tests**

Require the exact TypeScript shape:

```ts
type CatPathCommand =
  | Readonly<{ type: "move"; x: number; y: number }>
  | Readonly<{ type: "line"; x: number; y: number }>
  | Readonly<{
      type: "cubic";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }>
  | Readonly<{ type: "close" }>;
```

Assert:

```ts
expect(CAT_ARTWORK.idleNeutral.near).toHaveLength(29);
expect(CAT_ARTWORK.idleNeutral.far).toHaveLength(8);
expect(CAT_ARTWORK.idleNeutral.silhouetteBounds).toEqual({
  x: 2.7,
  y: 3.8,
  width: 19.8,
  height: 17.4,
});
expect(CAT_ARTWORK.idleNeutral.languageBounds).toEqual({
  x: 10.5,
  y: 7,
  width: 9,
  height: 8,
});
expect(CAT_ARTWORK.walkReach.near).toHaveLength(48);
expect(CAT_ARTWORK.runCoil.near).toHaveLength(45);
expect(CAT_BODY_COLORS).toEqual({
  korean: "#F2F3F5",
  latin: "#A8BAC7",
});
```

Also lock the first/last command, silhouette bounds, language bounds, all
variant keys, finite command values, and command topology. Use source-derived
snapshots rather than approximate pixel geometry.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/cat-artwork.test.ts
```

Expected: module not found.

- [ ] **Step 3: Port the exact Cat command arrays**

Convert each upstream enum command to the TypeScript discriminated union.
Include the nine artwork variants: `idleRise`, `idleNeutral`, `idleFall`,
`walkReach`, `walkPass`, `walkPush`, `runCoil`, `runAir`, and `runLand`.
Preserve every numeric coordinate at its source precision. Freeze each artwork
object and export a path serializer:

```ts
export function catPathData(
  commands: readonly CatPathCommand[],
): string {
  return commands.map((command) => {
    switch (command.type) {
      case "move":
        return `M ${command.x} ${command.y}`;
      case "line":
        return `L ${command.x} ${command.y}`;
      case "cubic":
        return `C ${command.x1} ${command.y1} ${command.x2} ${command.y2} ${command.x} ${command.y}`;
      case "close":
        return "Z";
    }
  }).join(" ");
}
```

Never generate command data from the legacy SVG. Preserve source SPDX comments
and notice attribution in the new file.

- [ ] **Step 4: Verify artwork tests and typecheck**

```bash
npm test -- --run tests/domain/cat-artwork.test.ts
npm run check
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/cat-artwork.ts tests/domain/cat-artwork.test.ts
git commit -m "feat: port Deskflow Cat v2.0.32 artwork"
```

### Task 3: Port idle lookback and five tail motions

**Files:**
- Create: `src/domain/cat-idle.ts`
- Test: `tests/domain/cat-idle.test.ts`

- [ ] **Step 1: Write exact timeline tests**

Create tests for:

```ts
expect(IDLE_LOOKBACK_CYCLE_MS).toBe(6200);
expect(step.frame.phase).toBe("headTiltLeft") at 4000 ms;
expect(step.frame.phase).toBe("headTiltRight") at 4350 ms;
expect(step.frame.phase).toBe("turning") at 4750 ms;
expect(step.frame.phase).toBe("glanceHold") at 5200 ms;
expect(step.frame.phase).toBe("returning") at 6200 - 1;
expect(step.frame).toMatchObject({ phase: "rearHold" }) at 6200;
```

Add deterministic scheduler tests for all five tail motion IDs in a bag,
no immediate repeat, exact rest at progress zero/one, walking/running rest,
reduced-motion state preservation, and finite bounded deformations. Exercise
head-only lookback deformation and tail-only sway deformation.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/cat-idle.test.ts
```

- [ ] **Step 3: Implement pure lookback/tail state**

Define:

```ts
export type CatIdleState = Readonly<{
  startedAtMs: number;
  tailStartedAtMs: number;
  directionRight: boolean;
  tail: CatIdleTailState;
  running: boolean;
}>;
```

Implement `advanceCatIdle(state, motion, nowMs, reducedMotion, seed)` from
explicit timestamps. Use the upstream 4000/200/150/200/450/500/500 ms
intervals, 7200 ms tail sway baseline, and the five exact finite envelopes.
Return a completed immutable `CatIdleFrame` with `amount`, `headTilt`,
`tailSway`, `tailMotion`, and `tailProgress`. Keep all invalid timestamps and
progress finite and clamped.

- [ ] **Step 4: Verify focused tests**

```bash
npm test -- --run tests/domain/cat-idle.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/cat-idle.ts tests/domain/cat-idle.test.ts
git commit -m "feat: add Deskflow Cat idle motion state"
```

### Task 4: Port 320 ms transition and nine micro motions

**Files:**
- Create: `src/domain/cat-transition.ts`
- Test: `tests/domain/cat-transition.test.ts`

- [ ] **Step 1: Write exact transition contract tests**

Lock the samples:

```ts
const REVIEW_PROGRESS = [
  0, 6.25, 12.5, 18.75, 25,
  31.25, 37.5, 43.75, 50,
  56.25, 62.5, 68.75, 75, 100,
] as const;
```

At 0, 25, 50, 75, and 100%, assert all micro channels exactly zero. Assert
nine distinct nonzero frames before 75%, finite bounded channels, exact 320 ms
duration, exact endpoint path-point equality, reversal from the exact outgoing
micro frame, and inactive micro channels for 75-100%.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/cat-transition.test.ts
```

- [ ] **Step 3: Implement transition state and micro deformation**

Define canonical fields:

```ts
export type CatTransitionFrame = Readonly<{
  active: boolean;
  progress: number;
  idleWeight: number;
  movingState: "walk" | "run";
  movingPhase: number;
  targetIdle: boolean;
  micro: CatTransitionMicroFrame;
}>;
```

Implement:

- `initialCatTransitionState()`;
- `advanceCatTransition(state, targetMotion, movingPhaseMs, nowMs, reduced)`;
- `catTransitionMicroFrame(progress, startedMicro, active)`;
- `applyCatTransitionPoint(sourcePoint, frame, pose, idleEndpoint)`.

Use smoothstep for `idleWeight`, four slices per quarter, the source region
weights for front paw, rear paw, torso, and head, and exact-zero boundaries.
On reversal preserve `startedMicro` and carry it over the first 6.25%.

- [ ] **Step 4: Verify exact sample and reduced-motion tests**

```bash
npm test -- --run tests/domain/cat-transition.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/cat-transition.ts tests/domain/cat-transition.test.ts
git commit -m "feat: port Cat pose micro transitions"
```

### Task 5: Port source startle, tint, and geometry containment

**Files:**
- Create: `src/domain/cat-startle.ts`
- Create: `src/domain/cat-render.ts`
- Test: `tests/domain/cat-startle.test.ts`
- Test: `tests/domain/cat-render.test.ts`

- [ ] **Step 1: Add failing startle, color, and containment tests**

At 0/70/160/300 ms, assert recoil, horizontal scale, dorsal lift, halo scale,
and halo alpha exactly. Cover valid Latin/Korean flips, duplicate/hidden input,
50 ms coalescing, one pending event, reduced-motion reset, exact baseline at
300 ms, and finite invalid timestamps.

For glyph containment build a source-independent glyph rectangle and assert it
stays inside the source silhouette bounds for:

- `A` and `한`;
- 50/75/100/125/150%;
- left/right facing;
- all four idle head-lookback endpoints;
- all 14 transition samples;
- startle 0/70/160/300 ms;
- tilt -10/0/10 degrees.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/cat-startle.test.ts tests/domain/cat-render.test.ts
```

- [ ] **Step 3: Implement Cat startle and point pipeline**

In `cat-startle.ts`, use:

```ts
recoilOffsetX: -0.45
horizontalScale: 0.92
dorsalLift: 2.4
haloScale: 1.12
haloAlpha: 0.16
```

Implement trigger/advance with at most one pending state and exact 300 ms
settlement.

In `cat-render.ts`, compose:

```text
source point
  -> rounded face / torso / tail / dorsal deformation
  -> startle
  -> mirror/facing lean
  -> transition endpoint
  -> transition micro offset
```

Export `catSourceColors(glyph, progress, previousGlyph)` and an
`insideCatLanguageRegion` guard. The glyph itself receives no rotation or
mirror.

- [ ] **Step 4: Verify source behavior and containment**

```bash
npm test -- --run tests/domain/cat-startle.test.ts tests/domain/cat-render.test.ts
npm run check
```

- [ ] **Step 5: Commit**

```bash
git add src/domain/cat-startle.ts src/domain/cat-render.ts tests/domain/cat-startle.test.ts tests/domain/cat-render.test.ts
git commit -m "feat: add Cat source startle and render math"
```

### Task 6: Extend strict frames and controller ownership

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/main/follow-controller.ts`
- Test: `tests/domain/contracts.test.ts`
- Test: `tests/main/follow-controller.test.ts`
- Test: `tests/performance/idle-pipeline.test.ts`

- [ ] **Step 1: Write failing frame/controller tests**

Add exact bounded fields:

```ts
type CatRenderFrame = Readonly<{
  idle: CatIdleFrame | null;
  transition: CatTransitionFrame | null;
  startle: CatStartleFrame | null;
  bodyColor: string;
  previousGlyph: LanguageGlyph;
}>;
```

Reject extra/missing Cat keys, NaN, Infinity, out-of-range timestamps,
weights/scales, invalid color strings, invalid micro quarter/subphase, and
invalid source glyph. Controller tests trigger every state from deterministic
cursor/language input and assert the frame sequence stays monotonic.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/domain/contracts.test.ts tests/main/follow-controller.test.ts tests/performance/idle-pipeline.test.ts
```

- [ ] **Step 3: Implement controller state ownership**

Add one `CatRenderState` instance to `FollowController`. Advance:

1. transition state after `chooseMotionState`;
2. idle state only for settled idle;
3. startle state only when resolved language changed between `A` and `한`;
4. source palette/crossfade frame.

Reset all Cat state on placement/topology/hide/quit. Preserve the existing
frame follower, tilt, size, and privacy decisions. Include Cat data in
`visualKey` only after finite validation.

- [ ] **Step 4: Verify 36,000-tick performance contract**

Run the focused tests. The static/reduced 36,000-tick tests must still emit one
frame and perform zero follower steps. No Cat state timer may emit a frame when
the result is visually identical.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/domain/contracts.ts src/main/follow-controller.ts tests/domain/contracts.test.ts tests/main/follow-controller.test.ts tests/performance/idle-pipeline.test.ts
git commit -m "feat: emit validated Cat animation frames"
```

### Task 7: Replace pose SVG images with inline SVG rendering

**Files:**
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.css`
- Modify: `src/renderer/index.ts`
- Modify: `src/renderer/view-model.ts`
- Test: `tests/renderer/view-model.test.ts`
- Test: `tests/renderer/security.test.ts`
- Test: `tests/runtime/bootstrap.test.ts`

- [ ] **Step 1: Write failing inline-SVG runtime tests**

Require:

```ts
const svg = document.querySelector<SVGSVGElement>("#followmeow-cat");
expect(svg).not.toBeNull();
expect(document.querySelector("img")).toBeNull();
expect(svg?.querySelector("#cat-far")).not.toBeNull();
expect(svg?.querySelector("#cat-near")).not.toBeNull();
expect(svg?.querySelector("#cat-bridge")).not.toBeNull();
expect(svg?.querySelector("#cat-halo")).not.toBeNull();
```

Spy on setters and assert an unchanged duplicate frame writes no `d`, `fill`,
or `transform`; reduced-motion and startle endpoint frames use the exact rest
path. Assert scripts remain same-origin and no `innerHTML` appears in renderer
source.

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/renderer/view-model.test.ts tests/renderer/security.test.ts tests/runtime/bootstrap.test.ts
```

- [ ] **Step 3: Render stable inline SVG nodes**

Use one SVG with stable far, near, bridge, halo, and edge path nodes. Keep the
language glyph in an unmirrored outer HTML node or untransformed SVG group.
Generate path `d` with `catPathData` plus the pure point pipeline. Apply:

- body fill from Cat source color;
- edge stroke from `#44505F`, 0.55 logical units;
- transition fill/bridge using `idleWeight`;
- halo scale/opacity only while valid and not reduced;
- the existing external tilt on the canvas, not inside the glyph;
- dynamic 50-150% bounds and existing opacity.

The visual key must include only rendered fields. Do not set an unchanged
attribute. Do not use `innerHTML`, template parsing, `fetch`, or dynamic
script/style elements.

- [ ] **Step 4: Verify renderer and clean runtime bundle**

```bash
npm test -- --run tests/renderer/view-model.test.ts tests/renderer/security.test.ts tests/runtime/bootstrap.test.ts
npm run build
npm run test:runtime:clean
```

- [ ] **Step 5: Commit**

```bash
git add src/renderer tests/renderer tests/runtime
git commit -m "feat: render synced Cat as inline SVG"
```

### Task 8: Verify integration, security, privacy, and performance

**Files:**
- Modify only failing, directly related tests if integration exposes a real
  contract mismatch.

- [ ] **Step 1: Run exact focused contract matrix**

```bash
npm test -- --run tests/domain/cat-artwork.test.ts tests/domain/cat-idle.test.ts tests/domain/cat-transition.test.ts tests/domain/cat-startle.test.ts tests/domain/cat-render.test.ts tests/domain/contracts.test.ts tests/main/follow-controller.test.ts tests/renderer tests/runtime/bootstrap.test.ts
```

Expected: every focused Cat, IPC, renderer, CSP, and packaged-runtime test
passes.

- [ ] **Step 2: Run the complete source gate**

```bash
npm run check
npm test
npm run build
npm run test:runtime
npm audit --omit=dev
```

Expected: TypeScript passes, zero failed tests, build succeeds, packaged
runtime tests pass, and production vulnerabilities are zero.

- [ ] **Step 3: Inspect privacy and runtime boundaries**

```bash
git grep -n -E 'innerHTML|eval\\(|child_process|https?://|Accessibility|screen recording' src artwork/source/deskflow-v2.0.32
git diff --check
git status --short
```

Expected: no unplanned network/privilege/runtime process API. URLs appear only
in documentation/provenance, not renderer execution paths.

- [ ] **Step 4: Commit any integration-only test correction**

Commit only a test adjustment tied to a demonstrated contract mismatch. Do not
add framework or dependency changes.

### Task 9: Update v0.4.0 metadata and user attribution

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `README.md`
- Modify: `NOTICE`
- Modify: `THIRD_PARTY_NOTICES.md`
- Create: `docs/RELEASE_NOTES.md`

- [ ] **Step 1: Add failing version/provenance documentation tests**

Extend `tests/baseline.test.ts` and `tests/docs/license.test.ts` to require:

```ts
expect(pkg.version).toBe("0.4.0");
expect(readme).toContain("Deskflow v2.0.32");
expect(thirdPartyNotice).toContain(
  "6755739860769c57861d2ac964dff03d340056d4",
);
```

- [ ] **Step 2: Verify RED**

```bash
npm test -- --run tests/baseline.test.ts tests/docs/license.test.ts
```

- [ ] **Step 3: Update metadata and documentation**

Run:

```bash
npm version 0.4.0 --no-git-tag-version
```

Update README controls and visuals, `NOTICE`, `THIRD_PARTY_NOTICES.md`, and
`docs/RELEASE_NOTES.md`. State that Followmeow is independently implemented,
does not embed Deskflow's native application, and ported data is GPL compatible.
Do not alter the app icon provenance.

- [ ] **Step 4: Run metadata and full source gates**

```bash
npm run check
npm test
npm run build
npm run test:runtime:clean
git diff --check
```

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json README.md NOTICE THIRD_PARTY_NOTICES.md docs/RELEASE_NOTES.md tests
git commit -m "chore: prepare Followmeow 0.4.0"
```

### Task 10: Package, review, publish, and install

**Files:**
- No source edits unless a review or verification result exposes a blocker.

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
```

Expected: Mach-O x64/arm64, PE x64/arm64, valid macOS icon, valid Windows
embedded icon, and no packaging failure.

- [ ] **Step 2: Run independent code review on the complete v0.3.0-to-HEAD diff**

Review only for high-confidence correctness, IPC/security, Cat timing,
containment, performance, privacy, packaging, and release blockers. Fix and
commit blockers with new tests; repeat full source and package gates.

- [ ] **Step 3: Push with the proven one-command credential helper override**

Use the owner-account override already established by the coordinator. Do not
print or persist a token. Then verify the remote branch SHA exactly matches
`git rev-parse HEAD`.

- [ ] **Step 4: Run exact-HEAD CI**

Trigger the CI workflow for the exact branch commit and wait. Require every
source, macOS, and Windows job to succeed. Do not tag a different SHA.

- [ ] **Step 5: Safe-fast-forward main and create the release**

Verify `origin/main` is an ancestor of HEAD. Fast-forward `main` without force,
create lightweight or annotated tag `v0.4.0` at the exact tested SHA, push the
main ref and tag, and wait for all four Release workflow assets.

- [ ] **Step 6: Verify release assets**

Require:

- `Followmeow-0.4.0-mac-x64.zip`;
- `Followmeow-0.4.0-mac-arm64.zip`;
- `Followmeow-0.4.0-win-x64.zip` and x64 installer;
- `Followmeow-0.4.0-win-arm64.zip` and arm64 installer.

Verify the downloaded macOS arm64 archive's app version, architecture, icon,
and SHA-256 against the CI/release artifact metadata.

- [ ] **Step 7: Install macOS arm64 0.4.0**

Inspect exact Followmeow PIDs and terminate only those PIDs. Preserve the
0.3.0 app under `/Applications/Followmeow-v0.3.0-backup.app` only if that path
does not exist. Install the exact release archive into
`/Applications/Followmeow.app`, remove `com.apple.quarantine` only from that
new app, and launch it.

Verify process liveness for at least 15 seconds, app version `0.4.0`, arm64
Mach-O, ICNS presence/hash, one-tray/runtime process, and a successfully
opened Settings window. Remove only the specifically named staging directory.

- [ ] **Step 8: Final repository and report gate**

```bash
git status --short
git log -1 --format='%H %s'
```

Require a clean worktree. Report the exact SHA, tag, CI and Release URLs, test
count, four artifact names/sizes, source revision, installed PID, architecture,
icon proof, and any physical-platform caveat.
