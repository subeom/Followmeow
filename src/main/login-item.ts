// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PlatformName } from "../domain/types";

export const FOLLOWMEOW_LAUNCH_AGENT_LABEL = "com.subeom.Followmeow";

export type LoginItemApplierOptions = Readonly<{
  platform: PlatformName;
  isPackaged: boolean;
  executablePath: string;
  launchAgentsDir?: string;
  setElectronLoginItem: (enabled: boolean) => void;
}>;

export function buildMacLaunchAgentPlist(executablePath: string): string {
  const escapedPath = escapeXml(executablePath);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "\t<key>AssociatedBundleIdentifiers</key>",
    `\t<string>${FOLLOWMEOW_LAUNCH_AGENT_LABEL}</string>`,
    "\t<key>Label</key>",
    `\t<string>${FOLLOWMEOW_LAUNCH_AGENT_LABEL}</string>`,
    "\t<key>LimitLoadToSessionType</key>",
    "\t<string>Aqua</string>",
    "\t<key>ProcessType</key>",
    "\t<string>Interactive</string>",
    "\t<key>Program</key>",
    `\t<string>${escapedPath}</string>`,
    "\t<key>RunAtLoad</key>",
    "\t<true/>",
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}

export function createLoginItemApplier(
  options: LoginItemApplierOptions,
): (enabled: boolean) => void {
  const launchAgentsDir =
    options.launchAgentsDir ?? join(homedir(), "Library", "LaunchAgents");
  const plistPath = join(
    launchAgentsDir,
    `${FOLLOWMEOW_LAUNCH_AGENT_LABEL}.plist`,
  );

  return (enabled: boolean) => {
    if (!options.isPackaged) {
      return;
    }
    if (options.platform === "darwin") {
      if (enabled) {
        mkdirSync(launchAgentsDir, { recursive: true, mode: 0o700 });
        const temporary = `${plistPath}.tmp-${process.pid}`;
        writeFileSync(
          temporary,
          buildMacLaunchAgentPlist(options.executablePath),
          { encoding: "utf8", mode: 0o644 },
        );
        renameSync(temporary, plistPath);
      } else {
        rmSync(plistPath, { force: true });
      }
      return;
    }
    options.setElectronLoginItem(enabled);
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
