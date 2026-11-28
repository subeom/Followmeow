# Followmeow Tray Options Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Cat size, Opacity, and Cursor distance tray options while preserving and testing `Show over full screen`.

**Architecture:** Extend the strict settings contract, native tray/lifecycle transaction path, and pure geometry/controller model. Propagate validated size and opacity through RenderFrame to the single overlay window and renderer; do not add a settings window or new privilege.

**Tech Stack:** Electron 37, TypeScript, Vitest, Node.js, HTML/CSS, Electron Builder tests.

---

### Task 1: Extend settings and tray actions

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/settings.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/main/tray.ts`
- Modify: `src/main/lifecycle.ts`
- Test: `tests/domain/settings.test.ts`
- Test: `tests/main/tray.test.ts`
- Test: `tests/main/lifecycle.test.ts`

- [ ] **Step 1: Add failing settings, tray, and lifecycle tests**

Add cases that require:

```ts
expect(defaultSettings("darwin")).toMatchObject({
  catSizePercent: 100,
  opacityPercent: 100,
  cursorGapDip: 34,
  showOverFullScreen: true,
});
```

Require the tray labels `Cat size`, `Opacity`, `Cursor distance`, and a checked
macOS `Show over full screen` row. Require lifecycle updates for each new
action and preserve `setFullScreenVisibility(true)` after any unrelated
appearance change.

- [ ] **Step 2: Run focused RED tests**

Run:

```bash
npm test -- --run tests/domain/settings.test.ts tests/main/tray.test.ts tests/main/lifecycle.test.ts
```

Expected: FAIL because `AppSettings` and `TrayAction` do not yet contain the
new keys/actions.

- [ ] **Step 3: Implement strict presets**

Add `catSizePercent`, `opacityPercent`, and `cursorGapDip` to types, defaults,
known-key decoding, `isAppSettings`, tray menu radios, and lifecycle action
switches. Supported values are exactly:

```ts
CAT_SIZES = [75, 100, 125, 150]
OPACITIES = [50, 75, 90, 100]
CURSOR_GAPS = [24, 34, 48]
```

Keep `showOverFullScreen` defaults and platform visibility unchanged.

- [ ] **Step 4: Verify focused tests**

Run the Step 2 command again.

Expected: PASS, with existing menu and lifecycle behaviors intact.

### Task 2: Apply dynamic size and cursor distance in pure geometry

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/geometry.ts`
- Modify: `src/main/follow-controller.ts`
- Test: `tests/domain/geometry.test.ts`
- Test: `tests/main/follow-controller.test.ts`

- [ ] **Step 1: Add failing geometry and controller tests**

Require a helper for effective size:

```ts
expect(overlaySizeForPercent(150)).toEqual({ width: 216, height: 144 });
```

Add edge/corner cases for all four Cat sizes and all three cursor gaps. Add a
controller test that changes Cat size and emits one show frame with the new
width/height without containing the cursor.

- [ ] **Step 2: Run focused RED tests**

Run:

```bash
npm test -- --run tests/domain/geometry.test.ts tests/main/follow-controller.test.ts
```

Expected: FAIL because geometry currently hardcodes 144 x 96 and 34 DIP.

- [ ] **Step 3: Parameterize geometry and frame output**

Implement `overlaySizeForPercent`. Give geometry functions optional explicit
size/gap parameters with current defaults so unrelated callers remain
compatible. Use the settings values in `targetOrigin`, follower clamping,
frame bounds, and frame visual keys.

- [ ] **Step 4: Verify focused tests**

Run the Step 2 command again.

Expected: PASS, including all cursor-collision and display-edge assertions.

### Task 3: Propagate appearance to the overlay and renderer

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/main/overlay-window.ts`
- Modify: `src/renderer/view-model.ts`
- Modify: `src/renderer/index.ts`
- Modify: `src/renderer/index.css`
- Test: `tests/main/overlay-window.test.ts`
- Test: `tests/renderer/view-model.test.ts`
- Test: `tests/runtime/bootstrap.test.ts`

- [ ] **Step 1: Add failing overlay and runtime tests**

Require show frames to contain `catSizePercent` and `opacityPercent`, the view
model to preserve both, and the packaged renderer to update:

```ts
canvas.style.width = "216px";
canvas.style.height = "144px";
canvas.style.getPropertyValue("--followmeow-opacity") === "0.75";
```

Require `OverlayWindow` to pass dynamic width/height into `setBounds`.

- [ ] **Step 2: Run focused RED tests**

Run:

```bash
npm test -- --run tests/main/overlay-window.test.ts tests/renderer/view-model.test.ts tests/runtime/bootstrap.test.ts
```

Expected: FAIL because show frames currently omit appearance settings and
renderer dimensions are hardcoded.

- [ ] **Step 3: Implement dynamic render appearance**

Extend validated show frames with size and opacity. Include size/opacity in
main/overlay visual keys. Set dynamic `BrowserWindow` bounds and renderer
canvas dimensions. Use a CSS custom property for opacity, leaving hide
visibility transition separate from chosen body opacity.

- [ ] **Step 4: Verify focused tests**

Run the Step 2 command again.

Expected: PASS; runtime bundle still loads with no CommonJS globals and
duplicate unchanged frames remain deduplicated.

### Task 4: Update documentation and verify the complete gate

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-27-followmeow-design.md`
- Optional proof: `docs/release-smoke-checklist.md`

- [ ] **Step 1: Update user and developer documentation**

Add the three tray controls, defaults, value ranges, and renderer/geometry
data-flow notes. Explicitly state that `Show over full screen` remains macOS
only and default ON.

- [ ] **Step 2: Run type checking**

Run:

```bash
npm run check
```

Expected: PASS with no TypeScript errors.

- [ ] **Step 3: Run all unit and integration tests**

Run:

```bash
npm test
```

Expected: PASS with zero failed tests.

- [ ] **Step 4: Run clean build and packaged renderer smoke**

Run:

```bash
npm run build
npm run test:runtime
npm run test:runtime:clean
```

Expected: PASS. The bundle contains no CommonJS renderer globals, the preload
forwards only validated frames, and the dynamic canvas/opacity smoke succeeds.

- [ ] **Step 5: Review and commit the implementation**

Run:

```bash
git diff --check
git status --short
git diff --stat
```

Review all changed files for strict-key updates, full-screen preservation,
privacy, no extra dependencies, and no unrelated assets. Commit with the
required Copilot co-author trailer and do not push or package a release.
