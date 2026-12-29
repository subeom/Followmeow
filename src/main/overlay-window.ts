// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { join } from "node:path";
import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
} from "electron";
import { isAlternateCompanion } from "../domain/companion-art";
import { isRenderFrame } from "../domain/contracts";
import { OVERLAY_SIZE, type RenderFrame } from "../domain/types";

export const OVERLAY_BROWSER_WINDOW_OPTIONS: BrowserWindowConstructorOptions = {
  width: OVERLAY_SIZE.width,
  height: OVERLAY_SIZE.height,
  transparent: true,
  frame: false,
  resizable: false,
  movable: false,
  fullscreenable: false,
  minimizable: false,
  maximizable: false,
  closable: false,
  focusable: false,
  skipTaskbar: true,
  show: false,
  hasShadow: false,
  webPreferences: {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    webSecurity: true,
    preload: join(__dirname, "../preload/index.bundle.cjs"),
  },
};

export class OverlayWindow {
  private readonly window: BrowserWindow;
  private readonly loadPromise: Promise<void>;
  private readyReported = false;
  private lastShowKey: string | null = null;
  private lastBoundsKey: string | null = null;
  private visible = false;

  constructor(
    factory: (options: BrowserWindowConstructorOptions) => BrowserWindow,
    rendererPath: string,
    private readonly onReady?: () => void,
  ) {
    this.window = factory({
      ...OVERLAY_BROWSER_WINDOW_OPTIONS,
      webPreferences: {
        ...OVERLAY_BROWSER_WINDOW_OPTIONS.webPreferences,
        devTools: false,
      },
    });
    this.window.setIgnoreMouseEvents(true);
    this.window.setAlwaysOnTop(true, "screen-saver");
    this.window.setContentProtection(true);
    this.window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    this.window.webContents.on("will-navigate", (event) => {
      event.preventDefault();
    });
    this.window.webContents.session.setPermissionRequestHandler(
      (_webContents, _permission, callback) => callback(false),
    );
    this.window.webContents.session.setPermissionCheckHandler(() => false);
    this.loadPromise = this.window.loadFile(rendererPath);
  }

  whenLoaded(): Promise<void> {
    return this.loadPromise;
  }

  ready(): void {
    if (this.readyReported) {
      return;
    }
    this.readyReported = true;
    this.onReady?.();
  }

  setFullScreenVisibility(enabled: boolean): void {
    if (process.platform === "darwin") {
      this.window.setVisibleOnAllWorkspaces(enabled, {
        visibleOnFullScreen: enabled,
      });
    }
  }

  ownsWebContents(contents: Electron.WebContents): boolean {
    return this.window.webContents === contents;
  }

  apply(frame: RenderFrame): void {
    if (!isRenderFrame(frame)) {
      throw new TypeError("overlay received an invalid render frame");
    }
    if (this.window.isDestroyed()) {
      return;
    }

    if (frame.kind === "hide") {
      const hideKey = `hide:${frame.reason}`;
      if (this.lastShowKey === hideKey) {
        return;
      }
      this.lastShowKey = hideKey;
      this.lastBoundsKey = null;
      this.window.webContents.send("followmeow:frame", frame);
      if (this.visible) {
        this.window.hide();
        this.visible = false;
      }
      return;
    }

    const roundedX = Math.round(frame.bounds.x);
    const roundedY = Math.round(frame.bounds.y);
    const companionStyle = frame.companionStyle ?? "cat";
    const isCopilot = companionStyle === "copilot";
    const animatedCompanion = isCopilot || frame.artStyle !== undefined ||
      isAlternateCompanion(companionStyle);
    const phaseBucket =
      frame.motion === "walk" || frame.motion === "run"
        ? Math.floor(
            frame.phaseMs /
              (animatedCompanion && !frame.cat.reducedMotion ? 32 : 250),
          )
        : 0;
    const idleAnimationBucket =
      animatedCompanion && !frame.cat.reducedMotion && frame.motion === "idle"
        ? Math.floor(frame.observedAtMs / (isCopilot ? 45 : 64))
        : 0;
    const showKey = [
      "show",
      frame.companionStyle ?? "cat",
      frame.artStyle ?? "",
      frame.catColor ?? "",
      roundedX,
      roundedY,
      Math.round(frame.bounds.width),
      Math.round(frame.bounds.height),
      frame.catSizePercent,
      frame.opacityPercent,
      frame.motion,
      phaseBucket,
      idleAnimationBucket,
      frame.facesRight ? 1 : 0,
      frame.glyph,
      frame.gag?.id ?? 0,
      JSON.stringify(frame.cat),
    ].join(":");
    if (showKey === this.lastShowKey) {
      return;
    }
    this.lastShowKey = showKey;

    const boundsKey = [
      roundedX,
      roundedY,
      Math.round(frame.bounds.width),
      Math.round(frame.bounds.height),
    ].join(":");
    if (boundsKey !== this.lastBoundsKey) {
      this.window.setBounds({
      x: roundedX,
      y: roundedY,
      width: Math.round(frame.bounds.width),
      height: Math.round(frame.bounds.height),
      });
      this.lastBoundsKey = boundsKey;
    }
    this.window.webContents.send("followmeow:frame", frame);
    if (!this.visible) {
      this.window.showInactive();
      this.visible = true;
    }
  }

  destroy(): void {
    if (!this.window.isDestroyed()) {
      this.window.destroy();
    }
  }
}
