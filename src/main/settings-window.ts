// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { join } from "node:path";
import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
} from "electron";
import type { AppSettings, PlatformName } from "../domain/types";

export type SettingsSnapshot = Readonly<{
  settings: AppSettings;
  platform: PlatformName;
}>;

export const SETTINGS_WINDOW_OPTIONS: BrowserWindowConstructorOptions = {
  width: 480,
  height: 640,
  minWidth: 440,
  minHeight: 520,
  show: false,
  autoHideMenuBar: true,
  fullscreenable: false,
  maximizable: false,
  webPreferences: {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    webSecurity: true,
    preload: join(__dirname, "../preload/settings.bundle.cjs"),
    devTools: false,
  },
};

export class SettingsWindow {
  private window: BrowserWindow | null = null;
  private snapshot: SettingsSnapshot | null = null;

  constructor(
    private readonly factory: (
      options: BrowserWindowConstructorOptions,
    ) => BrowserWindow,
    private readonly rendererPath: string,
  ) {}

  async open(snapshot: SettingsSnapshot): Promise<void> {
    this.snapshot = snapshot;
    if (this.window !== null && !this.window.isDestroyed()) {
      this.update(snapshot);
      this.window.show();
      this.window.focus();
      return;
    }

    const window = this.factory(SETTINGS_WINDOW_OPTIONS);
    this.window = window;
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => {
      event.preventDefault();
    });
    window.webContents.session.setPermissionRequestHandler(
      (_webContents, _permission, callback) => callback(false),
    );
    window.webContents.session.setPermissionCheckHandler(() => false);
    window.on("closed", () => {
      if (this.window === window) {
        this.window = null;
      }
    });
    await window.loadFile(this.rendererPath);
    if (window.isDestroyed()) {
      return;
    }
    this.update(snapshot);
    window.show();
  }

  update(snapshot: SettingsSnapshot): void {
    this.snapshot = snapshot;
    if (this.window !== null && !this.window.isDestroyed()) {
      this.window.webContents.send(
        "followmeow:settings-snapshot",
        snapshot,
      );
    }
  }

  ownsWebContents(contents: Electron.WebContents): boolean {
    return this.window?.webContents === contents;
  }

  destroy(): void {
    if (this.window !== null && !this.window.isDestroyed()) {
      this.window.destroy();
    }
    this.window = null;
  }
}
