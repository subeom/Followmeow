# Followmeow Deskflow Cat v2.0.32 Synchronization

**Date:** 2026-12-02
**Status:** Approved for implementation in the current coding session
**Target:** Followmeow v0.4.0 on macOS and Windows
**Upstream revision:** Deskflow
`6755739860769c57861d2ac964dff03d340056d4` (tag `v2.0.32`)

## Goal

Synchronize Followmeow's Cat visuals and Cat-only motion behavior with the
Cat implementation in Deskflow v2.0.32 while preserving Followmeow's
independent Electron/TypeScript architecture and v0.3 behavior.

The port is limited to data and pure behavior. Followmeow must not link, copy,
or embed Cocoa, Qt, Objective-C++, or Deskflow application runtime code.

## Exact source scope

The reference paths are:

- `src/lib/gui/input/MacInputIndicatorCatArtwork.h`;
- `src/lib/gui/input/InputIndicatorGeometry.h`;
- `src/lib/gui/input/InputIndicatorGeometry.cpp`;
- `src/lib/gui/input/MacInputIndicatorPanel.h`;
- `src/lib/gui/input/MacInputIndicatorPanel.mm`;
- `src/unittests/gui/input/InputIndicatorGeometryTests.mm`;
- the Cat idle, startle, body-color, target-pursuit, and 2026-12-02
  micro-motion design documents at the upstream revision.

The source revision, each path, and Deskflow's GPL notice are recorded under
`artwork/source/deskflow-v2.0.32/`. The original Followmeow artwork remains
available for historical attribution but is no longer the runtime Cat source.

## Included behavior

1. **Rear-facing seated idle.**
   The idle Cat is the updated rounded rear view from Deskflow. Walk, run, and
   turn retain their existing Followmeow placement and follower semantics but
   use the updated Cat path language.
2. **6.2-second lookback/tail cycle.**
   Rear hold, two head ticks, turning, glance hold, return, and tail sway use
   the source timestamps and exact endpoints. Moving states do not consume the
   idle cycle.
3. **320 ms moving-to-idle transition.**
   The pose transition samples 14 review points:
   `0, 6.25, 12.5, 18.75, 25, 31.25, 37.5, 43.75, 50, 56.25, 62.5, 68.75,
   75, 100` percent. The first three quarters contain nine bounded micro
   motions for paw/haunch, upper turn, and head alignment. The 75-100%
   endpoint settlement remains unchanged.
4. **Source-change startle.**
   A valid `A` to `한` or `한` to `A` change starts a 300 ms reaction with
   0-70 ms recoil/compression, 70-160 ms dorsal lift, and 160-300 ms exact
   return. A source-colored halo is at most 12% scale and 16% alpha.
5. **Source body color.**
   Korean uses `#F2F3F5`; Latin uses `#A8BAC7`. Existing glyph palette and
   200 ms source crossfade remain readable and upright.
6. **Glyph containment.**
   The language target follows the moving silhouette but the glyph itself is
   never mirrored, tilted, or rotated. It remains inside the Cat contour for
   all sizes, facings, headings, and transition samples.

## Explicit exclusions

- Dog and Turtle visuals or behavior;
- Deskflow idle growth, 5x scale, 5 s delay, and 30 s growth;
- Deskflow settings, IPC, native windows, pointer providers, updater, or
  process-control code;
- any new permissions, accessibility access, network request, native addon,
  framework, or external runtime asset;
- unrelated Deskflow bug fixes or branding.

## Preserved Followmeow contracts

Followmeow retains:

- version 0.3 placement: Auto trail and four fixed quadrants;
- 50%, 75%, 100%, 125%, and 150% Cat size, with 75% default;
- opacity, cursor distance, full-screen setting, launch-at-login, and
  secure one-window settings UI;
- display collision protection, stale-cursor hiding, click-through overlay,
  spring following, and natural bounded tilt;
- manual/automatic `A` and `한` language classification and privacy limits;
- strict frame/settings IPC validation with exact object keys;
- Reduced Motion: no lookback, micro motion, tail animation, startle, or
  halo; render the exact current endpoint;
- JavaScript-only runtime, same-origin scripts, strict CSP, and packaged
  offline operation.

## Architecture

### Pure Cat model

Add pure TypeScript modules for:

- Cat vector command arrays and immutable artwork variants;
- Cat path/region/glyph bounds;
- 6.2-second idle lookback and tail state;
- 320 ms pose transition and its nine micro-motion channels;
- 300 ms source startle state and source tint;
- deterministic color/state interpolation.

These modules accept explicit timestamps and state. They do not read the
clock, DOM, settings, filesystem, Electron, or network.

### Controller contract

The main-process controller remains the owner of monotonic frame sequence and
Follower state. It emits a strictly validated visual frame containing the
current motion, source/glyph, and optional Cat animation frame values.
Changing language must be the only source-change trigger. Duplicate, hidden,
or unknown observations do not startle.

The frame contract remains fail-closed. A renderer must reject missing,
unknown, out-of-range, non-finite, or extra animation fields. Static/reduced
idle may reuse the prior frame and must not emit path updates.

### Inline SVG renderer

Replace the `<img>` pose switch with an inline `<svg>` generated from the
approved command data. A bounded renderer updates only path `d`, fill, stroke,
transform, and glyph layout attributes that changed. It performs no runtime
fetch, parser, `innerHTML`, canvas rasterization, eval, or external SVG load.

Far/near silhouette paths, transition bridge, and halo use SVG fill/stroke
primitives. The Cat body is mirrored for facing, while the glyph remains in
an outer, unmirrored group. Existing canvas tilt remains outside the SVG and
inside the same full overlay bounds.

## Timing and state rules

- Idle lookback cycle: `6200 ms`.
- Tail sway cycle: `7200 ms`; preserve the v2.0.32 five-motion scheduler only
  while idle.
- Pose transition: `320 ms`, reversible from exact current weight.
- Transition reviews: the exact 14 samples above.
- Startle: `300 ms`, minimum 50 ms between triggered starts, with one coalesced
  pending latest source.
- Glyph/body crossfade: preserve the current 200 ms behavior.
- Reduced Motion: exact endpoint, no secondary timer, no startle, no tail or
  lookback timer.
- Static idle after its active visual cycle settles: deduplicate path and IPC
  output so the existing 36,000-tick performance contract remains bounded.

## Errors and safety

- Invalid source/artwork/animation state produces a safe rest pose or hide
  decision; it never creates NaN, infinite coordinates, or unbounded scale.
- A transition reset occurs on hide, topology change, quit, Reduced Motion,
  placement change, or companion state invalidation.
- A delayed settings save cannot apply animation state after quit.
- Renderer updates are same-origin, no `innerHTML`, and no event attributes.
- Any packaging or runtime artwork provenance failure is a build/test failure.

## Test contract

Add focused pure tests for:

- exact rear-idle and moving path command snapshots;
- every lookback boundary in the 6.2 s cycle and exact tail rest endpoints;
- all 14 transition samples, reversal continuity, micro-motion boundaries,
  zero channels at 0/25/50/75/100%, and inactive 75-100% micro channels;
- exact 0/70/160/300 ms startle envelope, coalescing, duplicate/hidden input,
  and reduced-motion reset;
- exact `#F2F3F5` and `#A8BAC7` source body colors and finite interpolation;
- glyph rectangle containment for both glyphs, both facings, all quadrants,
  all configured sizes, transition samples, tilt bounds, and startle extrema;
- path point/region bounds with no cursor overlap or display escape.

Add renderer/IPC/runtime coverage for:

- exact strict object-key validation of animation fields;
- CSP-safe inline SVG with no external fetch or CommonJS globals;
- no `<img>` runtime Cat asset;
- only changed SVG path/fill/transform attributes are rewritten;
- source startle and reduced-motion runtime behavior;
- unchanged static 36,000-tick one-frame/no-extra-step result and no extra
  path churn.

## Release contract

After source and package validation:

- version `0.4.0` in package metadata and Release Notes;
- update `README.md`, `NOTICE`, and `THIRD_PARTY_NOTICES.md`;
- package and verify macOS x64/arm64 and Windows x64/arm64;
- exact-HEAD CI and an independent release review;
- push only with the authorized credential helper for the owner repository;
- safe-fast-forward `main`, tag `v0.4.0`, and wait for four Release assets;
- install macOS arm64 0.4.0 while backing up 0.3.0, then verify version,
  architecture, icon, process lifetime, and settings-window behavior.
