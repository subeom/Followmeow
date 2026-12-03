// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { renderTrayCatPngPair } = require("../dist/main/tray-icon.js");

const enabledPair = renderTrayCatPngPair("darwin", {
  enabled: true,
  artworkName: "idleNeutral",
  facesRight: true,
  glyph: "한",
  lookBackDirection: "none",
});
const disabledPair = renderTrayCatPngPair("darwin", {
  enabled: false,
  artworkName: "idleNeutral",
  facesRight: true,
  glyph: "hidden",
  lookBackDirection: "none",
});

await mkdir("src/main/assets", { recursive: true });
await Promise.all([
  writeFile("src/main/assets/tray.png", enabledPair.png1x),
  writeFile("src/main/assets/tray@2x.png", enabledPair.png2x),
  writeFile("src/main/assets/tray-disabled.png", disabledPair.png1x),
  writeFile("src/main/assets/tray-disabled@2x.png", disabledPair.png2x),
]);
