# Followmeow 0.3.0

This release restores a natural Deskflow-style motion model and adds a complete
placement/appearance settings window on macOS and Windows.

- Smooth, bounded motion tilt with reduced-motion suppression
- Real `Settings…` window with placement and appearance controls
- Cat size: 50%, 75%, 100%, 125%, or 150%; default 75%
- Opacity: 50%, 75%, 90%, or 100%
- Cursor distance: Close, Normal, or Far
- Cursor position: Auto trail, top left/right, bottom left/right
- Dynamic collision-free overlay bounds for every size and placement
- Settled/reduced-motion follower reuse with no redundant spring steps
- Show over full screen remains a macOS option and remains enabled by default
- Existing automatic/manual A/한 label, follow speed, reduced motion, launch at
  login, privacy boundaries, and click-through behavior remain intact

Existing `0.2.0` settings migrate safely. Missing Cat size and placement keys
resolve to 75% and Auto trail. Explicit valid 0.2.0 appearance values are
preserved, and the macOS full-screen setting remains enabled.

Release artifacts are unsigned and not notarized unless a configured signing
job explicitly verifies signatures. CI packages and inspects macOS x64/arm64
and Windows x64/arm64 artifacts from their Mach-O or PE headers. Physical
runtime smoke coverage for the current hardware/VM remains tracked in
`docs/release-smoke-checklist.md`.
