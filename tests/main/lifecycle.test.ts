import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import type { AppSettings } from "../../src/domain/types";
import { AppLifecycle } from "../../src/main/lifecycle";

function harness(initial: AppSettings = defaultSettings("darwin")) {
  let value = initial;
  const calls: string[] = [];
  const store = {
    get value() {
      return value;
    },
    save: vi.fn(async (next: AppSettings) => {
      value = next;
    }),
  };
  const controller = {
    rendererReady: vi.fn(() => calls.push("controller-ready")),
    setSettings: vi.fn(),
    invalidate: vi.fn(),
    quit: vi.fn(() => calls.push("controller-quit")),
  };
  const sampler = {
    start: vi.fn(() => calls.push("sampler-start")),
    stop: vi.fn(() => calls.push("sampler-stop")),
  };
  const overlay = {
    setFullScreenVisibility: vi.fn(),
    destroy: vi.fn(() => calls.push("overlay-destroy")),
  };
  const tray = {
    update: vi.fn(),
    showError: vi.fn(),
    destroy: vi.fn(() => calls.push("tray-destroy")),
  };
  const provider = {
    start: vi.fn(async () => calls.push("provider-start")),
    stop: vi.fn(() => calls.push("provider-stop")),
    reset: vi.fn(),
  };
  const login = vi.fn();
  const quitApp = vi.fn();
  const openSettings = vi.fn();
  const openGallery = vi.fn();
  const settingsWindow = {
    update: vi.fn(),
    destroy: vi.fn(() => calls.push("settings-destroy")),
  };
  const lifecycle = new AppLifecycle({
    store,
    controller,
    sampler,
    overlay,
    tray,
    languageProvider: provider,
    settingsWindow,
    setLoginItem: login,
    platform: "darwin",
    now: () => 10_000,
    openAbout: vi.fn(),
    openSettings,
    openGallery,
    quitApp,
  });
  return {
    lifecycle,
    store,
    controller,
    sampler,
    overlay,
    tray,
    provider,
    login,
    quitApp,
    openSettings,
    openGallery,
    settingsWindow,
    calls,
    setValue(next: AppSettings) {
      value = next;
    },
  };
}

describe("app lifecycle", () => {
  it("starts sampling and automatic language after renderer-ready", async () => {
    const h = harness();
    await h.lifecycle.rendererReady();
    expect(h.controller.rendererReady).toHaveBeenCalledOnce();
    expect(h.sampler.start).toHaveBeenCalledOnce();
    expect(h.provider.start).toHaveBeenCalledOnce();
  });

  it("reconciles the native login item from persisted settings at startup", () => {
    const h = harness({
      ...defaultSettings("darwin"),
      launchAtLogin: true,
    });

    h.lifecycle.initialize();

    expect(h.login).toHaveBeenCalledWith(true);
  });

  it("persists disable, stops work, and rebuilds tray state", async () => {
    const h = harness();
    await h.lifecycle.rendererReady();
    await h.lifecycle.handleAction({ type: "toggle-enabled", value: false });

    expect(h.store.save).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
    expect(h.sampler.stop).toHaveBeenCalledOnce();
    expect(h.controller.invalidate).toHaveBeenCalledWith("disabled", 10_000);
    expect(h.tray.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it("destroys in reverse operational order", async () => {
    const h = harness();
    h.lifecycle.quit();
    expect(h.calls).toEqual([
      "sampler-stop",
      "provider-stop",
      "controller-quit",
      "overlay-destroy",
      "settings-destroy",
      "tray-destroy",
    ]);
  });

  it("keeps settings and menu unchanged after save failure", async () => {
    const h = harness();
    h.store.save.mockRejectedValueOnce(new Error("disk full"));
    await h.lifecycle.handleAction({ type: "toggle-enabled", value: false });

    expect(h.store.value.enabled).toBe(true);
    expect(h.tray.update).not.toHaveBeenCalled();
    expect(h.tray.showError).toHaveBeenCalledWith("settings-save-failed");
  });

  it("rolls back launch-at-login if the settings write fails", async () => {
    const h = harness({
      ...defaultSettings("darwin"),
      launchAtLogin: false,
    });
    h.store.save.mockRejectedValueOnce(new Error("disk full"));
    await h.lifecycle.handleAction({
      type: "set-launch-at-login",
      value: true,
    });

    expect(h.login).toHaveBeenNthCalledWith(1, true);
    expect(h.login).toHaveBeenNthCalledWith(2, false);
    expect(h.store.value.launchAtLogin).toBe(false);
  });

  it("opens the settings window without quitting and updates it after saves", async () => {
    const h = harness();
    await h.lifecycle.handleAction({ type: "open-settings" });
    expect(h.openSettings).toHaveBeenCalledOnce();
    expect(h.tray.destroy).not.toHaveBeenCalled();

    await h.lifecycle.handleAction({ type: "set-cursor-placement", value: "topLeft" });
    expect(h.settingsWindow.update).toHaveBeenLastCalledWith({
      settings: h.store.value,
      platform: "darwin",
    });
  });

  it("opens the gallery without changing settings", async () => {
    const h = harness();
    await h.lifecycle.handleAction({ type: "open-gallery" });
    expect(h.openGallery).toHaveBeenCalledOnce();
    expect(h.store.save).not.toHaveBeenCalled();
  });

  it("validates one-key settings window patches through the same queue", async () => {
    const h = harness();
    const result = await h.lifecycle.patchSettings({
      cursorPlacement: "bottomRight",
    });
    expect(result).toEqual({
      ok: true,
      snapshot: {
        settings: expect.objectContaining({
          cursorPlacement: "bottomRight",
        }),
        platform: "darwin",
      },
    });
    expect(h.settingsWindow.update).toHaveBeenCalledWith({
      settings: expect.objectContaining({
        cursorPlacement: "bottomRight",
      }),
      platform: "darwin",
    });
  });

  it("sets the native login item before saving a settings-window patch", async () => {
    const h = harness({
      ...defaultSettings("darwin"),
      launchAtLogin: false,
    });
    const operations: string[] = [];
    h.login.mockImplementation((enabled: boolean) => {
      operations.push(`login:${enabled}`);
    });
    h.store.save.mockImplementation(async (next: AppSettings) => {
      operations.push("save");
      h.setValue(next);
    });

    const result = await h.lifecycle.patchSettings({ launchAtLogin: true });

    expect(operations).toEqual(["login:true", "save"]);
    expect(result).toEqual({
      ok: true,
      snapshot: {
        settings: expect.objectContaining({ launchAtLogin: true }),
        platform: "darwin",
      },
    });
    expect(h.controller.setSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ launchAtLogin: true }),
    );
    expect(h.settingsWindow.update).toHaveBeenLastCalledWith({
      settings: expect.objectContaining({ launchAtLogin: true }),
      platform: "darwin",
    });
  });

  it("returns login-item failure without saving a settings-window patch", async () => {
    const h = harness();
    h.login.mockImplementation(() => {
      throw new Error("native failure");
    });

    await expect(
      h.lifecycle.patchSettings({ launchAtLogin: true }),
    ).resolves.toEqual({ ok: false, error: "login-item-failed" });

    expect(h.login).toHaveBeenCalledWith(true);
    expect(h.store.save).not.toHaveBeenCalled();
    expect(h.settingsWindow.update).not.toHaveBeenCalled();
  });

  it("rolls back a native login-item change when a settings patch save fails", async () => {
    const h = harness({
      ...defaultSettings("darwin"),
      launchAtLogin: false,
    });
    h.store.save.mockRejectedValueOnce(new Error("disk full"));

    await expect(
      h.lifecycle.patchSettings({ launchAtLogin: true }),
    ).resolves.toEqual({ ok: false, error: "settings-save-failed" });

    expect(h.login).toHaveBeenNthCalledWith(1, true);
    expect(h.login).toHaveBeenNthCalledWith(2, false);
    expect(h.store.value.launchAtLogin).toBe(false);
    expect(h.controller.setSettings).not.toHaveBeenCalled();
  });

  it("reconciles persistence if a native login-item rollback fails", async () => {
    const h = harness({
      ...defaultSettings("darwin"),
      launchAtLogin: false,
    });
    h.login
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new Error("rollback failed");
      });
    h.store.save
      .mockRejectedValueOnce(new Error("transient disk failure"))
      .mockImplementation(async (next: AppSettings) => {
        h.setValue(next);
      });

    await expect(
      h.lifecycle.patchSettings({ launchAtLogin: true }),
    ).resolves.toEqual({
      ok: true,
      snapshot: {
        settings: expect.objectContaining({ launchAtLogin: true }),
        platform: "darwin",
      },
    });

    expect(h.store.save).toHaveBeenCalledTimes(2);
    expect(h.store.value.launchAtLogin).toBe(true);
    expect(h.controller.setSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ launchAtLogin: true }),
    );
  });

  it("rejects multi-key and invalid settings window patches", async () => {
    const h = harness();
    expect(
      await h.lifecycle.patchSettings({
        cursorPlacement: "topLeft",
        catSizePercent: 50,
      }),
    ).toEqual({ ok: false, error: "invalid-patch" });
    expect(
      await h.lifecycle.patchSettings({
        cursorPlacement: "sideways",
      } as never),
    ).toEqual({ ok: false, error: "invalid-key:cursorPlacement" });
  });

  it("serializes actions and re-reads settings for each save", async () => {
    const h = harness();
    const writes: Array<{
      next: AppSettings;
      release: () => void;
    }> = [];
    h.store.save.mockImplementation(
      async (next: AppSettings) =>
        await new Promise<void>((resolve) => {
          writes.push({
            next,
            release: () => {
              h.setValue(next);
              resolve();
            },
          });
        }),
    );

    const language = h.lifecycle.handleAction({
      type: "set-language",
      value: "한",
    });
    const speed = h.lifecycle.handleAction({
      type: "set-speed",
      value: 125,
    });
    await Promise.resolve();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.next).toMatchObject({
      languageMode: "한",
      followSpeedPercent: 100,
    });

    writes[0]?.release();
    await language;
    await Promise.resolve();
    expect(writes).toHaveLength(2);
    expect(writes[1]?.next).toMatchObject({
      languageMode: "한",
      followSpeedPercent: 125,
    });
    writes[1]?.release();
    await speed;
    expect(h.store.value).toMatchObject({
      languageMode: "한",
      followSpeedPercent: 125,
    });
  });

  it.each([
    ["set-cat-size", 150, { catSizePercent: 150 }],
    ["set-opacity", 75, { opacityPercent: 75 }],
    ["set-cursor-gap", 48, { cursorGapDip: 48 }],
  ] as const)(
    "persists and applies %s while preserving full-screen policy",
    async (type, value, expected) => {
      const h = harness({
        ...defaultSettings("darwin"),
        showOverFullScreen: true,
      });
      h.lifecycle.initialize();
      await h.lifecycle.handleAction({ type, value } as never);

      expect(h.store.save).toHaveBeenCalledWith(
        expect.objectContaining(expected),
      );
      expect(h.controller.setSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          ...expected,
          showOverFullScreen: true,
        }),
      );
      expect(h.overlay.setFullScreenVisibility).toHaveBeenLastCalledWith(true);
      expect(h.tray.update).toHaveBeenLastCalledWith(
        expect.objectContaining(expected),
      );
    },
  );

  it("does not apply a delayed save after quit destroys runtime objects", async () => {
    const h = harness();
    let release: (() => void) | undefined;
    h.store.save.mockImplementation(
      async (next: AppSettings) =>
        await new Promise<void>((resolve) => {
          release = () => {
            h.setValue(next);
            resolve();
          };
        }),
    );

    const pending = h.lifecycle.handleAction({
      type: "set-speed",
      value: 150,
    });
    h.lifecycle.quit();
    release?.();
    await pending;

    expect(h.controller.setSettings).not.toHaveBeenCalled();
    expect(h.overlay.setFullScreenVisibility).not.toHaveBeenCalled();
    expect(h.tray.update).not.toHaveBeenCalled();
  });

  it("rolls back a delayed login-item transaction after quitting", async () => {
    const h = harness({
      ...defaultSettings("darwin"),
      launchAtLogin: false,
    });
    let release: (() => void) | undefined;
    h.store.save.mockImplementationOnce(
      async (next: AppSettings) =>
        await new Promise<void>((resolve) => {
          release = () => {
            h.setValue(next);
            resolve();
          };
        }),
    );
    h.store.save.mockImplementation(async (next: AppSettings) => {
      h.setValue(next);
    });

    const pending = h.lifecycle.patchSettings({ launchAtLogin: true });
    await Promise.resolve();
    h.lifecycle.quit();
    expect(h.quitApp).not.toHaveBeenCalled();
    release?.();
    await expect(pending).resolves.toEqual({ ok: false, error: "quitting" });

    expect(h.login).toHaveBeenNthCalledWith(1, true);
    expect(h.store.save).toHaveBeenCalledTimes(2);
    expect(h.store.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ launchAtLogin: false }),
    );
    expect(h.login).toHaveBeenNthCalledWith(2, false);
    expect(h.controller.setSettings).not.toHaveBeenCalled();
    await h.lifecycle.whenIdle();
    expect(h.quitApp).toHaveBeenCalledOnce();
  });
});
