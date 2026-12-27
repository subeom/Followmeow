# Followmeow

Followmeow is a tray-only cursor companion for macOS 13+ and Windows 11. It
supports x64 and arm64, follows the cursor across displays, stays transparent
and click-through, and renders the Cat synchronized from Deskflow v2.0.32.
On macOS, it appears in the menu bar, not the Dock or app switcher.
The Cat is implemented as local TypeScript state plus an inline SVG; no
Deskflow native runtime or external artwork is loaded. The Release app icon
uses an original 1024 x 1024 metaphysical cat/orbit composition; source and
license provenance are preserved under `artwork/icon/`.

![Followmeow live cursor following, IME switch, and clipboard comedy demo](docs/media/followmeow-cursor-demo.gif)

### 2026 Copilot companion mode (`Thinking` / `Planning` / `Retrieval` + center `한`/`A`)

![Followmeow 2026 Copilot companion mode demo](docs/media/followmeow-copilot-demo.gif)

### Live menu bar Cat turn & pose morph

![Followmeow live menu bar 12-frame geometric turn and pose morph animation](docs/media/followmeow-menubar-turn.gif)

### Coat colors, clipboard comedy, and Settings

![Followmeow 9 Cat coat colors and clipboard comedy props](docs/media/followmeow-features-showcase.png)

<p align="center">
  <img src="docs/media/followmeow-settings.png" alt="Followmeow Settings window" width="380" />
</p>

## Torso language label

The cat shows `A` or `한` from a read-only operating-system layout/IME provider
by default. Automatic classification reads only a macOS layout identifier or a
Windows layout language ID plus the IME-open state. The tray provides explicit
Automatic, Hidden, `A`, and `한` modes. Unknown, malformed, timed-out, or stale
automatic output hides the glyph. Manual mode always overrides it.

Followmeow does not read text fields, key events, keycodes, clipboard data,
Accessibility values, or application content. It requires no Accessibility or
Screen Recording permission and makes no network request.

## Controls

The menu bar / system tray icon renders the live Deskflow Cat artwork at `@1x`
and `@2x` DPI inside a unified ground-anchored frame, mirroring pose (idle,
walk, run, lookback), facing direction, coat color, `A` / `한` torso glyph, and
clipboard props/parcels, with 160 ms motion-blip debouncing, 12-frame (360 ms)
geometric direction turns, and 10-frame (320 ms) pose morphs. Use the tray icon to:

- enable or disable the cat;
- switch Companion style (`Cat (Deskflow)` or `Copilot (2026)` with official Thinking/Planning/Retrieval gestures, playful walk/run choreography, center `한`/`A`, and synced menu bar icon);
- choose automatic or manual torso labeling;
- choose follow speed;
- choose Cat size (50%, 75%, 100%, 125%, or 150%; default 50%);
- choose Cat color (Auto 한/A, Snow White, Cheese Ginger, Russian Blue, Cream Latte, Sakura Peach, Lavender Mist, Sage Mint, or Midnight Black);
- choose opacity (50%, 75%, 90%, or 100%);
- choose cursor distance (Close, Normal, or Far);
- choose cursor position (Auto trail or one of four corners);
- toggle Clipboard comedy (humorous trophy props and overloaded parcel squish);
- reduce motion;
- control full-screen visibility on macOS only;
- enable launch at login;
- open the packaged notices;
- open `Settings…` for all placement/appearance controls;
- quit.

`Show over full screen` is available on macOS and enabled by default. Cat size
changes the complete overlay bounds, so the cat continues to stay within the
active display and never overlaps the cursor. Opacity affects only the
rendered cat canvas.

`Auto trail` keeps the natural spring-follow behavior and subtle motion lean.
Fixed quadrant modes place the cat above or below the cursor on the selected
side without overlap. The settings window exposes all appearance, placement,
reduced-motion, full-screen, and launch-at-login controls.

## Cat motion

The v0.4 Cat uses Deskflow v2.0.32 rear-facing seated idle artwork and an exact
bounded pursuit model: 120 pt/s Walk, 720 pt/s Run, 8 ms substeps, 180 ms Idle
settle, 280 ms facing transition, and bounded cursor lean. Cursor distance uses
Close 4 DIP, Normal 7 DIP, and Far 10 DIP.

The Cat keeps its 6.2-second lookback/tail cycle, reversible 320 ms pose
transition, and 300 ms source-change startle. Latin and Korean body colors
remain distinct. `A` and `한` are clipped SVG text inside the Cat silhouette
and 8 x 7 language target; the glyph stays upright while the body mirrors and
leans. At 50% the complete overlay is 33 x 31 DIP with Deskflow's 1.1 source
scale.

Reduced Motion selects exact endpoints and disables lookback, tail, transition
micro motion, startle, and halo. Settled idle rendering uses the 75 ms
low-duty cadence; static Reduced Motion still deduplicates repeated ticks.

## Development

```bash
npm ci
npm run check
npm test
npm run build
npm run test:runtime
npm run test:runtime:clean
npm start
```

`npm run test:runtime` validates the existing build. Use
`npm run test:runtime:clean` when starting from a clean clone.

Package and verify one architecture:

```bash
npm run package:mac:x64
npm run verify:mac:x64
```

Equivalent `mac:arm64`, `win:x64`, and `win:arm64` scripts create and inspect
the other native targets. Architecture verifiers read the Mach-O or PE header
instead of trusting a target string.

Packaged Electron locales are limited to English and Korean. This keeps English
and Korean application/runtime text available while removing unrelated locale
payload.

## Attribution and license

Followmeow is GPL-2.0-only. It is not part of Deskflow and does not copy the
Deskflow application. The Cat data is synchronized from Deskflow commit
`6755739860769c57861d2ac964dff03d340056d4` (tag v2.0.32). See `NOTICE`,
`THIRD_PARTY_NOTICES.md`, `artwork/source/deskflow-v2.0.32/`, and `PRIVACY.md`
for source, license, and privacy details.
