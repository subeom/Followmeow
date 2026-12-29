# Moving Companion Candidates

**Date:** 2026-12-29
**Status:** Design derived from the user's implementation request
**Target:** Followmeow companion renderer and selection controls

## Goal

Add ten selectable, animated companions without removing or changing the
existing Deskflow Cat or Copilot companions. Keep all artwork local, original,
and compatible with the existing transparent cursor-following overlay.

## Candidate set

| Companion | Visual identity |
|---|---|
| Fox | Pointed ears, swept tail |
| Bunny | Long ears, compact body |
| Penguin | Rounded body, small flippers |
| Owl | Round head, short wings |
| Dragon | Horns, wings, curled tail |
| Robot | Rounded shell, antenna, articulated limbs |
| Ghost | Tapered drape and floating motion |
| Jellyfish | Dome and trailing tentacles |
| Axolotl | Frilled gills and tail |
| Hummingbird | Long beak and rapidly beating wings |

## User experience

- Keep `Cat (Deskflow)` as the default and keep `Copilot (2026)` unchanged.
- Add the ten companions to the existing Companion selector in Settings and
  the tray menu; selecting one immediately changes the overlay.
- Continue to use the current size, opacity, color, cursor-following, facing,
  and reduced-motion controls. Copilot retains its existing fixed palette.
- The menu-bar/tray artwork follows the selected companion where the current
  app already mirrors the active companion.

## Revision: rigged animation styles

The first version rotated and bobbed one flat drawing per companion, which read
as a rigid sticker with no gait. It is replaced by a procedural rig
(`companion-motion`, `companion-species`, `companion-paint`) drawn on a canvas,
with three selectable art styles stored as `artStyle`. The inline SVG artwork
described below no longer exists; `companion-art` now only holds the names.

## Revision: turns, Cat styles and small sizes

- Turning shows three-quarter and front poses (`companion-turn`) instead of a
  horizontal squash.
- The Cat is rigged in the same three styles, and `anime` is the default, so it
  looks different on first launch. `artStyle: "classic"` keeps the Deskflow
  art; other companions treat `classic` as `anime`. Copilot is unchanged.
  (Before 0.8.0 shipped, the classic Cat became the default again and
  watercolor, oil painting, realistic and 3D Cat styles and a gallery were
  added.)
- Planted feet stay anchored to the desktop through start, run and stop.
- Small sizes are drawn bolder.
- A visible companion that a fast reversal brings up to 10 DIP inside the
  cursor gap steps aside instead of being hidden for a moment.

## Architecture

- Extend the existing companion-style enum and strict settings/frame
  validators; unknown styles remain rejected and older settings default to
  Cat.
- Add a small, pure companion-art module containing original inline SVG
  geometry and deterministic idle/walk/run poses for the ten candidates.
- Reuse the current overlay bounds, cursor pursuit, size, opacity, and facing.
  At rest, grounded companions barely move while the ghost, jellyfish, and
  hummingbird keep floating; while moving, animate body/appendage poses using
  the existing motion phase; Reduced Motion selects the exact rest pose.
- Keep the area under the `A` / `한` label free of artwork details so the label
  stays readable in the overlay and tray icon.
- Keep all rendering offline and same-origin. Do not add a native runtime,
  image download, external asset, permission, or dependency.
- Extend the existing settings and tray selection paths, including the
  current icon synchronization contract, without changing Cat/Copilot
  behavior.

## Errors and compatibility

- Preserve the Cat default for new installs, missing values, and invalid legacy
  settings.
- Validate all candidate names through the same exact allowlists used by
  settings and renderer IPC.
- Clamp or derive all animation values from finite bounded inputs; never
  produce non-finite SVG coordinates.
- Preserve Cat-only behavior and tests unless it is directly required to
  branch on the new companion style.

## Verification

- Test the ten supported styles and reject an unknown style in settings and
  render-frame contracts.
- Test that each candidate resolves to valid, distinct inline geometry and
  deterministic rest/moving poses.
- Test Settings selection, tray menu selection, tray icon synchronization,
  renderer selection, and Reduced Motion behavior.
- Run the repository's type check and focused tests, then the full test suite
  and build if the focused checks pass.
