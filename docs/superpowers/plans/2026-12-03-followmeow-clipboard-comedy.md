# Followmeow Clipboard Comedy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Combine #1 Trophy Props by clipboard content kind (`secret`, `fish`, `link`, `code`, `scroll`) and #2 Overloaded Cat physical weight comedy (`light`, `medium`, `heavy` pancake squish, parcel stack, sweat drop, and plodding speed cap) into Followmeow v0.6.0 with zero raw clipboard text persistence or exposure.

**Architecture:** A pure TypeScript domain module (`src/domain/clipboard-comedy.ts`) classifies transient clipboard snapshots into bounded enum/numeric comedy states and advances a 12-second decay envelope. A main-process-only observer (`src/main/clipboard-observer.ts`) polls Electron's `clipboard` every 450 ms while `enabled && clipboardReaction` is true, short-circuits concealed password-manager formats without calling `readText()`, skips the initial startup baseline, and forwards only non-reversible `{ prop, weightTier, observedAtMs }` events to `FollowController`. `view-model.ts` deforms the cat silhouette with paw-anchored squish before torso glyph fitting and renders anatomical SVG props on the overlay and live `@1x`/`@2x` tray icon.

**Tech Stack:** Electron 37, TypeScript 5.8 (strict), inline SVG, Vitest 3.2, JSDOM.

---

### Task 1: Pure Clipboard Comedy Domain (`src/domain/clipboard-comedy.ts`)

**Files:**
- Create: `src/domain/clipboard-comedy.ts`
- Modify: `src/domain/types.ts`
- Modify: `src/domain/contracts.ts`
- Modify: `tests/helpers/cat-frame.ts`
- Test: `tests/domain/clipboard-comedy.test.ts`

- [ ] **Step 1: Write failing tests in `tests/domain/clipboard-comedy.test.ts` covering classification (`concealed` -> `secret`, JWT/API keys -> `secret`, URL -> `link`, JSON/code -> `code`, image -> `fish`, prose -> `scroll`), weight tiers (`light`, `medium`, `heavy`), speed factors (`1.0`, `0.78`, `0.52` + walk cap), 12-second envelope decay, and Reduced Motion**
- [ ] **Step 2: Run `npm test -- tests/domain/clipboard-comedy.test.ts` to verify RED failure**
- [ ] **Step 3: Implement `src/domain/clipboard-comedy.ts`, add `ClipboardComedyFrame` + `clipboardReaction: boolean` to `src/domain/types.ts` and `src/domain/contracts.ts`, and update `REST_CAT_FRAME`**
- [ ] **Step 4: Run `npm test -- tests/domain/clipboard-comedy.test.ts tests/domain/contracts.test.ts` to verify GREEN**

### Task 2: Main-Process Clipboard Observer & Security Boundary (`src/main/clipboard-observer.ts`)

**Files:**
- Create: `src/main/clipboard-observer.ts`
- Modify: `tests/security/static-boundaries.test.ts`
- Test: `tests/main/clipboard-observer.test.ts`

- [ ] **Step 1: Write failing tests in `tests/main/clipboard-observer.test.ts` proving silent baseline capture on `start()`, concealed format short-circuiting (`readText` not called), deduplication of unchanged polls, reaction emission on new copy, and clean `stop()` teardown; update `tests/security/static-boundaries.test.ts` so `clipboard` is permitted only in `src/main/clipboard-observer.ts` and `src/main/index.ts`**
- [ ] **Step 2: Run `npm test -- tests/main/clipboard-observer.test.ts tests/security/static-boundaries.test.ts` to verify RED failure**
- [ ] **Step 3: Implement `src/main/clipboard-observer.ts` with 450 ms polling, FNV-1a digest deduplication, and zero raw text storage**
- [ ] **Step 4: Run `npm test -- tests/main/clipboard-observer.test.ts tests/security/static-boundaries.test.ts` to verify GREEN**

### Task 3: Settings, Lifecycle, Tray Menu, and FollowController Physics

**Files:**
- Modify: `src/domain/settings.ts`
- Modify: `src/main/tray.ts`
- Modify: `src/main/lifecycle.ts`
- Modify: `src/main/follow-controller.ts`
- Modify: `src/settings/index.html`
- Modify: `src/settings/index.ts`
- Modify: `src/main/index.ts`
- Test: `tests/domain/settings.test.ts`, `tests/main/tray.test.ts`, `tests/main/lifecycle.test.ts`, `tests/main/follow-controller.test.ts`, `tests/settings/window.test.ts`

- [ ] **Step 1: Write failing tests for `clipboardReaction` setting (`default: true`), Tray `"Clipboard comedy"` checkbox, lifecycle start/stop of `clipboardObserver`, Settings window checkbox patch, and `FollowController` heavy speed reduction (`0.52x`) + walk cap**
- [ ] **Step 2: Run targeted Vitest suite to verify RED failure**
- [ ] **Step 3: Implement `clipboardReaction` in settings, tray, lifecycle, settings window, `FollowController`, and `src/main/index.ts`**
- [ ] **Step 4: Run targeted Vitest suite to verify GREEN**

### Task 4: Pancake Squish, Anatomical SVG Props, and Live Menu Bar Icon

**Files:**
- Modify: `src/domain/cat-render.ts`
- Modify: `src/renderer/view-model.ts`
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/index.css`
- Modify: `src/renderer/index.ts`
- Modify: `src/main/tray-icon.ts`
- Test: `tests/renderer/view-model.test.ts`, `tests/main/tray-icon.test.ts`, `tests/runtime/bootstrap.test.ts`

- [ ] **Step 1: Write failing tests in `tests/renderer/view-model.test.ts` and `tests/main/tray-icon.test.ts` asserting non-empty prop SVG paths for `fish`, `link`, `code`, `secret`, `scroll`, dorsal parcel/crate + sweat drop for `medium`/`heavy`, paw-anchored pancake squish, strict `A`/`한` torso glyph containment even at maximum `heavy` squish, and distinct `@2x` tray icons per active prop**
- [ ] **Step 2: Run targeted Vitest suite to verify RED failure**
- [ ] **Step 3: Implement paw-anchored squish in `cat-render.ts` / `view-model.ts`, anatomical SVG prop paths (`#cat-prop-back`, `#cat-prop-primary`, `#cat-prop-detail`, `#cat-prop-sweat`) in `view-model.ts` / `index.html` / `index.ts` / `index.css`, and live prop rendering in `tray-icon.ts`**
- [ ] **Step 4: Run full Vitest suite + visual PNG contact-sheet inspection of all 5 props and 3 weight tiers**

### Task 5: Docs, Independent Code Review, 4-Target Release (`v0.6.0`), and Local Install

**Files:**
- Modify: `PRIVACY.md`, `README.md`, `docs/RELEASE_NOTES.md`, `package.json`, `package-lock.json`, `tests/baseline.test.ts`

- [ ] **Step 1: Update `PRIVACY.md`, `README.md`, `docs/RELEASE_NOTES.md`, and bump version to `0.6.0`**
- [ ] **Step 2: Run independent `code-review`, full `npm run check && npm test && npm run build && npm run test:runtime`, and all 4 native architecture/icon verifiers**
- [ ] **Step 3: Commit, tag `v0.6.0`, push to `main`, verify GitHub Actions CI + Release green, install `Followmeow-0.6.0-mac-arm64.zip` to `/Applications/Followmeow.app`, and launch cleanly**
