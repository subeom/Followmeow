// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { extractFile, listPackage } from "@electron/asar";

const [platform, arch] = process.argv.slice(2);
if (!["mac", "win"].includes(platform) || !["x64", "arm64"].includes(arch)) {
  throw new TypeError("usage: verify-deskflow-provenance.mjs <mac|win> <x64|arm64>");
}

const asarPath =
  platform === "mac"
    ? arch === "x64"
      ? "release/mac/Followmeow.app/Contents/Resources/app.asar"
      : "release/mac-arm64/Followmeow.app/Contents/Resources/app.asar"
    : arch === "x64"
      ? "release/win-unpacked/resources/app.asar"
      : "release/win-arm64-unpacked/resources/app.asar";

const rawEntries = listPackage(asarPath);
const entries = rawEntries.map((entry) => entry.replaceAll("\\", "/"));
const canonicalToRaw = new Map(
  rawEntries.map((entry) => [
    entry.replaceAll("\\", "/"),
    entry.replace(/^[/\\]/, ""),
  ]),
);
for (const path of [
  "/artwork/source/deskflow-v2.0.32/NOTICE.md",
  "/artwork/source/deskflow-v2.0.32/source-manifest.json",
  "/dist/legal/THIRD_PARTY_NOTICES.md",
]) {
  if (!entries.includes(path)) {
    throw new Error(`${asarPath} is missing ${path}`);
  }
}

const notice = extractFile(
  asarPath,
  canonicalToRaw.get("/artwork/source/deskflow-v2.0.32/NOTICE.md"),
).toString("utf8");
const manifest = JSON.parse(
  extractFile(
    asarPath,
    canonicalToRaw.get(
      "/artwork/source/deskflow-v2.0.32/source-manifest.json",
    ),
  ).toString("utf8"),
);
const thirdParty = extractFile(
  asarPath,
  canonicalToRaw.get("/dist/legal/THIRD_PARTY_NOTICES.md"),
).toString("utf8");

for (const text of [
  "(C) 2026 Deskflow Developers",
  "GPL-2.0-only WITH LicenseRef-OpenSSL-Exception",
  "6755739860769c57861d2ac964dff03d340056d4",
]) {
  if (!notice.includes(text) || !thirdParty.includes(text)) {
    throw new Error(`${asarPath} is missing exact Deskflow provenance: ${text}`);
  }
}
if (
  manifest.revision !== "6755739860769c57861d2ac964dff03d340056d4" ||
  manifest.tag !== "v2.0.32" ||
  manifest.copiedRuntimeCode !== false
) {
  throw new Error(`${asarPath} has an invalid Deskflow source manifest`);
}

console.log(`${asarPath}: exact Deskflow v2.0.32 provenance`);
