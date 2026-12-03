# Followmeow Clipboard Comedy Design (v0.6.0)

## Goal

Express clipboard copy events (`Cmd+C` / `Ctrl+C`) exclusively through visual cat comedy—combining **#1 Trophy Props by Content Kind** and **#2 Overloaded Physical Weight & Squish by Payload Size**—without ever displaying speech bubbles, raw text, or copied images.

## Privacy and Security Boundaries

1. **Zero raw content persistence or IPC exposure:**
   - Only `src/main/clipboard-observer.ts` accesses Electron's `clipboard` module.
   - `src/domain/*`, `src/preload/*`, `src/renderer/*`, and `src/settings/*` never import `clipboard` and never receive copied strings, URLs, or image bytes.
   - IPC (`RenderFrame`) carries only bounded enum/numeric comedy metadata (`prop`, `weightTier`, `loadProgress`, `bounceProgress`).
2. **Concealed secret respect without reading text:**
   - Before calling `clipboard.readText()`, `ClipboardObserver` checks `clipboard.availableFormats()`.
   - If password-manager concealed/transient markers (`org.nspasteboard.ConcealedType`, `org.nspasteboard.TransientType`, `ExcludeClipboardContentFromMonitorProcessing`) are present, it classifies immediately as `prop: "secret"` (`weightTier: "light"`) without reading text.
3. **Startup baseline silence & user toggle:**
   - The initial clipboard state present when Followmeow starts (or when `clipboardReaction` is enabled) is recorded as a silent baseline fingerprint (`changeDigest`) without triggering an animation.
   - `AppSettings.clipboardReaction` (`boolean`, default `true`) allows disabling clipboard inspection completely from both the Tray menu (`Clipboard comedy`) and the Settings window; when `false`, the observer timer is stopped.

## Architecture & Components

### 1. Pure Domain Module (`src/domain/clipboard-comedy.ts`)

- **Prop classification (`ClipboardProp`):**
  - `"none"`: No active clipboard reaction.
  - `"secret"`: Concealed pasteboard format, JWT (`eyJ...`), API/token prefixes (`sk-`, `ghp_`, `github_pat_`, `glpat-`, `xoxb-`, `xoxp-`, `AKIA`, `Bearer `), PEM blocks (`-----BEGIN`), or single-line high-entropy secret tokens (`16..128` non-space chars mixing upper/lower/digits/symbols). Renders **Jet-Black Sunglasses + Zipped Mouth**.
  - `"fish"`: Copied image (`image/*` format with non-empty dimensions). Renders a **Plump Fish** held in the cat's mouth.
  - `"link"`: Single URL (`https://...`, `http://...`, `mailto:...`). Renders a **Paper Airplane** held in the cat's mouth.
  - `"code"`: JSON/XML/HTML/SQL/code snippet (balanced `{...}`/`[...]`, `import`/`export`/`function`/`const`/`class`/`def`/`SELECT `, `=>`, or multi-line indented/semicolon code). Renders **Horn-Rimmed Nerd Glasses + Tiny Wire/Chip** in the mouth.
  - `"scroll"`: Ordinary prose/numbers/text. Renders a **Rolled Scroll with Red Ribbon** in the cat's mouth.

- **Weight tiers (`ClipboardWeightTier`) & Physical Comedy:**
  - `"none"`: `speedFactor = 1.0`, `squish = 0`, no dorsal load.
  - `"light"` (`1..279` chars, secret, or image `< 250,000` px): `speedFactor = 1.0`, `squish = 0`, `260 ms` jaunty copy-pop bounce, #1 Trophy Prop only.
  - `"medium"` (`280..1,999` chars or image `250,000..1,499,999` px): `speedFactor = 0.78`, `squish = 0.45` (`scaleY = 0.90`, `scaleX = 1.08` anchored at paws), #1 Trophy Prop + **Tied Furoshiki Bundle (`보따리`)** on back/head.
  - `"heavy"` (`>= 2,000` chars or image `>= 1,500,000` px): `speedFactor = 0.52`, caps locomotion to plodding `"walk"` (too heavy to sprint!), `squish = 1.0` (`scaleY = 0.78`, `scaleX = 1.16` pancake squish anchored at paws), #1 Trophy Prop + **Double-Stacked Wobbling Parcel Crate Tower + Blue Sweat Drop (`💧`)**!

- **Timing & Reduced Motion (`CLIPBOARD_COMEDY_DURATION_MS = 12_000`):**
  - `0..220 ms`: Ease-out pop-in (`envelope` `0 -> 1`, `bounce` arc).
  - `220..10,800 ms`: Full active reaction (`envelope = 1`, subtle sweat/parcel bobbing quantized to 75 ms buckets during idle to preserve low idle CPU).
  - `10,800..12,000 ms`: Smooth relief ease-out (`envelope` `1 -> 0`) as the cat sets down the load and springs back to normal proportions.
  - Under `reducedMotion`: `squish = 0`, `bounce = 0`, `wobble = 0`, `speedFactor = 1.0`, while showing the clean static Trophy Prop and dorsal parcel for `12,000 ms`.

### 2. Main-Process Clipboard Observer (`src/main/clipboard-observer.ts`)

- Polls every `450 ms` only while `enabled && clipboardReaction` is active.
- Computes a compact non-reversible change key (format list + concealed flag + image dimensions or text length + fast 64-bit FNV-1a sample hash) and immediately drops local references to any read string.
- Emits `ClipboardEvent` (`{ prop, weightTier, observedAtMs }`) only when the change key differs from the baseline/previous key and is non-empty.

### 3. Controller, Renderer, Settings, and Tray Integration

- **`FollowController` (`src/main/follow-controller.ts`):**
  - Accepts `noteClipboardEvent(event)` and advances `ClipboardComedyState`.
  - Multiplies effective pursuit speed by `comedy.speedFactor` and forces `run -> walk` cap when `comedy.heavyWalkCap` is active (unless `initialize` or `reducedMotion`).
  - Emits validated `cat.clipboard` (`{ prop, weightTier, envelope, bounce, wobble }`) on `CatRenderFrame`.
- **Renderer (`src/renderer/view-model.ts`, `src/renderer/index.html`, `src/renderer/index.ts`, `src/renderer/index.css`):**
  - Applies paw-anchored vertical/horizontal pancake squish (`y_appkit = 3.2` baseline) to the cat silhouette before `fitGlyphsInsideTorso`, so `A` / `한` automatically refits inside the squished torso without ever escaping!
  - Computes anatomical SVG prop layers (`#cat-prop-back`, `#cat-prop-face`, `#cat-prop-accent`, `#cat-prop-sweat`) attached to the transformed head/muzzle/dorsal anchors so props follow facing direction, lean, lookback, and pose transitions seamlessly.
- **Live Menu Bar Icon (`src/main/tray-icon.ts`):**
  - Reflects active `prop` (`secret` sunglasses, `code` glasses, `fish`, `link`, `scroll`) and `heavy` parcel silhouette at `@1x`/`@2x` DPI, cached by discrete key.
- **Controls (`src/domain/settings.ts`, `src/main/tray.ts`, `src/settings/*`):**
  - Adds `clipboardReaction: boolean` (`default: true`), `"Clipboard comedy"` checkbox in Tray menu and Settings window.

## Testing Strategy

1. **Domain unit tests (`tests/domain/clipboard-comedy.test.ts`):** Verify classification across concealed formats, secrets/tokens/JWTs, URLs, code/JSON, images, and prose; verify weight thresholds (`light`/`medium`/`heavy`), speed multipliers, 12 s envelope/relief curve, and Reduced Motion behavior.
2. **Observer unit tests (`tests/main/clipboard-observer.test.ts`):** Verify silent baseline capture on start, concealed format short-circuiting (`readText` never called!), deduplication of unchanged clipboard polls, and clean `stop()` timer teardown.
3. **Controller, contract, & view-model tests:** Verify IPC contract validation (`contracts.test.ts`), squished torso `A`/`한` strict containment (`view-model.test.ts`), heavy walk-cap & speed reduction (`follow-controller.test.ts`), Settings/Tray controls, and static security boundaries (`static-boundaries.test.ts` restricting `clipboard` strictly to `src/main/clipboard-observer.ts` and `src/main/index.ts`).
