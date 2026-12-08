// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export default async function afterPackMac(context) {
  if (
    process.platform !== "darwin" ||
    context.electronPlatformName !== "darwin"
  ) {
    return;
  }
  const productName = context.packager.appInfo.productFilename;
  const appPath = join(context.appOutDir, `${productName}.app`);
  await execFileAsync(
    "/usr/bin/codesign",
    ["--force", "--deep", "--sign", "-", appPath],
    { windowsHide: true },
  );
}
