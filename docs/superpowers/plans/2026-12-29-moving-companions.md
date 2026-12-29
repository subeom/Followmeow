# Moving Companions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add ten original, animated, selectable companions while preserving Cat and Copilot.

**Architecture:** Extend the existing companion-style contract, add a pure TypeScript artwork/pose catalog for ten original local SVG characters, and render its selected pose in the current overlay and tray icon pipeline. Keep existing cursor pursuit, size, color, opacity, reduced-motion, Cat, and Copilot paths.

**Tech Stack:** TypeScript, inline SVG, Electron, Vitest

---

## File map

- Create `src/domain/companion-art.ts`: supported alternate companion names, labels, original path data, bounds, and deterministic motion poses.
- Modify `src/domain/types.ts`, `src/domain/settings.ts`, and `src/domain/contracts.ts`: companion union, settings decoding, and strict IPC validation.
- Modify `src/main/follow-controller.ts` and `src/main/overlay-window.ts`: forward the selected style and schedule alternate animation frames without altering Cat/Copilot timing.
- Modify `src/renderer/view-model.ts`, `src/renderer/index.html`, `src/renderer/index.css`, and `src/renderer/index.ts`: build and draw the selected SVG sprite, apply the existing glyph/color/size/opacity behavior, and honor Reduced Motion.
- Modify `src/settings/index.html`, `src/settings/index.ts`, `src/settings/index.css`, and `src/main/tray.ts`: expose the ten choices in Settings and the tray menu.
- Modify `src/main/tray-icon.ts`: rasterize the selected alternate companion in the synchronized tray icon.
- Add or update focused tests in `tests/domain/companion-art.test.ts`, `tests/domain/settings.test.ts`, `tests/domain/contracts.test.ts`, `tests/renderer/view-model.test.ts`, `tests/main/overlay-window.test.ts`, `tests/main/tray.test.ts`, `tests/main/tray-icon.test.ts`, and `tests/settings/window.test.ts`.
- Modify `README.md`: document the candidate list, selection, and motion behavior.

### Task 1: Define original companion artwork and deterministic poses

**Files:**
- Create: `src/domain/companion-art.ts`
- Create: `tests/domain/companion-art.test.ts`

- [x] **Step 1: Add failing catalog and pose tests**

Test that the catalog contains exactly these ten styles: `fox`, `bunny`,
`penguin`, `owl`, `dragon`, `robot`, `ghost`, `jellyfish`, `axolotl`, and
`hummingbird`. For each style, assert its body and appendage path strings are
non-empty and unique as a pair; its rest pose is finite; moving phase changes
at least one animated transform; and Reduced Motion returns the exact rest
transform regardless of motion phase.

- [x] **Step 2: Run the focused test and confirm it fails**

Run: `npm test -- tests/domain/companion-art.test.ts`
Expected: FAIL because the companion-art module and catalog are not defined.

- [x] **Step 3: Implement the pure artwork catalog**

Export `ALTERNATE_COMPANIONS`, its union type, `COMPANION_LABELS`,
`getCompanionArtwork(style)`, and `companionPose(style, motion, phaseMs,
reducedMotion)`. Store original finite inline SVG path strings in a typed,
immutable catalog. Make the motion helper clamp invalid/negative phases,
return stable transforms for idle, and produce deterministic, bounded body,
appendage, and limb transforms for walk/run. Reduced Motion must return the
same transforms as the rest pose.

- [x] **Step 4: Run companion-art tests**

Run: `npm test -- tests/domain/companion-art.test.ts`
Expected: PASS for all ten designs, transform bounds, and Reduced Motion.

### Task 2: Extend the validated companion-style contract

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/domain/settings.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `src/main/follow-controller.ts`
- Test: `tests/domain/settings.test.ts`
- Test: `tests/domain/contracts.test.ts`

- [x] **Step 1: Add failing compatibility tests**

Assert every catalog style is accepted by `decodeSettings` and
`isRenderFrame`/`isAppSettings`; unknown styles remain rejected; and an old
settings object with no `companionStyle` still defaults to `cat`.

- [x] **Step 2: Run focused tests and confirm the new cases fail**

Run: `npm test -- tests/domain/settings.test.ts tests/domain/contracts.test.ts`
Expected: FAIL for each new alternate style; existing Cat/Copilot cases remain
passing.

- [x] **Step 3: Extend the type and preserve strict validation**

Define `COMPANION_STYLES` as `["cat", "copilot", ...ALTERNATE_COMPANIONS]`,
derive `CompanionStyle` from it, and keep the exact settings/frame key checks.
Do not add unvalidated fields. In `follow-controller.ts`, attach
`companionStyle` to frames for every non-Cat style, not only Copilot.

- [x] **Step 4: Run the focused settings and contract tests**

Run: `npm test -- tests/domain/settings.test.ts tests/domain/contracts.test.ts`
Expected: PASS for all supported styles, invalid values, and legacy defaults.

### Task 3: Render alternate companions and animate them in the overlay

**Files:**
- Modify: `src/renderer/view-model.ts`
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.css`
- Modify: `src/renderer/index.ts`
- Modify: `src/main/overlay-window.ts`
- Test: `tests/renderer/view-model.test.ts`
- Test: `tests/main/overlay-window.test.ts`

- [x] **Step 1: Add failing view-model and scheduling tests**

For each alternate style, assert `toViewModel` returns the selected style and
its artwork paths/transforms, does not activate the Copilot model, and returns
a stable pose under Reduced Motion. Assert the overlay forwards alternate
styles and emits bounded animation frames while preserving the existing Cat
250 ms and Copilot 32 ms buckets.

- [x] **Step 2: Run focused renderer/overlay tests and confirm failure**

Run: `npm test -- tests/renderer/view-model.test.ts tests/main/overlay-window.test.ts`
Expected: FAIL only for the new alternate-style assertions.

- [x] **Step 3: Add the reusable alternate SVG group**

Add SVG paths for the alternate character's far layer, appendage, body,
markings, and limbs. In `view-model.ts`, branch after Cat/Copilot selection
and return the catalog paths, computed transforms, existing frame body color,
glyph placement, bounds, and opacity. In `renderer/index.ts`, update only
changed SVG attributes; select the alternate group through the existing
`data-companion` attribute. Add local SVG styles that keep Cat/Copilot hidden
when an alternate style is selected and honor `data-reduced-motion`.

- [x] **Step 4: Schedule deterministic alternate motion**

In `overlay-window.ts`, use a 32 ms phase bucket for alternate companions,
matching the Copilot render cadence. Do not change Cat's existing 250 ms
bucket or Copilot's existing reduced-motion and idle behavior.

- [x] **Step 5: Run focused renderer/overlay tests**

Run: `npm test -- tests/renderer/view-model.test.ts tests/main/overlay-window.test.ts`
Expected: PASS for alternate styles and unchanged existing motion contracts.

### Task 4: Add Settings/tray selection and synchronized tray artwork

**Files:**
- Modify: `src/settings/index.html`
- Modify: `src/settings/index.ts`
- Modify: `src/settings/index.css`
- Modify: `src/main/tray.ts`
- Modify: `src/main/tray-icon.ts`
- Test: `tests/settings/window.test.ts`
- Test: `tests/main/tray.test.ts`
- Test: `tests/main/tray-icon.test.ts`

- [x] **Step 1: Add failing selection and icon tests**

Assert Settings contains and persists all ten candidate values, the tray
Companion submenu lists and selects Cat, Copilot, and the ten candidates, and
each alternate style produces non-empty, distinct 1x/2x tray pixels. Verify
changing style keeps the existing tray transition behavior and Cat/Copilot
pixel snapshots.

- [x] **Step 2: Run focused UI/tray tests and confirm failure**

Run: `npm test -- tests/settings/window.test.ts tests/main/tray.test.ts tests/main/tray-icon.test.ts`
Expected: FAIL for missing Settings/tray choices and alternate icon output.

- [x] **Step 3: Add validated Settings and tray choices**

Render one radio option per `COMPANION_STYLES` entry with its approved label.
Keep current settings persistence via `companionStyle`; enable color controls
for alternate companions and preserve Copilot's disabled color controls.
Generate tray Companion menu entries from the same enum/labels so UI and
validation cannot drift.

- [x] **Step 4: Rasterize selected alternate companion**

Add a bounded rasterizer branch in `tray-icon.ts` using the catalog's local
path data and the current frame motion/facing/color/glyph. Keep Cat and
Copilot rasterization code paths intact, and keep the current high-DPI 1x/2x
output and transition handling.

- [x] **Step 5: Run focused Settings/tray tests**

Run: `npm test -- tests/settings/window.test.ts tests/main/tray.test.ts tests/main/tray-icon.test.ts`
Expected: PASS for all styles and unchanged Cat/Copilot tray behavior.

### Task 5: Document and verify the feature

**Files:**
- Modify: `README.md`

- [x] **Step 1: Document the selection and animation**

List the ten companion choices, explain that the existing Cat remains the
default, and state that selection, Reduced Motion, and color/size controls
apply locally without network assets or extra permissions.

- [x] **Step 2: Run focused regression checks**

Run:

```bash
npm run check
npm test -- tests/domain/companion-art.test.ts tests/domain/settings.test.ts tests/domain/contracts.test.ts tests/renderer/view-model.test.ts tests/main/overlay-window.test.ts tests/main/tray.test.ts tests/main/tray-icon.test.ts tests/settings/window.test.ts
```

Expected: type check and every selected test pass.

- [x] **Step 3: Run the full test suite and build**

Run:

```bash
npm test
npm run build
```

Expected: all repository tests pass and the offline Electron build completes.
