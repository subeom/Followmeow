// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { join } from "node:path";
import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
} from "electron";
import type { SettingsSnapshot } from "../domain/settings";

export const SETTINGS_WINDOW_OPTIONS: BrowserWindowConstructorOptions = {
  width: 500,
  height: 820,
  minWidth: 440,
  minHeight: 620,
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

export const GALLERY_WINDOW_OPTIONS: BrowserWindowConstructorOptions = {
  ...SETTINGS_WINDOW_OPTIONS,
  width: 800,
  height: 860,
  minWidth: 760,
  minHeight: 520,
  maximizable: true,
};

export class SettingsWindow {
  private window: BrowserWindow | null = null;
  private snapshot: SettingsSnapshot | null = null;

  // Also hosts the gallery, which talks over the same settings channels.
  constructor(
    private readonly factory: (
      options: BrowserWindowConstructorOptions,
    ) => BrowserWindow,
    private readonly rendererPath: string,
    private readonly options = SETTINGS_WINDOW_OPTIONS,
  ) {}

  async open(snapshot: SettingsSnapshot): Promise<void> {
    this.snapshot = snapshot;
    if (this.window !== null && !this.window.isDestroyed()) {
      this.update(snapshot);
      this.window.show();
      this.window.focus();
      return;
    }

    const window = this.factory(this.options);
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
