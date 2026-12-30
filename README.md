# Followmeow

Followmeow is a tray-only cursor companion for macOS 13+ and Windows 11. It
supports x64 and arm64, follows the cursor across displays, stays transparent
and click-through, and starts with the classic line-art Cat.
On macOS, it appears in the menu bar, not the Dock or app switcher.
The classic Cat is the default; its seated idle art is synchronized from
Deskflow v2.0.32 and its walk and gallop are Followmeow's own drawing. The Cat
and ten original companions can also be drawn by a local procedural rig in
anime/manga, claymation, sci-fi hologram, watercolor, oil painting or
realistic 3D styles, and the Cat as a textured 3D model; in the Realistic and
3D Cat styles it is a long-haired Maine Coon. Copilot has its own
art. No Deskflow native runtime is loaded, and the only third-party artwork is
the 3D Cat's CC BY 4.0 model. The Release app icon uses an original 1024 x 1024
metaphysical cat/orbit composition; source and license provenance are preserved
under `artwork/icon/`.

![Followmeow live cursor following, IME switch, and clipboard comedy demo](docs/media/followmeow-cursor-demo.gif)

### Speed, braking and tilt

![Followmeow speed, braking and tilt for the Classic Cat, 3D Cat, dragon and ghost](docs/media/followmeow-motion-demo.gif)

### The Cat in every style

![Followmeow Cat walking in Classic, anime, clay, sci-fi, watercolor, oil, realistic and 3D styles](docs/media/followmeow-styles-demo.gif)

### Long-haired cats

The Realistic and 3D Cat styles are a white long-haired Maine Coon with blue
eyes and a plume tail. On Auto colour it is white for `한` and blue-grey for
`A`.

![The long-haired 3D and Realistic cats running, braking and sitting, white for 한 and blue-grey for A](docs/media/followmeow-longhair-demo.gif)

### Companion gallery

<p align="center">
  <img src="docs/media/followmeow-gallery.png" alt="Followmeow companion gallery with every look" width="600" />
</p>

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

In the overlay and the menu bar icon, every look keeps the letter inside its
torso, off the head, paws, tail, clipboard props and background
(`src/domain/label-fit.ts`). Upper legs, necks and folded wings count as torso.
The letter keeps its usual size where there is room and shrinks where there is
not: small Realistic animals and the 3D Cat get small letters, and a turn seen
head-on can hide it for an instant. Long hair is not torso: the letter keeps to
the body beneath it.

## Controls

The menu bar / system tray icon renders the selected companion at `@1x` and
`@2x` DPI. The classic Cat retains its unified ground-anchored frame and
lookback/turn/pose transitions; rigged companions reuse their overlay rig and
animation style, drawn flat at icon size, and a long-haired Realistic or 3D Cat
gets a thin grey rim so it shows on a light menu bar. Use the tray icon to:

- enable or disable the cat;
- open `Gallery…` to see every look as a thumbnail and click one to apply it: the classic Cat (default, first), Copilot, and every companion in every animation style. The current look is marked; hovered, focused and current tiles walk (still under Reduce motion); arrow keys move between tiles;
- switch Companion style: `Cat`, `Copilot (2026)`, Fox, Bunny, Penguin, Owl, Dragon, Robot, Ghost, Jellyfish, Axolotl, or Hummingbird; Cat remains the default;
- switch Animation style (every companion but Copilot): Classic Cat (default, Cat only), Anime / Manga, Claymation, Sci-Fi Hologram, Watercolor, Oil Painting, Realistic, or 3D Cat (Cat only). Other companions show Anime / Manga while Classic is selected, and Realistic while 3D Cat is selected;
- use `Copilot (2026)` with official Thinking/Planning/Retrieval gestures, playful walk/run choreography, center `한`/`A`, and a synced menu bar icon;
- choose automatic or manual torso labeling;
- choose follow speed;
- choose Cat size (50%, 75%, 100%, 125%, or 150%; default 50%);
- choose Cat color (Auto 한/A, Snow White, Cheese Ginger, Russian Blue, Cream Latte, Sakura Peach, Lavender Mist, Sage Mint, or Midnight Black). On Auto the long-haired Realistic and 3D Cats are white for 한 and blue-grey for A, fading between them; their eyes stay blue. With a chosen colour the Realistic Cat takes it and the 3D Cat stays white;
- choose opacity (50%, 75%, 90%, or 100%);
- choose cursor distance (Close, Normal, or Far);
- choose cursor position (Auto trail or one of four corners);
- toggle Clipboard comedy (humorous trophy props, overloaded parcel squish and short copy routines);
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

`Auto trail` follows behind the cursor's direction of travel.
Fixed quadrant modes place the cat above or below the cursor on the selected
side without overlap. The settings window exposes all appearance, placement,
reduced-motion, full-screen, and launch-at-login controls.

## Copy routines

While Clipboard comedy is on, a new copy also gets a two-second routine, in the
current animation style:

| Copy | Routine |
| --- | --- |
| Password-manager or secret-looking text | hides in a box and peeks out |
| Image | a fish drops on its head |
| Link | throws a paper plane that circles back into it, or photocopies itself |
| Code | hammers a keyboard, or photocopies itself |
| Other text | a paw-print photocopy, a paper plane, or a sneeze that scatters scraps |

One routine plays at a time, copies made meanwhile are not queued, and nothing
plays for what was already on the clipboard at launch. Routines stay inside the
companion's own window, which is kept clear of the cursor, and are off under
Reduce motion.

## Cat motion

Every companion follows the cursor with momentum, built on Deskflow v2.0.32's
pursuit limits: 120 pt/s Walk, 720 pt/s Run, the 48/12 Run gates and 8 ms
substeps. From rest it pushes off gently and reaches full running speed in
about 0.3 s; it brakes into a stop over about half a second, never harder than
a fixed rate, and jumps out of the way of a cursor heading into it. These times
do not change with the follow speed setting. Behind a steadily moving cursor it
trails by about 50 pt at 400 pt/s and 125 pt at 700 pt/s (at 100%). Moving
diagonally or vertically it tips toward its travel (cats up to 32°, birds and
swimmers further, robots and penguins a little, ghosts and jellyfish only
leaning into sideways travel) and levels out as it slows (`src/domain/pitch.ts`).
It turns round (280 ms) only for sideways movement that lasts. Cursor distance
uses Close 4 DIP, Normal 7 DIP, and Far 10 DIP. When a fast reversal grazes that
gap, a visible companion steps up to 10 DIP aside instead of hiding.

Every Cat carries its tail low behind with a curled tip, curving aside head-on;
it trails when the Cat speeds up, swings on past when it stops, lags through
turns and tipping, sways at rest and wraps round when sat
(`src/domain/tail-motion.ts`).

The classic Cat keeps Deskflow's rear-facing seated idle artwork, its
6.2-second lookback/tail cycle, reversible 320 ms pose transition, and 300 ms
source-change startle. Its walk and gallop are drawn from a jointed skeleton
(`src/domain/cat-gait.ts`): a lateral-sequence walk with curled paws, rolling
shoulders and hips at up to 2.4 cycles per second, and a
gallop with stretched and gathered suspension at up to 3.2, both slowing with
the Cat. Stopping sits the drawn Cat down before it turns away into the rear
view. The pursuit speed outruns what these short legs can cover, so planted
paws still glide a little. Latin and Korean body colors remain distinct. `A` and
`한` are SVG text fitted and clipped to the Cat's trunk, at most 8 x 7 units;
the glyph stays upright while the body mirrors and tips. At 50% the complete
overlay is 33 x 31 DIP with Deskflow's 1.1 source scale. The rigged Cat keeps
the 한/A coat colour (the long-haired Realistic and 3D Cats show it as a solid
white or blue-grey coat), the startle and the clipboard props, and sits down when
it rests.

Reduced Motion selects exact endpoints and disables lookback, tail, transition
micro motion, startle, and halo. Rigged companions also settle into a fixed
rest pose with no animation loop. Settled idle rendering uses the 75 ms
low-duty cadence; static Reduced Motion still deduplicates repeated ticks.

## Companion animation

The rigged Cat and the ten companions are original procedural rigs drawn on a
canvas in the overlay, with no sprite sheets, images or third-party artwork
(only the 3D Cat below uses a third-party model):

- `src/domain/companion-motion.ts` keeps the performance state: gait phase,
  eased idle/walk/run weights, squash, lean and follow-through springs, blinks,
  glances and turns. A planted foot is anchored to the desktop: it moves back
  exactly as far as the window moves, and lifts when the gait says so or the
  leg cannot reach. At run speed the feet touch only briefly.
- `src/domain/companion-species.ts` builds each animal's side pose and gait
  (cat walk, gallop and sit with rolling shoulders and a nodding head, fox walk
  and gallop, bunny hop, penguin waddle and belly slide, owl and dragon flight,
  robot march, jellyfish pulse, axolotl swim, hummingbird hover).
- `src/domain/companion-turn.ts` projects three-quarter and front poses, so a
  turn shows the face instead of squashing the side pose.
- `src/domain/companion-paint.ts` turns one rig into styles that differ
  in shape, shading, effects and timing: clay (12 fps stop motion, soft
  lighting, thumbed surface), anime (ink line, cel shading, held key poses,
  effect marks) and sci-fi (faceted hologram armor, visor eyes, thrusters,
  servo easing). `src/domain/paint-watercolor.ts` paints washes on paper with
  wandering, bleeding edges and a jelly wobble that leaves the paws planted;
  `src/domain/paint-oil.ts` paints a heavy contour and thick strokes that
  follow each form and travel with it, under one light and a canvas weave, with
  weightier motion. Small sizes get bolder lines, larger eyes and a larger label.
- The realistic style models each animal in 3D (`src/domain/photo-cat.ts`,
  `photo-mammals.ts`, `photo-birds.ts` and `photo-creatures.ts`, built from
  `photo-kit.ts`) posed by the same rig, so feet stay planted and turns are
  real 3D turns. `src/renderer/photo-renderer.ts` ray marches the model in
  WebGL2 with fur, feathers, scales, brushed metal or translucent gel, glassy
  eyes, soft shadows and fuzzy outlines. The Cat is a long-haired Maine Coon
  with blue eyes set into its face: a brushed-out coat of strands rooted on its
  shapes (`photo-strands.ts`, `src/renderer/photo-strand-pass.ts`), short over
  the muzzle and face and soft inside the ears, takes the coat's colour and
  markings, so on Auto it shows the language and otherwise follows the chosen
  coat colour. No textures or external assets; where WebGL2 is unavailable the
  anime rig is drawn instead. It is a real-time rendering, not a photograph.
- The 3D Cat style (Cat only) draws a rigged, textured model:
  "Cat named Maggie" by ChamberSu1996 (CC BY 4.0, see
  `artwork/source/maggie-cat/`). `src/domain/model-cat-pose.ts` poses its
  skeleton from the same rig (the artist's walk, a procedural gallop, sit and
  paw-washing) and `src/renderer/model-cat-renderer.ts` draws it as a long-haired
  Maine Coon in WebGL2: 20,000 strands rooted on the skin
  (`model-cat-strands.ts`), brushed out into airy locks that are longest on the
  ruff, belly, britches and plume, with soft tips, and about 10,000 short ones
  over the face, growing from the muzzle outward, with soft hair in and on the
  ears. Its face has a brow, nose bridge, whisker pads and chin, and almond blue
  eyes in smooth sockets, proportioned like a white long-haired cat's, whose
  lids blink, squint and close (`cat-eyes.ts`); the nose and mouth are painted
  on the muzzle. Sitting, it wraps its plume round to the front paws. The ~1 MB
  asset is loaded only when the style is used; on Auto its coat is white for 한
  and blue-grey for A, and it stays white with a chosen colour.

In both long-haired styles the hair tips trail when the Cat speeds off, swing
past and settle when it brakes, follow turns, tilts and the tail, and stir
gently at rest (`src/domain/fur-motion.ts`). The strands are grown from fixed
seeds when the style first draws.

The renderer runs its own animation loop only while one of these companions is
visible; idle redraws are limited to about 25 per second.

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
`6755739860769c57861d2ac964dff03d340056d4` (tag v2.0.32). The 3D cat uses
"Cat named Maggie" by ChamberSu1996, licensed under CC BY 4.0 and modified.
See `NOTICE`, `THIRD_PARTY_NOTICES.md`, `artwork/source/deskflow-v2.0.32/`,
`artwork/source/maggie-cat/`, and `PRIVACY.md`
for source, license, and privacy details.
