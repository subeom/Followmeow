// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { cp, copyFile, mkdir, rm } from "node:fs/promises";

await mkdir("dist/renderer", { recursive: true });
await mkdir("dist/gallery", { recursive: true });
await mkdir("dist/legal", { recursive: true });
await rm("dist/renderer/assets", { recursive: true, force: true });
await Promise.all([
  copyFile("src/renderer/index.html", "dist/renderer/index.html"),
  copyFile("src/renderer/index.css", "dist/renderer/index.css"),
  copyFile("src/settings/index.html", "dist/settings/index.html"),
  copyFile("src/settings/index.css", "dist/settings/index.css"),
  copyFile("src/gallery/index.html", "dist/gallery/index.html"),
  copyFile("src/gallery/index.css", "dist/gallery/index.css"),
  cp("src/main/assets", "dist/main/assets", {
    recursive: true,
    force: true,
  }),
  copyFile("LICENSE", "dist/legal/LICENSE"),
  copyFile("NOTICE", "dist/legal/NOTICE"),
  copyFile("PRIVACY.md", "dist/legal/PRIVACY.md"),
  copyFile("THIRD_PARTY_NOTICES.md", "dist/legal/THIRD_PARTY_NOTICES.md"),
]);
