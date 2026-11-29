# Followmeow 0.2.0

This release adds configurable tray options for the cursor-following cat on
macOS and Windows.

- Cat size: 75%, 100%, 125%, or 150%
- Opacity: 50%, 75%, 90%, or 100%
- Cursor distance: Close, Normal, or Far
- Dynamic overlay bounds that preserve display clamping and cursor clearance
- Show over full screen remains a macOS option and remains enabled by default
- Existing automatic/manual A/한 label, follow speed, reduced motion, launch at
  login, privacy boundaries, and click-through behavior remain intact

Existing `0.1.0` settings migrate safely. Missing new keys resolve to 100% Cat
size, 100% opacity, and Normal cursor distance, while the macOS full-screen
setting remains enabled.

Release artifacts are unsigned and not notarized unless a configured signing
job explicitly verifies signatures. CI packages and inspects macOS x64/arm64
and Windows x64/arm64 artifacts from their Mach-O or PE headers. Physical
runtime smoke coverage for the current hardware/VM remains tracked in
`docs/release-smoke-checklist.md`.
