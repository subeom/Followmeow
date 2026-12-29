// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

await Promise.all([
  mkdir("dist/renderer", { recursive: true }),
  mkdir("dist/preload", { recursive: true }),
  mkdir("dist/settings", { recursive: true }),
  mkdir("dist/gallery", { recursive: true }),
  mkdir("dist/model-cat", { recursive: true }),
]);

// The trial 3D cat, packed by artwork/model-cat/tools/build-model-cat.mjs. A
// script, because the pages' content security policy allows no fetches.
const model = await readFile("artwork/model-cat/maggie-cat.bin");
await writeFile(
  "dist/model-cat/data.js",
  '// "Cat named Maggie" by ChamberSu1996, CC BY 4.0: see artwork/source/maggie-cat/NOTICE.md\n' +
    `globalThis.followmeowModelCat="${model.toString("base64")}";\n`,
);

await Promise.all([
  build({
    entryPoints: ["src/gallery/index.ts"],
    outfile: "dist/gallery/index.bundle.js",
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["chrome124"],
    charset: "utf8",
    legalComments: "inline",
  }),
  build({
    entryPoints: ["src/renderer/index.ts"],
    outfile: "dist/renderer/index.bundle.js",
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["chrome124"],
    charset: "utf8",
    legalComments: "inline",
  }),
  build({
    entryPoints: ["src/preload/index.ts"],
    outfile: "dist/preload/index.bundle.cjs",
    bundle: true,
    format: "cjs",
    platform: "node",
    target: ["node22"],
    external: ["electron"],
    charset: "utf8",
    legalComments: "inline",
  }),
  build({
    entryPoints: ["src/settings/index.ts"],
    outfile: "dist/settings/index.bundle.js",
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["chrome124"],
    charset: "utf8",
    legalComments: "inline",
  }),
  build({
    entryPoints: ["src/preload/settings.ts"],
    outfile: "dist/preload/settings.bundle.cjs",
    bundle: true,
    format: "cjs",
    platform: "node",
    target: ["node22"],
    external: ["electron"],
    charset: "utf8",
    legalComments: "inline",
  }),
]);
