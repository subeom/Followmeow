import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { SettingsWindow } from "../../src/main/settings-window";

function fakeWindow() {
  const events = new Map<string, () => void>();
  return {
    loadFile: vi.fn().mockResolvedValue(undefined),
    show: vi.fn(),
    focus: vi.fn(),
    destroy: vi.fn(),
    isDestroyed: vi.fn(() => false),
    webContents: {
      send: vi.fn(),
      on: vi.fn(),
      setWindowOpenHandler: vi.fn(),
      session: {
        setPermissionRequestHandler: vi.fn(),
        setPermissionCheckHandler: vi.fn(),
      },
    },
    on: vi.fn((name: string, handler: () => void) => {
      events.set(name, handler);
    }),
    emit(name: string) {
      events.get(name)?.();
    },
  };
}

describe("settings window", () => {
  it("reuses and focuses one window for repeated tray requests", async () => {
    const first = fakeWindow();
    const factory = vi.fn(() => first as never);
    const settings = {
      settings: defaultSettings("darwin"),
      platform: "darwin" as const,
    };
    const window = new SettingsWindow(
      factory,
      "/app/dist/settings/index.html",
    );

    await window.open(settings);
    await window.open(settings);

    expect(factory).toHaveBeenCalledOnce();
    expect(first.show).toHaveBeenCalledTimes(2);
    expect(first.focus).toHaveBeenCalledOnce();
    expect(first.webContents.send).toHaveBeenLastCalledWith(
      "followmeow:settings-snapshot",
      settings,
    );
  });

  it("recreates a closed window and destroys it on app quit", async () => {
    const first = fakeWindow();
    const second = fakeWindow();
    const factory = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(second);
    const settings = {
      settings: defaultSettings("win32"),
      platform: "win32" as const,
    };
    const window = new SettingsWindow(
      factory,
      "/app/dist/settings/index.html",
    );

    await window.open(settings);
    first.emit("closed");
    await window.open(settings);
    expect(factory).toHaveBeenCalledTimes(2);
    window.destroy();
    expect(second.destroy).toHaveBeenCalledOnce();
  });

  it("pushes validated snapshots and denies browser surface access", async () => {
    const native = fakeWindow();
    const window = new SettingsWindow(
      () => native as never,
      "/app/dist/settings/index.html",
    );
    const snapshot = {
      settings: {
        ...defaultSettings("darwin"),
        cursorPlacement: "topLeft" as const,
      },
      platform: "darwin" as const,
    };
    await window.open(snapshot);
    window.update(snapshot);

    const popup = native.webContents.setWindowOpenHandler.mock.calls[0]?.[0];
    expect(popup?.()).toEqual({ action: "deny" });
    const permission =
      native.webContents.session.setPermissionRequestHandler.mock.calls[0]?.[0];
    const grant = vi.fn();
    permission?.({}, "media", grant);
    expect(grant).toHaveBeenCalledWith(false);
    expect(native.webContents.send).toHaveBeenCalledTimes(2);
  });
});
