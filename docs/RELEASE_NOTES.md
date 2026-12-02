# Followmeow 0.4.0

## Cat visual synchronization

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
- Existing 50-150% size, 75% default, five cursor placements, spring/tilt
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

The application remains unsigned. Cross-packaged targets provide architecture
and packaging evidence, not physical-runtime proof on unavailable hardware.
