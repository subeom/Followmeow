# Followmeow Tray Options Design

**Status:** Approved for implementation in the current coding session
**Target:** macOS and Windows, existing Electron tray-only architecture
**Required behavior:** Keep `Show over full screen` on macOS and keep it enabled by default

## Goal

Add useful Followmeow appearance and positioning controls without new
permissions, network access, or native runtime dependencies. The v0.3 release
adds a dedicated secure settings window alongside tray presets.

## Chosen approach

Extend the existing tray/settings path with three radio submenus:

1. `Cat size`: `50%`, `75%`, `100%`, `125%`, `150%`.
2. `Opacity`: `50%`, `75%`, `90%`, `100%`.
3. `Cursor distance`: `Close (24)`, `Normal (34)`, `Far (48)` in DIP.
4. `Cursor position`: `Auto trail`, `Top left`, `Top right`, `Bottom left`,
   `Bottom right`.

`Show over full screen` remains a top-level macOS checkbox with a `true`
default on macOS. It remains omitted on Windows. The existing torso label,
follow speed, reduced motion, launch-at-login, About, and Quit entries remain
unchanged.

## Alternatives considered

### Minimal appearance controls

Add only Cat size and Opacity.

This is smaller, but it leaves no direct way to tune the common usability
problem of the cat being too close to or too far from the cursor. Cursor
distance is a simple setting already supported by the pure geometry layer, so
omitting it would preserve an avoidable limitation.

### Dedicated settings window

Add one persistent settings window with sliders and previews.

The v0.3 release selects this option with a single reusable window, a narrow
validated snapshot/patch preload, strict navigation/permission denial, and no
new privilege. The tray remains the fast path.

### Tray presets

Use the existing native tray with strict preset radio values.

This is combined with the settings window to preserve the current UI, local
settings model, fail-closed validation, and low-friction click flow. Presets
are easier to validate, persist, and test than arbitrary slider values.

## Data model

Extend `AppSettings` with:

| Key | Allowed values | Default |
|---|---|---:|
| `catSizePercent` | `50`, `75`, `100`, `125`, `150` | `75` |
| `opacityPercent` | `50`, `75`, `90`, `100` | `100` |
| `cursorGapDip` | `24`, `34`, `48` | `34` |
| `cursorPlacement` | `auto`, `topLeft`, `topRight`, `bottomLeft`, `bottomRight` | `auto` |

Missing, malformed, or unsupported values fall back independently to their
defaults. Unknown keys remain rejected with the existing warning behavior.
Settings writes remain atomic and the tray only reflects a successfully saved
snapshot.

## Geometry and overlay behavior

The Cat's base logical artwork remains 144 x 96 DIP. The controller derives
the actual overlay size from `catSizePercent`:

```text
overlay width  = round(144 * catSizePercent / 100)
overlay height = round(96  * catSizePercent / 100)
```

The effective size flows through:

1. desired follower position;
2. display clamping;
3. cursor collision avoidance;
4. render-frame bounds;
5. `BrowserWindow.setBounds`;
6. renderer canvas dimensions.

Changing size never lets the complete window cover the cursor. On a display
too small for the selected window, Followmeow continues to hide rather than
resize or overlap the cursor.

Cursor distance changes the existing leader-to-cursor gap. It does not alter
motion thresholds, speed, or the turn/facing model.

Opacity is presentation-only. It flows through validated `RenderFrame` data
and becomes a CSS opacity variable on the single existing canvas. Click-through
and transparent-window behavior do not change.

## Full-screen behavior

`Show over full screen` remains:

- visible on macOS;
- checked by default on macOS;
- persisted as `showOverFullScreen`;
- omitted from the Windows tray;
- applied through
  `setVisibleOnAllWorkspaces(enabled, { visibleOnFullScreen: enabled })`.

The new option work must not move, bypass, or weaken this existing call. macOS
full-screen behavior remains a real native smoke item because unit tests
cannot prove macOS Space/window-layer behavior.

## Privacy and security

No new OS queries, permissions, IPC channels, external processes, network
requests, or renderer privileges are added. The renderer receives only strict
render values: visibility, bounds, motion, glyph, size, and opacity. It still
has no ability to mutate settings or privileged behavior.

## Error handling

Invalid preset values are rejected by `decodeSettings`, independently of all
other valid keys. Failed saves retain the previous tray checkmark and previous
runtime values. Invalid frame dimensions or opacity are rejected before IPC.
Geometry remains fail-closed when a selected size does not fit safely on the
active display.

## Testing

Add focused coverage for:

- defaults and strict validation of all three new keys;
- tray menu labels, radio values, and stable order;
- serialized lifecycle updates and full-screen call preservation;
- 50%, 75%, 100%, 125%, and 150% geometry at display edges and corners;
- all cursor distances without cursor overlap;
- dynamic controller frame dimensions and opacity;
- runtime renderer canvas width, height, and opacity;
- overlay `setBounds` response to size changes;
- `Show over full screen` remains checked/enabled by default on macOS and
  absent on Windows.

Run `npm run check`, `npm test`, `npm run build`, and
`npm run test:runtime:clean`. No package/release/install step is part of this
request.
