# Followmeow 0.8.3

## White long-haired cats, a supple tail and coat colour by language

0.8.2 was only a local build and was never released; its changes are part of
this release.

- The Realistic and 3D Cat styles are now a white long-haired Maine Coon: a
  brushed, matte coat of strands rooted all over the skin, with a ruff, belly
  fringe, britches and a plume tail. The hair tips trail when the Cat speeds
  off and settle when it brakes.
- On Auto colour both long-haired cats and the tray icon are white for `한` and
  blue-grey for `A`, fading between them; their eyes stay blue. A chosen coat
  colour still applies to the Realistic Cat.
- Blue almond eyes set into the face, with lids that blink and half close,
  proportioned from photographs of blue-eyed white cats; a brow, nose bridge,
  whisker pads and chin on the 3D Cat; short fur over the face that grows from
  the muzzle into the ruff, and fur on the ears.
- Every Cat, the classic one included, has a supple tail carried with a curled
  tip instead of a stiff one: it trails when the Cat speeds up, swings on past
  when it stops, lags through turns and tilts, sways at rest and wraps round
  when it sits.
- The long-haired cats' menu bar and tray icons get a thin grey rim so they
  show on light menu bars.

The 3D Cat is a modified copy of
[“Cat named Maggie” by ChamberSu1996](https://sketchfab.com/3d-models/cat-named-maggie-7a078f6d97c748e3b19a042d71e2f012),
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The
Realistic and 3D Cat styles need WebGL2.

Known limits:

- The long coat uses more GPU than 0.8.1's cats: at 75% size on an Apple silicon
  Mac a frame of the Realistic Cat takes about 1.2 ms of GPU time (0.1 ms in
  0.8.1) and of the 3D Cat about 0.6 ms (0.2 ms).
- At 75% size and below the faces are small, so the face fur and eyes are hard
  to make out.
- The 3D Cat stays white when a coat colour is chosen.
- As in 0.8.1, companions trail a fast drag a little, a cursor swept straight
  through one can hide it for an instant, the letter is small at 50% size (the
  3D Cat hides it for an instant head-on) and the classic Cat's paws glide a
  little.

## Preview & Animations

### New: long-haired cats, white for `한` and blue-grey for `A`

![The long-haired 3D and Realistic cats running, braking and sitting, white for 한 and blue-grey for A](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-longhair-demo.gif)

3D Cat: “Cat named Maggie” by ChamberSu1996, CC BY 4.0, modified.

### Speed, braking and tilt

![Followmeow 0.8.3 speed, braking and tilt for the Classic Cat, 3D Cat, dragon and ghost](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-motion-demo.gif)

### The Cat in every style

![Followmeow Cat walking in Classic, anime, clay, sci-fi, watercolor, oil, realistic and 3D styles](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-styles-demo.gif)

### Companion gallery

<p align="center">
  <img src="https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-gallery.png" alt="Followmeow companion gallery with every look" width="600" />
</p>

### 2026 Copilot Companion Mode (`Thinking` / `Planning` / `Retrieval` + Center `한`/`A`)

![Followmeow 2026 Copilot companion mode demo](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-copilot-demo.gif)

### Cat Companion: Live cursor following, `한`/`A` startle, and clipboard comedy

![Followmeow live cursor following, IME switch, and clipboard comedy demo](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-cursor-demo.gif)

### Menu bar Cat: 12-frame geometric turn & pose morph (Dark & Light)

![Followmeow v0.6.5 menu bar 12-frame geometric turn and pose morph animation](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-menubar-turn.gif)

### 9 Cat coat colors & Clipboard comedy props

![Followmeow 9 Cat coat colors and clipboard comedy props](https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-features-showcase.png)

### Settings window

<p align="center">
  <img src="https://raw.githubusercontent.com/subeom/Followmeow/main/docs/media/followmeow-settings.png" alt="Followmeow Settings window" width="380" />
</p>

## 0.8.1 Natural movement and a fuller 3D Cat

- Companions gather speed from rest instead of jumping to full speed: half speed
  in about 0.2 s and full running speed in about 0.3 s, then they brake into a
  stop over about half a second. The walk, gallop and sit follow the actual
  speed. The times are the same at every follow speed.
- Moving diagonally, up or down, every companion tips toward its travel and
  levels out as it slows: up to 32° for the cats, further for birds and
  swimmers, a few degrees for robots and penguins; ghosts and jellyfish lean
  into sideways travel. The `한`/`A` letter stays inside the body while tipped.
- Turn round only for sideways movement that lasts, so a detour around the
  cursor no longer spins a companion round and back.
- Give the 3D Cat natural proportions: a fuller body and legs, a larger head and
  a shorter tail carried lower.

The 3D Cat is a modified copy of
[“Cat named Maggie” by ChamberSu1996](https://sketchfab.com/3d-models/cat-named-maggie-7a078f6d97c748e3b19a042d71e2f012),
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The
Realistic and 3D Cat styles need WebGL2.

Known limits:

- Companions now speed up and brake, so they trail a fast drag a little: at 100%
  follow speed about 50 px behind a steady 400 px/s drag and 125 px behind
  700 px/s, and a sudden 600 px jump takes about half a second longer to finish.
- A cursor swept straight through a companion can hide it for an instant,
  slightly more often than before. The cursor clearance rules are unchanged.
- At 50% size the letter is small on the small Realistic animals and the 3D Cat,
  and the 3D Cat hides it for an instant when it faces you head-on.
- The classic Cat's drawn paws still glide a little.
- The 3D Cat's coat does not follow the coat colour setting.

## 0.8.0 Ten new companions, seven animation styles and a gallery

- Add ten original animated companions beside the Cat and Copilot: Fox, Bunny,
  Penguin, Owl, Dragon, Robot, Ghost, Jellyfish, Axolotl and Hummingbird.
- Draw the Cat and the new companions in **Anime / Manga**, **Claymation**,
  **Sci-Fi Hologram**, **Watercolor**, **Oil Painting** or **Realistic** style,
  and the Cat also as a textured **3D Cat**. Jointed gaits with planted feet,
  three-quarter and front turns, easing, blinks and sitting replace rigid
  sliding sprites.
- Keep the **Classic Cat** as the default, with a redrawn walk and gallop on a
  jointed skeleton. A saved choice is kept.
- Add a **Gallery…** tray entry with a thumbnail of every look: one click
  applies it, arrow keys move between tiles, and nothing moves under Reduce
  motion.
- Play short clipboard comedy routines on a new copy (hiding in a box, a fish
  bonk, a returning paper plane, a paw-print photocopy, keyboard mashing or a
  sneeze). Nothing copied is ever shown.
- Keep the `한`/`A` letter inside each companion's torso in every look, in the
  overlay and the menu bar icon; it shrinks where the body is narrow.
- Let a visible companion step aside from a fast cursor reversal instead of
  disappearing for a moment.

## 0.7.1 macOS menu bar only

- Hide Followmeow from the macOS Dock and app switcher with `LSUIElement`,
  keeping the live companion and controls available from the menu bar.

## 0.7.0 2026 Microsoft Copilot companion option

- Add a selectable **Companion** option (`Cat (Deskflow)` or `Copilot (2026)`)
  in both the tray menu and Settings window (`companionStyle` in `settings.json`,
  defaulting to `cat` for seamless upgrades).
- Render the redesigned 2026 two-squircle Microsoft Copilot mark as pure local
  inline SVG using true real-time geometric XOR masks (Blue-Teal-Lime &
  Violet-Rose-Peach gradients) with crisp upright `한` / `A` typography centered
  inside the open negative-space window (with adaptive contrast halo for both
  dark and light desktops).
- Play authentic 2026 Copilot idle working gestures (`Thinking` hollow-ring
  nesting, `Planning` 2-square orbit, and `Retrieval` split-and-snap) alongside
  playful cursor-following choreography: bouncy `Walk` tandem leapfrog hops,
  aerodynamic `Run` split-stream sprints, smooth orbital direction turns,
  `한`/`A` spark-bloom bursts, and full clipboard prop/parcel weight comedy.
- Synchronize the live Retina `@1x`/`@2x` menu bar / system tray icon to full-color
  2026 Copilot XOR rendering with centered `한`/`A`, orbital turn animation, and
  instant reduced-motion static fallback (zero extra idle CPU).

## 0.6.5 Geometric turn and pose-morph animation for the menu bar Cat

- Replace flat RGBA crossfades during left/right menu bar direction turns with
  12-frame (360 ms) geometric turn-through-center animation: walking/running
  poses smoothly gather into a centered upright turning silhouette (with
  screen-space head turn and solid upright `한`/`A` glyph) before stepping out
  toward the new direction, and seated turns smoothly sweep the tail behind the
  body.
- Upgrade `idle <-> walk/run` and idle look-back transitions in the menu bar to
  10-frame (320 ms) solid geometric morphs matching Deskflow's pose-transition
  cadence, with per-subpath union fill (no opposite-winding holes), consistent
  outer-stroke paint order (no start/end brightness flash on dark or light menu
  bars), continuous clipboard squish/headroom transitions, and uniform 0.45
  opacity on the disabled icon.
- Cache intermediate geometric transition frames (bounded at 160 frames) so
  repeated turns reuse cached `NativeImage` frames with negligible CPU, while
  gracefully unwinding mid-turn reversals and early interruptions without
  getting stuck on stale frames.

## 0.6.4 Smooth live menu bar Cat transitions

- Restore live menu bar Cat pose, facing direction, and idle lookback mirroring
  alongside coat color, `한`/`A` glyph, and clipboard props/parcels.
- Unify camera scale and paw ground alignment across all poses (`idleNeutral`,
  `walkReach`, `runAir`, left/right, heavy parcels) so pose and direction
  changes never zoom or jump vertically.
- Add a 160 ms motion dwell filter to suppress fleeting cursor-nudge flickers
  and 8-step 260 ms premultiplied RGBA crossfades for silky transitions
  (intentional `한`/`A`, color, and clipboard changes crossfade immediately;
  Reduced Motion snaps cleanly with zero timers).

## 0.6.3 Calm, smooth menu bar icon transitions

- Keep the menu bar / system tray Cat calmly seated (`idleNeutral`) without
  walk/run pose jumps, left/right direction flips, 6.2 s lookback twitches, or
  transient hide flickers in peripheral vision.
- Lock the seated tray Cat to a fixed camera frame so the body size and paw
  baseline never jump or shrink when `한`/`A`, coat colors, or clipboard
  props/parcels change.
- Smoothly crossfade tray icon state changes over 220 ms using premultiplied
  RGBA blending (6 smoothstep steps, zero CPU once settled, instant snap under
  Reduced Motion).

## 0.6.2 Shortest-path cursor avoidance and reliable macOS launch at login

- Replace the horizontal grid scan in `planCursorAvoidanceRoute` with an exact
  obstacle-perimeter visibility graph (1- or 2-corner shortest paths strictly
  hugging the cursor clearance box). Fixes occasional bugs where the Cat
  detoured past the cursor to the monitor edge (`x = 7` / `maxX`) or spiked
  vertically before returning.
- Fix macOS `Launch at login` for unsigned/ad-hoc builds by managing a
  user-scoped `~/Library/LaunchAgents/com.subeom.Followmeow.plist` atomically
  on packaged macOS apps and ad-hoc signing the packaged macOS bundle with
  `--identifier com.subeom.Followmeow` in `afterPack`.

## 0.6.1 Persistent overloaded clipboard comedy

- Keep `medium` and `heavy` overloaded clipboard gags (furoshiki bundle,
  2-tier parcel tower, sweat drop, pancake squish, and plodding speed cap)
  sustained continuously for as long as the overloaded payload remains in the
  clipboard, including immediate sync when already present at launch.
- Settle parcel wobble to zero while stationary in `idle` (zero extra idle CPU
  frames during long clipboard holds) and sway parcels with footsteps while
  walking.
- Smoothly relieve squish and set down parcels over 500 ms when the clipboard is
  replaced by a light item or cleared.

## 0.6.0 Humorous clipboard props and overloaded Cat weight comedy

- Combine **#1 Trophy Props** and **#2 Overloaded Weight Comedy** on new
  clipboard copies (`Cmd+C` / `Ctrl+C`) without ever displaying speech bubbles or
  raw clipboard text/images:
  - **URLs (`link`)**: carries an origami paper airplane in its mouth.
  - **Images (`fish`)**: chomps a plump blue fish in its mouth.
  - **Code / JSON (`code`)**: wears horn-rimmed nerd glasses.
  - **Passwords / tokens / concealed formats (`secret`)**: wears jet-black
    sunglasses with a zipped mouth (concealed password-manager formats skip
    `readText()` entirely).
  - **Plain text (`scroll`)**: carries a rolled ribbon scroll in its mouth.
- Scale physical weight comedy by copy size (`light`, `medium`, `heavy` for
  2,000+ chars or large screenshots): adds a furoshiki bundle (`보따리`) or
  wobbling 2-tier cardboard parcel tower + sweat drop (`💧`), paw-anchored
  pancake squish, and plodding `0.52x` walk-capped waddle for 12 seconds.
- Sync active props and parcels to the live `@1x`/`@2x` Retina menu bar / system
  tray icon, and add a `Clipboard comedy` toggle in both Tray and Settings.

## 0.5.0 Live macOS & Windows 한/영 detection and Cat color presets

- Fix macOS automatic `한` / `A` detection by reading live
  `AppleSelectedInputSources` (`Input Mode` / `KeyboardLayout Name`) with Carbon
  `TISCopyCurrentKeyboardInputSource` fallback and instant distributed
  notification streaming (`< 10 ms`), replacing the static
  `AppleCurrentKeyboardLayoutInputSourceID` key.
- Fix Windows 10/11 automatic `한` / `A` detection by querying the focused child
  window via `GetGUIThreadInfo` (`hwndFocus`) and checking both
  `IMC_GETOPENSTATUS` and `IMC_GETCONVERSIONMODE` (`IME_CMODE_NATIVE`) with
  `SendMessageTimeoutW` in a persistent `-Watch` stream (`< 80 ms`, zero process
  respawn lag, graceful transient Alt-Tab handling).
- Add 9 selectable Cat coat colors (`Auto (한/A)`, `Snow White`,
  `Cheese Ginger`, `Russian Blue`, `Cream Latte`, `Sakura Peach`,
  `Lavender Mist`, `Sage Mint`, and contrast-aware `Midnight Black`) across the
  desktop overlay, live Retina menu bar / system tray icon, Tray menu, and
  Settings window.
- Calm `Auto trail` motion to match Deskflow's steady feel: add a cursor-anchor
  micro-jitter deadzone, lock horizontal side across vertical movement to
  prevent 47 DIP left-right snapping, keep settled idle stillness on small
  trackpad nudges without blink-out detours, preserve gait phase across
  `walk`/`run`, and use canonical non-strobing menu bar poses.

## 0.4.5 Torso glyph containment and live Cat tray icon

- Render intermediate 320 ms moving-to-idle pose transitions as a solid opaque
  Deskflow body union with outer silhouette border only, eliminating ghosting
  and internal bridge strokes.
- Keep `A` and `한` glyph centers locked to rendered torso deformations (startle
  recoil/lift and transition endpoints), apply Semibold optical baseline
  centering, and fit glyph ink strictly inside the rendered torso interior
  across all poses, leans, turns, and transitions.
- Replace the static menu bar / system tray icon with crisp `@1x` and `@2x`
  Retina Deskflow Cat icons cached and synchronized live to the active pose,
  facing direction, source body tint, and `A` / `한` torso glyph.

## 0.4.3 Deskflow motion and glyph parity

- Replace spring/arc/tilt state with Deskflow's exact 8 ms bounded pursuit:
  120 pt/s Walk, 720 pt/s Run, 48/12 Run gates, 260 pt/s target-speed gate,
  0.25 pt reach threshold, and 180 ms Idle settle.
- Port the 280 ms facing compression and 10 rad/s Cat cursor lean.
- Render `A` and `한` as clipped SVG text with exact Deskflow point/min sizes
  and timer-free previous/current opacity crossfade.
- Use 66 x 62 base overlay so 50% is exactly 33 x 31, with 1.1 source scale.
- Migrate legacy cursor gaps 24/34/48 to canonical Close/Normal/Far 4/7/10.

## 0.4.2 live regression fixes

- Convert Deskflow's Y-up Cat coordinates to SVG Y-down only at final path
  serialization, including the mapped tilt and halo pivot.
- Convert Electron cursor heading Y-down into Deskflow/AppKit heading Y-up.
- Remove direction-reversal follower resets. A 320 ms pure turn arc follows a
  safe vertical corridor; unsafe cursor-overlap cases hide instead of
  teleporting.
- Change the new-install default Cat size to 50% while preserving explicit saved
  50/75/100/125/150% values.

## 0.4.1 Continuity fixes

- Preserve the exact active idle lookback and five-tail-motion frame while a
  Cat leaves idle or reverses through a 320 ms transition.
- Preserve the outgoing moving gait and phase through transition reversal.
- Continue body-color crossfades from the exact currently rendered RGB, including
  hidden glyph intervals.
- Apply application-level Reduced Motion to the Cat, glyph timers, and CSS
  before renderer deduplication.
- Package and ASAR-verify the exact Deskflow v2.0.32 source notice and manifest
  for every architecture.

## 0.4.0 Cat visual synchronization

- Cat runtime vectors synchronized to Deskflow tag v2.0.32, commit
  `6755739860769c57861d2ac964dff03d340056d4`.
- New rear-facing seated idle artwork with rounded paths.
- 6.2-second lookback/tail cycle and deterministic idle tail motion.
- Reversible 320 ms moving-to-idle transition with nine micro motions and 14
  exact review samples.
- 300 ms source-change startle with restrained recoil, dorsal lift, and halo.
- Latin muted blue-gray and Korean off-white body colors.
- Upright, contained `A`/`한` glyph through every facing, transition, startle,
  placement, and Cat size.

## Runtime and safety

- Cat art renders as local inline SVG from TypeScript data. No external SVG,
  native addon, network request, eval, or renderer `innerHTML` is used.
- Existing 50-150% size, 50% default, five cursor placements, spring/tilt
  behavior, full-screen setting, privacy, and secure Settings window remain.
- Reduced Motion selects exact endpoints and disables idle motion, transition
  micro motion, startle, and halo.
- Normal idle Cat animation is bounded to a 75 ms visual cadence. Static
  Reduced Motion preserves the 36,000-tick one-frame/no-extra-step result.

## Distribution

Release targets:

- macOS x64 zip
- macOS arm64 zip
- Windows x64 zip and installer
- Windows arm64 zip and installer

The application has no developer signature. The macOS builds are only ad-hoc
signed and are not notarized, so macOS may block the first launch until it is
allowed under System Settings → Privacy & Security. The Windows builds are
unsigned, so SmartScreen may warn. Cross-packaged targets provide architecture
and packaging evidence, not physical-runtime proof on unavailable hardware.

Not tested for 0.8.3: the Windows builds have not been run at all (CI builds them
and checks their architecture, and its tests run the code without launching the
app), so neither have the WebGL2 styles, the long coat or Korean IME detection
there; the macOS x64 app has not been run on an Intel Mac, and the long coat has
not been tried on Intel graphics. The macOS arm64 build was checked on Apple
silicon.
