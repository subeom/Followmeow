# Followmeow Deskflow Pursuit and Glyph Parity

**Date:** 2026-12-02
**Status:** Approved for implementation in the current coding session
**Target:** Followmeow v0.4.3
**Upstream revision:** Deskflow
`6755739860769c57861d2ac964dff03d340056d4` (`v2.0.32`)

## Goal

Replace Followmeow's spring, turn arc, and HTML glyph timer with exact pure
equivalents of Deskflow's Cat pursuit, facing, lean, and clipped torso-label
behavior. Keep Followmeow's Electron security, settings, privacy, display
clamping, Cat vector data, and v0.4 animation state.

This revision changes behavior, not artwork provenance. No native Deskflow,
Objective-C++, Cocoa, or Qt code is linked or copied into the runtime.

## Scope and alternatives

The selected approach is direct pure-state porting:

1. Pure TypeScript reproduces Deskflow pursuit/facing/lean state.
2. Existing target geometry supplies the clamped indicator target.
3. Inline SVG renders Cat paths and clipped `A`/`한` text.

Alternative 1, tuning the existing spring and turn arc, is rejected because it
keeps overshoot, lag-based run state, and ad-hoc 32 DIP caps instead of Deskflow
motion. Alternative 2, animating position and glyph in CSS, is rejected because
it hides state from tests and cannot enforce silhouette containment. Direct
pure-state porting has one clocked state machine, exact constants, deterministic
tests, and no new permission or dependency.

The visual task has no unresolved aesthetic choice: the user selected exact
Deskflow parity, so no browser companion or mockup branch is needed.

## Pursuit

Add pure `PursuitState`, `PursuitTarget`, and `PursuitStep` values in
`src/domain/pursuit.ts`. Port these exact Deskflow contracts:

| Contract | Value |
| --- | ---: |
| Walk cap | 120 pt/s |
| Run cap | 720 pt/s |
| Run target-speed gate | 260 pt/s |
| Run distance gate | 48 pt |
| Run hysteresis | 12 pt |
| Reached distance | 0.25 pt |
| Active substep cap | 8 ms |
| Heading turn rate | 10 rad/s |
| Idle settle | 180 ms |

For each 16 ms Followmeow sample, compute one clamped target and target speed
from the previous target, then perform exactly two 8 ms pursuit substeps. Longer
elapsed input is bounded to the existing maximum substep count. No spring
acceleration, damping, lag, overshoot, or arbitrary frame movement cap remains.

Initialize directly at the target. Reduced Motion also moves directly to the
target. Otherwise every normal step moves only on the line from the old
position to the target, never beyond it. If the target is reached, position is
exactly the target and stop time accumulates until 180 ms selects Idle.

Run selection is:

- distance `>= 48`; or
- target speed `>= 260`; or
- prior state is Run and distance `> 12`.

Follow-speed settings supply a 0.5-2.0 multiplier to the pure function. Existing
Followmeow settings retain their 75-150 UI range.

## Facing and lean

Replace `TurnTracker` and `TurnArc` with a pure 280 ms facing transition:

- movement X within `[-0.25, 0.25]` retains the prior facing;
- outside the dead zone, movement sign selects right/left;
- facing flips exactly at 50%;
- `horizontalScale = 1 - 0.2 * sin(progress * pi)`;
- Reduced Motion immediately selects the target facing at scale 1.

Add `facingScaleX` to `CatRenderFrame`. The glyph is outside the mirrored body
transform and remains upright.

Use Deskflow's bounded Cat lean from cursor-to-companion delta:

- neutral heading: 0 when facing right, pi when facing left;
- requested heading from cursor delta only while moving;
- maximum heading change: 10 rad/s;
- each simulation substep uses at most 8 ms;
- final Cat relative lean is clamped to ±20°;
- Electron screen Y-down is converted to Deskflow/AppKit Y-up at the lean
  boundary.

Delete `SpringFollower`, `TurnTracker`, `TurnArc`, `TiltSpring`, and
`chooseMotionState` after no consumer remains. Cat outer `tiltDegrees` is
removed from controller frames unless a test proves a separate non-duplicate
need; the Cat lean is the single body-heading source.

## Inline SVG glyph

Remove `GlyphTransition` and its 96/120/240 ms HTML timers. Move the label into
the existing SVG:

- one `<clipPath>` for the currently rendered near Cat/transition bridge;
- one 8 x 7 logical inner-language clip rect;
- at most two SVG `<text>` nodes for previous and current glyph;
- previous opacity `1 - sourceTransitionProgress`;
- current opacity `sourceTransitionProgress`;
- Reduced Motion opacity: previous 0, current 1;
- hidden or Unknown source: no text;
- text anchor and dominant baseline center the glyph;
- text group is outside the mirrored/facing Cat body group.

Use exact logical preferences:

| Glyph | Idle | Walk | Run |
| --- | ---: | ---: | ---: |
| Latin point/min | 8.0 / 7.2 | 8.0 / 7.2 | 7.6 / 7.0 |
| Korean point/min | 6.8 / 6.3 | 6.4 / 6.0 | 6.1 / 5.8 |

During Cat pose transition, linearly interpolate the moving preference to the
Idle preference by `idleWeight`. Fit ink to the current 8 x 7 target and reject
a layout that would fall below the minimum. The controller remains the owner of
the exact 200 ms source transition start/progress. There is no renderer
afterimage timer and therefore no blank frame between sources.

The glyph clip is the intersection of body silhouette and the logical language
rectangle. At transition endpoints it clips to moving or idle near art; in the
middle it clips to the Deskflow transition bridge. The text itself is never
mirrored or rotated.

## Size and cursor distance

Set the base overlay to 66 x 62 DIP:

```text
50%  = 33 x 31
75%  = 50 x 47
100% = 66 x 62
125% = 83 x 78
150% = 99 x 93
```

The SVG viewBox is `0 0 30 28`. Deskflow's source Cat is rendered at 1.1,
preserving 33 x 31 without stretch at 50%. The final Y conversion is
`svgY = 28 - appKitY`, including path pivots, bridge, glyph center, and clip
rects.

Set display margin to 7 DIP and cursor gaps:

| Label | New value | Legacy migration |
| --- | ---: | ---: |
| Close | 4 | 24 |
| Normal | 7 | 34 |
| Far | 10 | 48 |

New defaults are Cat size 50 and Normal gap 7. Decoding explicit valid legacy
values migrates to the new canonical values without a warning; malformed values
use defaults and retain strict invalid-key warnings. Update settings, tray
models, IPC contract, geometry tests, README, and Release Notes.

## Security and lifecycle

No new permission, process, network request, native dependency, or renderer
privilege is allowed. All glyph updates remain through validated render-frame
fields. SVG text is inserted only with `textContent`, never `innerHTML`.
Reduced Motion, hide, quit, topology reset, and settings-window transaction
behavior remain strict.

## Test contract

Pure pursuit tests prove:

- exact 0.48/2.88, 0.96/5.76, 1.92/11.52 movement caps for 0.5/1/2 speed;
- 47/48 distance and 259.999/260 target-speed Run boundaries;
- Run hysteresis at 12/13 pt;
- initialization and Reduced Motion exact-target movement;
- no overshoot and 180 ms Idle settle;
- 10 rad/s heading bound and eight-heading determinism;
- 0.25 dead zone, 280 ms facing switch, and 0.8 midpoint scale.

Controller tests prove:

- 16 ms sample is two exact 8 ms pursuit substeps;
- bounded target speed is measured from clamped target movement;
- motion state comes from pursuit, not spring lag;
- no reset/teleport path remains;
- display/cursor safe targets and invalid input hide.

Renderer tests prove:

- no `GlyphTransition`, no HTML glyph element, no renderer timers;
- two SVG text nodes with previous/current opacity `1-p/p`;
- clip intersection with Cat silhouette and 8 x 7 rect;
- exact preferences and transition interpolation;
- both glyphs at all motion, facing, startle, size, and transition samples;
- 33 x 31 at 50%, viewBox `0 0 30 28`, 1.1 source scale;
- 36,000 static idle ticks remain one visual frame and no extra workload.

## Release

Version v0.4.3 only. Keep existing v0.4.2 tag immutable. Run all tests,
typecheck, build, runtime/CSP, four packages, architecture/icon/ASAR checks,
exact-HEAD CI, final independent review, fast-forward main, tag/release, and
install arm64. Before local launch, preserve all user settings except:

- `catSizePercent = 50`;
- `cursorGapDip = 7`;

Do not change `enabled` from its persisted value. Back up the installed 0.4.2
bundle and report the live app version, PID, process lifetime, local values,
SHA, CI, and release URLs.
