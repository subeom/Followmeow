// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import type { AppSettings, HideReason } from "../domain/types";
import type {
  SettingsPatch,
  SettingsSnapshot,
  SettingsUpdateResult,
} from "../domain/settings";
import { applySettingsPatch } from "../domain/settings";
import type { TrayAction } from "./tray";

export type SanitizedLifecycleError =
  | "settings-save-failed"
  | "login-item-failed"
  | "language-provider-failed"
  | "settings-window-failed";

interface SettingsPort {
  readonly value: AppSettings;
  save(next: AppSettings): Promise<void>;
}

interface SettingsWindowPort {
  update(snapshot: SettingsSnapshot): void;
  destroy(): void;
}

interface ControllerPort {
  rendererReady(): void;
  setSettings(settings: AppSettings): void;
  setReducedMotion?(reduced: boolean): void;
  invalidate(reason: HideReason, nowMs: number): void;
  quit(nowMs: number): void;
}

interface SamplerPort {
  start(): void;
  stop(): void;
}

interface OverlayPort {
  setFullScreenVisibility(enabled: boolean): void;
  destroy(): void;
}

interface TrayPort {
  update(settings: AppSettings): void;
  showError(reason: SanitizedLifecycleError): void;
  destroy(): void;
}

interface LanguageProviderPort {
  start(): Promise<void>;
  stop(): void;
  reset(): void;
}

interface ClipboardObserverPort {
  start(): void;
  stop(): void;
}

export type LifecycleDependencies = Readonly<{
  store: SettingsPort;
  controller: ControllerPort;
  sampler: SamplerPort;
  overlay: OverlayPort;
  tray: TrayPort;
  languageProvider: LanguageProviderPort;
  clipboardObserver?: ClipboardObserverPort;
  settingsWindow: SettingsWindowPort;
  setLoginItem: (enabled: boolean) => void;
  now: () => number;
  openAbout: () => void;
  openSettings: () => void;
  openGallery: () => void;
  quitApp?: () => void;
  systemReducedMotion?: boolean;
  platform: "darwin" | "win32";
}>;

type SettingsTransactionResult =
  | Readonly<{ ok: true }>
  | Readonly<{
      ok: false;
      error: SanitizedLifecycleError | "quitting";
    }>;

export class AppLifecycle {
  private rendererIsReady = false;
  private quitting = false;
  private samplerRunning = false;
  private providerRunning = false;
  private clipboardRunning = false;
  private actionQueue: Promise<void> = Promise.resolve();

  constructor(private readonly dependencies: LifecycleDependencies) {}

  initialize(): void {
    const settings = this.dependencies.store.value;
    try {
      this.dependencies.setLoginItem(settings.launchAtLogin);
    } catch {
      this.dependencies.tray.showError("login-item-failed");
    }
    this.dependencies.overlay.setFullScreenVisibility(
      settings.showOverFullScreen,
    );
    this.dependencies.tray.update(settings);
  }

  snapshot(): SettingsSnapshot {
    return {
      settings: this.dependencies.store.value,
      platform: this.dependencies.platform,
    };
  }

  whenIdle(): Promise<void> {
    return this.actionQueue;
  }

  patchSettings(patch: SettingsPatch): Promise<SettingsUpdateResult> {
    const transaction = async (): Promise<SettingsUpdateResult> => {
      if (this.quitting) {
        return { ok: false, error: "quitting" };
      }
      const decoded = applySettingsPatch(
        this.dependencies.store.value,
        patch,
        this.dependencies.platform,
      );
      if (decoded.warnings.length > 0) {
        return {
          ok: false,
          error: decoded.warnings.join(","),
        };
      }
      const result = await this.persistSettings(
        this.dependencies.store.value,
        decoded.settings,
      );
      if (!result.ok) {
        return result;
      }
      return { ok: true, snapshot: this.snapshot() };
    };
    const pending = this.actionQueue.then(transaction, transaction);
    this.actionQueue = pending.then(
      () => {},
      () => {},
    );
    return pending;
  }

  async rendererReady(): Promise<void> {
    if (this.rendererIsReady || this.quitting) {
      return;
    }
    this.rendererIsReady = true;
    this.dependencies.controller.rendererReady();
    this.startRuntimeForSettings();
  }

  handleAction(action: TrayAction): Promise<void> {
    if (this.quitting) {
      return Promise.resolve();
    }
    if (action.type === "quit") {
      this.quit();
      return Promise.resolve();
    }
    if (action.type === "about") {
      this.dependencies.openAbout();
      return Promise.resolve();
    }
    if (action.type === "open-settings") {
      this.dependencies.openSettings();
      return Promise.resolve();
    }
    if (action.type === "open-gallery") {
      this.dependencies.openGallery();
      return Promise.resolve();
    }

    const transaction = async () => {
      if (this.quitting) {
        return;
      }
      const previous = this.dependencies.store.value;
      const next = this.nextSettings(previous, action);
      const result = await this.persistSettings(previous, next);
      if (!result.ok) {
        if (!this.quitting && result.error !== "quitting") {
          this.dependencies.tray.showError(result.error);
        }
      }
    };
    const pending = this.actionQueue.then(transaction, transaction);
    this.actionQueue = pending.catch(() => {});
    return pending;
  }

  quit(): void {
    if (this.quitting) {
      return;
    }
    this.quitting = true;
    this.dependencies.sampler.stop();
    this.samplerRunning = false;
    this.dependencies.languageProvider.stop();
    this.providerRunning = false;
    this.dependencies.clipboardObserver?.stop();
    this.clipboardRunning = false;
    this.dependencies.controller.quit(this.dependencies.now());
    this.dependencies.overlay.destroy();
    this.dependencies.settingsWindow.destroy();
    this.dependencies.tray.destroy();
    void this.actionQueue.then(
      () => this.dependencies.quitApp?.(),
      () => this.dependencies.quitApp?.(),
    );
  }

  private nextSettings(
    settings: AppSettings,
    action: Exclude<
      TrayAction,
      | { type: "about" }
      | { type: "open-settings" }
      | { type: "open-gallery" }
      | { type: "quit" }
    >,
  ): AppSettings {
    switch (action.type) {
      case "toggle-enabled":
        return { ...settings, enabled: action.value };
      case "set-companion-style":
        return { ...settings, companionStyle: action.value };
      case "set-art-style":
        return { ...settings, artStyle: action.value };
      case "set-language":
        return { ...settings, languageMode: action.value };
      case "set-speed":
        return { ...settings, followSpeedPercent: action.value };
      case "set-cat-size":
        return { ...settings, catSizePercent: action.value };
      case "set-cat-color":
        return { ...settings, catColor: action.value };
      case "set-opacity":
        return { ...settings, opacityPercent: action.value };
      case "set-cursor-gap":
        return { ...settings, cursorGapDip: action.value };
      case "set-cursor-placement":
        return { ...settings, cursorPlacement: action.value };
      case "set-clipboard-reaction":
        return { ...settings, clipboardReaction: action.value };
      case "set-reduced-motion":
        return {
          ...settings,
          motionPolicy: action.value ? "reduced" : "system",
        };
      case "set-full-screen":
        return { ...settings, showOverFullScreen: action.value };
      case "set-launch-at-login":
        return { ...settings, launchAtLogin: action.value };
    }
  }

  private async persistSettings(
    previous: AppSettings,
    next: AppSettings,
  ): Promise<SettingsTransactionResult> {
    const loginChanged = previous.launchAtLogin !== next.launchAtLogin;
    if (loginChanged) {
      try {
        this.dependencies.setLoginItem(next.launchAtLogin);
      } catch {
        return { ok: false, error: "login-item-failed" };
      }
    }
    try {
      await this.dependencies.store.save(next);
    } catch {
      if (loginChanged) {
        try {
          this.dependencies.setLoginItem(previous.launchAtLogin);
        } catch {
          try {
            await this.dependencies.store.save(next);
          } catch {
            return { ok: false, error: "login-item-failed" };
          }
          if (!this.quitting) {
            this.applySavedSettings(next);
            return { ok: true };
          }
          return { ok: false, error: "quitting" };
        }
      }
      return { ok: false, error: "settings-save-failed" };
    }
    if (this.quitting) {
      if (loginChanged) {
        await this.rollbackQuittingSave(previous, next);
      }
      return { ok: false, error: "quitting" };
    }
    this.applySavedSettings(next);
    return { ok: true };
  }

  private async rollbackQuittingSave(
    previous: AppSettings,
    next: AppSettings,
  ): Promise<void> {
    try {
      await this.dependencies.store.save(previous);
    } catch {
      return;
    }
    try {
      this.dependencies.setLoginItem(previous.launchAtLogin);
    } catch {
      try {
        await this.dependencies.store.save(next);
      } catch {
        return;
      }
    }
  }

  private applySavedSettings(settings: AppSettings): void {
    if (this.quitting) {
      return;
    }
    this.dependencies.controller.setSettings(settings);
    this.dependencies.controller.setReducedMotion?.(
      settings.motionPolicy === "reduced" ||
        this.dependencies.systemReducedMotion === true,
    );
    this.dependencies.overlay.setFullScreenVisibility(
      settings.showOverFullScreen,
    );
    this.dependencies.tray.update(settings);
    this.dependencies.settingsWindow.update({
      settings,
      platform: this.dependencies.platform,
    });
    if (!settings.enabled) {
      this.stopRuntime();
      this.dependencies.controller.invalidate(
        "disabled",
        this.dependencies.now(),
      );
      return;
    }
    if (this.rendererIsReady) {
      this.startRuntimeForSettings();
    }
  }

  private startRuntimeForSettings(): void {
    if (!this.rendererIsReady || !this.dependencies.store.value.enabled) {
      return;
    }
    if (!this.samplerRunning) {
      this.dependencies.sampler.start();
      this.samplerRunning = true;
    }
    if (
      this.dependencies.store.value.languageMode === "automatic" &&
      !this.providerRunning
    ) {
      this.providerRunning = true;
      this.dependencies.languageProvider.reset();
      void this.dependencies.languageProvider.start().catch(() => {
        this.providerRunning = false;
        if (!this.quitting) {
          this.dependencies.tray.showError("language-provider-failed");
        }
      });
    } else if (
      this.dependencies.store.value.languageMode !== "automatic" &&
      this.providerRunning
    ) {
      this.dependencies.languageProvider.stop();
      this.providerRunning = false;
    }
    if (
      this.dependencies.store.value.clipboardReaction &&
      !this.clipboardRunning
    ) {
      this.dependencies.clipboardObserver?.start();
      this.clipboardRunning = true;
    } else if (
      !this.dependencies.store.value.clipboardReaction &&
      this.clipboardRunning
    ) {
      this.dependencies.clipboardObserver?.stop();
      this.clipboardRunning = false;
    }
  }

  private stopRuntime(): void {
    if (this.samplerRunning) {
      this.dependencies.sampler.stop();
      this.samplerRunning = false;
    }
    if (this.providerRunning) {
      this.dependencies.languageProvider.stop();
      this.providerRunning = false;
    }
    if (this.clipboardRunning) {
      this.dependencies.clipboardObserver?.stop();
      this.clipboardRunning = false;
    }
  }
}
