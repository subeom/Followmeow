// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLoginItemApplier } from "../../src/main/login-item";

describe("cross-platform login item applier", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes and removes a macOS LaunchAgent plist without calling SMAppService", () => {
    const dir = mkdtempSync(join(tmpdir(), "followmeow-la-"));
    tempDirs.push(dir);
    const setElectronLoginItem = vi.fn();
    const apply = createLoginItemApplier({
      platform: "darwin",
      isPackaged: true,
      executablePath: "/Applications/Followmeow.app/Contents/MacOS/Followmeow",
      launchAgentsDir: dir,
      setElectronLoginItem,
    });

    const plistPath = join(dir, "com.subeom.Followmeow.plist");
    apply(true);
    expect(existsSync(plistPath)).toBe(true);
    expect(setElectronLoginItem).not.toHaveBeenCalled();

    const xml = readFileSync(plistPath, "utf8");
    expect(xml).toContain("<string>com.subeom.Followmeow</string>");
    expect(xml).toContain(
      "<string>/Applications/Followmeow.app/Contents/MacOS/Followmeow</string>",
    );
    expect(xml).toContain("<key>RunAtLoad</key>");
    expect(xml).toContain("<true/>");
    expect(xml).toContain("<string>Aqua</string>");

    apply(false);
    expect(existsSync(plistPath)).toBe(false);
    apply(false);
    expect(existsSync(plistPath)).toBe(false);
  });

  it("escapes XML special characters in custom macOS app paths", () => {
    const dir = mkdtempSync(join(tmpdir(), "followmeow-la-xml-"));
    tempDirs.push(dir);
    const apply = createLoginItemApplier({
      platform: "darwin",
      isPackaged: true,
      executablePath:
        "/Users/A&B's <Apps>/Followmeow.app/Contents/MacOS/Followmeow",
      launchAgentsDir: dir,
      setElectronLoginItem: vi.fn(),
    });

    apply(true);
    const xml = readFileSync(
      join(dir, "com.subeom.Followmeow.plist"),
      "utf8",
    );
    expect(xml).toContain(
      "/Users/A&amp;B&apos;s &lt;Apps&gt;/Followmeow.app/Contents/MacOS/Followmeow",
    );
  });

  it("uses Electron login item settings on packaged Windows and skips unpackaged dev runs", () => {
    const dir = mkdtempSync(join(tmpdir(), "followmeow-la-dev-"));
    tempDirs.push(dir);
    const setWinLogin = vi.fn();
    const winPackaged = createLoginItemApplier({
      platform: "win32",
      isPackaged: true,
      executablePath: "C:\\Users\\user\\AppData\\Local\\Programs\\Followmeow\\Followmeow.exe",
      launchAgentsDir: dir,
      setElectronLoginItem: setWinLogin,
    });
    winPackaged(true);
    winPackaged(false);
    expect(setWinLogin).toHaveBeenNthCalledWith(1, true);
    expect(setWinLogin).toHaveBeenNthCalledWith(2, false);

    const setDevLogin = vi.fn();
    const macDev = createLoginItemApplier({
      platform: "darwin",
      isPackaged: false,
      executablePath: "/node_modules/electron/dist/Electron",
      launchAgentsDir: dir,
      setElectronLoginItem: setDevLogin,
    });
    macDev(true);
    expect(existsSync(join(dir, "com.subeom.Followmeow.plist"))).toBe(false);
    expect(setDevLogin).not.toHaveBeenCalled();
  });
});
