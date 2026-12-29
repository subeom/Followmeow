// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  BrowserWindow,
  Menu,
  Tray,
  app,
  clipboard,
  ipcMain,
  nativeImage,
  screen,
  shell,
  systemPreferences,
} from "electron";
import type {
  MenuItemConstructorOptions,
  WebContents,
} from "electron";
import { join } from "node:path";
import { ClipboardObserver } from "./clipboard-observer";
import { CursorSampler } from "./cursor-sampler";
import { FollowController } from "./follow-controller";
import {
  LanguageProvider,
  runProcess,
  spawnLineStream,
} from "./language-provider";
import { AppLifecycle } from "./lifecycle";
import { createLoginItemApplier } from "./login-item";
import { OverlayWindow } from "./overlay-window";
import { SettingsStore } from "./settings-store";
import { GALLERY_WINDOW_OPTIONS, SettingsWindow } from "./settings-window";
import { buildTrayMenuModel, type TrayMenuEntry } from "./tray";
import {
  TrayIconCache,
  TrayIconTransitioner,
  trayIconStateFromFrame,
  trayIconStateFromSettings,
  type TrayPngPair,
} from "./tray-icon";
import type {
  AppSettings,
  DisplaySnapshot,
  RenderFrame,
} from "../domain/types";

const INSTANCE_LOCK = app.requestSingleInstanceLock();
if (!INSTANCE_LOCK) {
  app.quit();
}

let lifecycle: AppLifecycle | null = null;
let allowAppQuit = false;
let terminalExitCode: number | null = null;

function snapshots(): readonly DisplaySnapshot[] {
  return screen.getAllDisplays().map((display) => ({
    id: display.id,
    bounds: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
    },
  }));
}

function menuTemplate(entries: readonly TrayMenuEntry[]): MenuItemConstructorOptions[] {
  return entries.map((entry) => {
    if (entry.type === "separator") {
      return { type: "separator" };
    }
    const template: MenuItemConstructorOptions = {
      label: entry.label,
      type:
        entry.type === "submenu"
          ? "submenu"
          : entry.type === "checkbox" || entry.type === "radio"
            ? entry.type
            : "normal",
    };
    if (entry.enabled !== undefined) {
      template.enabled = entry.enabled;
    }
    if (entry.checked !== undefined) {
      template.checked = entry.checked;
    }
    if (entry.items) {
      template.submenu = menuTemplate(entry.items);
    }
    const action = entry.action;
    if (action) {
      template.click = () => {
        if (lifecycle) {
          void lifecycle.handleAction(action);
        }
      };
    }
    return template;
  });
}

async function bootstrap(): Promise<void> {
  if (process.platform === "darwin") {
    app.dock?.hide();
  }
  if (process.platform === "win32") {
    app.setAppUserModelId("com.subeom.Followmeow");
  }

  const platform =
    process.platform === "win32" ? ("win32" as const) : ("darwin" as const);
  const store = new SettingsStore(
    join(app.getPath("userData"), "settings.json"),
    platform,
  );
  const settingsWarnings = await store.load();
  let shouldRenderRichAnimation = false;
  try {
    shouldRenderRichAnimation =
      systemPreferences.getAnimationSettings().shouldRenderRichAnimation;
  } catch {
    shouldRenderRichAnimation = false;
  }
  const systemReducedMotion = !shouldRenderRichAnimation;
  let overlay: OverlayWindow;
  const buildTrayImage = (pair: TrayPngPair) => {
    const image = nativeImage.createEmpty();
    image.addRepresentation({
      scaleFactor: 1,
      dataURL: `data:image/png;base64,${pair.png1x.toString("base64")}`,
    });
    image.addRepresentation({
      scaleFactor: 2,
      dataURL: `data:image/png;base64,${pair.png2x.toString("base64")}`,
    });
    return image;
  };
  const trayIcons = new TrayIconCache(platform, buildTrayImage);
  const initialTrayState = trayIconStateFromSettings(store.value);
  const initialTrayImage = trayIcons.get(initialTrayState);
  if (initialTrayImage.isEmpty()) {
    throw new Error("tray-icon-unavailable");
  }
  const nativeTray = new Tray(initialTrayImage);
  const trayTransitioner = new TrayIconTransitioner(
    platform,
    trayIcons,
    buildTrayImage,
    (image) => nativeTray.setImage(image),
    initialTrayState,
  );
  const trayReducedMotion = (settings: AppSettings) =>
    settings.motionPolicy === "reduced" || systemReducedMotion;
  let trayHasError = false;
  const trayPort = {
    update(settings: AppSettings) {
      nativeTray.setContextMenu(
        Menu.buildFromTemplate(
          menuTemplate(
            buildTrayMenuModel(app.getVersion(), settings, platform),
          ),
        ),
      );
      trayTransitioner.transitionTo(
        trayIconStateFromSettings(settings, trayTransitioner.state),
        trayReducedMotion(settings),
      );
      trayHasError = false;
      nativeTray.setToolTip("Followmeow");
    },
    syncFrame(frame: RenderFrame, settings: AppSettings) {
      trayTransitioner.transitionTo(
        trayIconStateFromFrame(frame, settings, trayTransitioner.state),
        trayReducedMotion(settings),
      );
    },
    clearProviderError() {
      if (trayHasError) {
        trayHasError = false;
        nativeTray.setToolTip("Followmeow");
      }
    },
    showError(reason: string) {
      trayHasError = true;
      nativeTray.setToolTip(`Followmeow: ${reason}`);
      console.error(`[followmeow] ${reason}`);
    },
    destroy() {
      trayTransitioner.destroy();
      nativeTray.destroy();
    },
  };
  const controller = new FollowController(
    store.value,
    store.value.motionPolicy === "reduced" || systemReducedMotion,
    (frame) => {
      overlay.apply(frame);
      trayPort.syncFrame(frame, store.value);
    },
  );

  const sampler = new CursorSampler(
    {
      cursor: () => screen.getCursorScreenPoint(),
      displays: snapshots,
      now: () => performance.now(),
    },
    (sample) => controller.tick(sample, performance.now()),
    (reason) => controller.invalidate(reason, performance.now()),
  );
  const windowsLanguageScript = app.isPackaged
    ? join(process.resourcesPath, "resources", "win-input-language.ps1")
    : join(app.getAppPath(), "resources", "win-input-language.ps1");
  const macLanguageScript = app.isPackaged
    ? join(process.resourcesPath, "resources", "mac-input-language.jxa")
    : join(app.getAppPath(), "resources", "mac-input-language.jxa");
  const languageProvider = new LanguageProvider(
    platform,
    runProcess,
    (observation) => controller.setAutomaticLanguage(observation),
    () => trayPort.showError("language-provider-failed"),
    windowsLanguageScript,
    (observedAtMs) => {
      trayPort.clearProviderError();
      controller.refreshAutomaticLanguage(observedAtMs);
    },
    macLanguageScript,
    spawnLineStream,
  );

  let cachedFallbackImageHash = "";
  let cachedFallbackImageArea = 0;
  const hashBufferSample = (buf: Buffer): string => {
    const len = buf.length;
    const stride = Math.max(1, Math.floor(len / 128));
    let hash = 0x811c9dc5;
    for (let i = 0; i < len; i += stride) {
      hash ^= buf[i]!;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    if (len > 0) {
      hash ^= buf[len - 1]!;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return `${len}:${hash.toString(16)}`;
  };
  const clipboardObserver = new ClipboardObserver(
    {
      availableFormats: () => clipboard.availableFormats(),
      isConcealed: () => {
        if (platform === "darwin") {
          return (
            clipboard.has("org.nspasteboard.ConcealedType") ||
            clipboard.has("org.nspasteboard.TransientType") ||
            clipboard.has("org.nspasteboard.AutoGeneratedType")
          );
        }
        if (clipboard.has("ExcludeClipboardContentFromMonitorProcessing")) {
          return true;
        }
        if (clipboard.has("CanIncludeInClipboardHistory")) {
          const flag = clipboard.readBuffer("CanIncludeInClipboardHistory");
          if (flag.length >= 4 && flag.readUInt32LE(0) === 0) {
            return true;
          }
        }
        return false;
      },
      readText: () => clipboard.readText(),
      probeImage: () => {
        const pngFormat =
          platform === "darwin" ? "public.png" : "PNG";
        const pngBuf = clipboard.has(pngFormat)
          ? clipboard.readBuffer(pngFormat)
          : Buffer.alloc(0);
        if (
          pngBuf.length >= 24 &&
          pngBuf[0] === 0x89 &&
          pngBuf[1] === 0x50 &&
          pngBuf[2] === 0x4e &&
          pngBuf[3] === 0x47
        ) {
          const width = pngBuf.readUInt32BE(16);
          const height = pngBuf.readUInt32BE(20);
          return {
            areaPx: width * height,
            digest: hashBufferSample(pngBuf),
          };
        }
        const rawFormat =
          platform === "darwin" ? "public.tiff" : "CF_DIB";
        const rawBuf = clipboard.has(rawFormat)
          ? clipboard.readBuffer(rawFormat)
          : Buffer.alloc(0);
        const rawHash =
          rawBuf.length > 0 ? hashBufferSample(rawBuf) : "";
        if (rawHash !== "" && rawHash === cachedFallbackImageHash) {
          return {
            areaPx: cachedFallbackImageArea,
            digest: rawHash,
          };
        }
        const size = clipboard.readImage().getSize();
        const areaPx = Math.max(0, size.width) * Math.max(0, size.height);
        if (areaPx <= 0) {
          return null;
        }
        cachedFallbackImageHash = rawHash || `sz:${areaPx}`;
        cachedFallbackImageArea = areaPx;
        return {
          areaPx,
          digest: cachedFallbackImageHash,
        };
      },
    },
    () => performance.now(),
    (event) => controller.noteClipboardEvent(event),
    (observedAtMs) => controller.clearClipboardEvent(observedAtMs),
  );

  overlay = new OverlayWindow(
    (options) => {
      return new BrowserWindow(options);
    },
    join(__dirname, "../renderer/index.html"),
    () => {
      if (lifecycle) {
        void lifecycle.rendererReady();
      }
    },
  );
  const settingsWindow = new SettingsWindow(
    (options) => new BrowserWindow(options),
    join(__dirname, "../settings/index.html"),
  );
  const galleryWindow = new SettingsWindow(
    (options) => new BrowserWindow(options),
    join(__dirname, "../gallery/index.html"),
    GALLERY_WINDOW_OPTIONS,
  );
  const settingsWindows = [settingsWindow, galleryWindow];
  const fromSettingsWindow = (sender: WebContents): boolean =>
    settingsWindows.some((window) => window.ownsWebContents(sender));
  const setLoginItem = createLoginItemApplier({
    platform,
    isPackaged: app.isPackaged,
    executablePath: app.getPath("exe"),
    setElectronLoginItem(enabled) {
      app.setLoginItemSettings({ openAtLogin: enabled });
    },
  });
  lifecycle = new AppLifecycle({
    store,
    controller,
    sampler,
    overlay,
    tray: trayPort,
    languageProvider,
    clipboardObserver,
    settingsWindow: {
      update: (snapshot) => settingsWindows.forEach((window) => window.update(snapshot)),
      destroy: () => settingsWindows.forEach((window) => window.destroy()),
    },
    platform,
    systemReducedMotion,
    setLoginItem,
    now: () => performance.now(),
    openAbout() {
      void shell.openPath(join(process.resourcesPath, "THIRD_PARTY_NOTICES.md"));
    },
    openSettings() {
      void settingsWindow
        .open(lifecycle!.snapshot())
        .catch(() => trayPort.showError("settings-window-failed"));
    },
    openGallery() {
      void galleryWindow
        .open(lifecycle!.snapshot())
        .catch(() => trayPort.showError("settings-window-failed"));
    },
    quitApp() {
      allowAppQuit = true;
      if (terminalExitCode === null) {
        app.quit();
      } else {
        app.exit(terminalExitCode);
      }
    },
  });
  lifecycle.initialize();

  ipcMain.on("followmeow:renderer-ready", (event) => {
    if (overlay.ownsWebContents(event.sender as WebContents)) {
      overlay.ready();
    }
  });
  ipcMain.handle("followmeow:settings-get", (event) => {
    if (!fromSettingsWindow(event.sender as WebContents)) {
      throw new Error("settings-window-forbidden");
    }
    return lifecycle?.snapshot();
  });
  ipcMain.handle("followmeow:settings-update", async (event, patch) => {
    if (!fromSettingsWindow(event.sender as WebContents)) {
      throw new Error("settings-window-forbidden");
    }
    if (lifecycle === null) {
      return { ok: false, error: "quitting" };
    }
    return lifecycle.patchSettings(patch);
  });
  screen.on("display-added", () => sampler.noteDisplayChange());
  screen.on("display-removed", () => sampler.noteDisplayChange());
  screen.on("display-metrics-changed", () => sampler.noteDisplayChange());
  for (const warning of settingsWarnings) {
    trayPort.showError(`settings-${warning}`);
  }

  await overlay.whenLoaded();
}

app.on("before-quit", (event) => {
  if (lifecycle !== null && !allowAppQuit) {
    event.preventDefault();
    lifecycle.quit();
  }
});

if (INSTANCE_LOCK) {
  void app.whenReady().then(bootstrap).catch(() => {
    console.error("[followmeow] bootstrap-failed");
    if (lifecycle === null) {
      app.exit(1);
      return;
    }
    terminalExitCode = 1;
    lifecycle.quit();
  });
}
