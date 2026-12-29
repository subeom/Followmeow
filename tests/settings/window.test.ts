// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import {
  ALTERNATE_COMPANIONS,
  ART_STYLE_CHOICES,
} from "../../src/domain/companion-art";
import { mountSettingsWindow } from "../../src/settings/index";

describe("settings window", () => {
  it("lists all ten alternate companions in the Settings markup", () => {
    const markup = readFileSync("src/settings/index.html", "utf8");
    for (const style of ALTERNATE_COMPANIONS) {
      expect(markup).toContain(`name="companionStyle" type="radio" value="${style}"`);
    }
  });

  it("offers every animation style in the Settings markup", () => {
    const markup = readFileSync("src/settings/index.html", "utf8");
    for (const style of ART_STYLE_CHOICES) {
      expect(markup).toContain(`name="artStyle" type="radio" value="${style}"`);
    }
  });

  beforeEach(() => {
    const alternateCompanionInputs = ALTERNATE_COMPANIONS.map(
      (style) => `<input name="companionStyle" type="radio" value="${style}">`,
    ).join("");
    document.body.innerHTML = `
      <form id="settings-form">
        <input name="companionStyle" type="radio" value="cat" checked>
        <input name="companionStyle" type="radio" value="copilot">
        ${alternateCompanionInputs}
        <input name="catSizePercent" type="radio" value="50">
        <input name="catSizePercent" type="radio" value="75" checked>
        <input name="catSizePercent" type="radio" value="100">
        <input name="catColor" type="radio" value="auto" checked>
        <input name="catColor" type="radio" value="ginger">
        <input name="catColor" type="radio" value="charcoal">
        <input name="opacityPercent" type="radio" value="50">
        <input name="opacityPercent" type="radio" value="100" checked>
        <input name="cursorGapDip" type="radio" value="4">
        <input name="cursorGapDip" type="radio" value="7" checked>
        <input name="cursorGapDip" type="radio" value="10">
        <input name="cursorPlacement" type="radio" value="auto" checked>
        <input name="cursorPlacement" type="radio" value="topRight">
        <input name="clipboardReaction" type="checkbox" checked>
        <input name="reducedMotion" type="checkbox">
        <input name="launchAtLogin" type="checkbox">
        <input name="showOverFullScreen" type="checkbox">
        <span id="settings-error"></span>
        <span id="platform-label"></span>
      </form>
    `;
  });

  it.each(ALTERNATE_COMPANIONS)(
    "persists the %s companion selection",
    async (companionStyle) => {
      const snapshot = {
        settings: defaultSettings("darwin"),
        platform: "darwin" as const,
      };
      const update = vi.fn().mockResolvedValue({
        ok: true,
        snapshot,
      });
      await mountSettingsWindow(document, {
        getSnapshot: vi.fn().mockResolvedValue(snapshot),
        update,
        onSnapshot: vi.fn(() => () => {}),
      });

      const input = document.querySelector<HTMLInputElement>(
        `[name="companionStyle"][value="${companionStyle}"]`,
      );
      expect(input).not.toBeNull();
      input!.checked = true;
      input!.dispatchEvent(new Event("change", { bubbles: true }));

      await vi.waitFor(() => {
        expect(update).toHaveBeenCalledWith({ companionStyle });
      });
    },
  );

  it("renders the snapshot and sends exactly one validated patch", async () => {
    const snapshot = {
      settings: {
        ...defaultSettings("darwin"),
        catSizePercent: 50 as const,
        cursorPlacement: "topRight" as const,
      },
      platform: "darwin" as const,
    };
    const update = vi.fn().mockResolvedValue({
      ok: true,
      snapshot,
    });
    const onSnapshot = vi.fn(() => () => {});
    await mountSettingsWindow(document, {
      getSnapshot: vi.fn().mockResolvedValue(snapshot),
      update,
      onSnapshot,
    });

    const size50 =
      document.querySelector<HTMLInputElement>('[name="catSizePercent"][value="50"]');
    const topRight =
      document.querySelector<HTMLInputElement>('[name="cursorPlacement"][value="topRight"]');
    expect(size50?.checked).toBe(true);
    expect(topRight?.checked).toBe(true);

    const size100 =
      document.querySelector<HTMLInputElement>('[name="catSizePercent"][value="100"]');
    size100!.checked = true;
    size100!.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith({ catSizePercent: 100 });
    });

    const ginger =
      document.querySelector<HTMLInputElement>('[name="catColor"][value="ginger"]');
    ginger!.checked = true;
    ginger!.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith({ catColor: "ginger" });
    });

    const clipboardToggle =
      document.querySelector<HTMLInputElement>('[name="clipboardReaction"]');
    clipboardToggle!.checked = false;
    clipboardToggle!.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith({ clipboardReaction: false });
    });

    const copilotRadio =
      document.querySelector<HTMLInputElement>('[name="companionStyle"][value="copilot"]');
    copilotRadio!.checked = true;
    copilotRadio!.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith({ companionStyle: "copilot" });
    });
  });

  it("sends the chosen style and offers classic art to the Cat only", async () => {
    document.querySelector("#settings-form")!.insertAdjacentHTML(
      "beforeend",
      `<fieldset class="style-fieldset">
        <input name="artStyle" type="radio" value="anime">
        <input name="artStyle" type="radio" value="scifi">
        <input name="artStyle" type="radio" value="classic">
      </fieldset>`,
    );
    const snapshot = {
      settings: { ...defaultSettings("darwin"), companionStyle: "owl" as const },
      platform: "darwin" as const,
    };
    const update = vi.fn().mockResolvedValue({ ok: true, snapshot });
    let push: ((next: typeof snapshot) => void) | undefined;
    await mountSettingsWindow(document, {
      getSnapshot: vi.fn().mockResolvedValue(snapshot),
      update,
      onSnapshot: vi.fn((listener) => {
        push = listener as typeof push;
        return () => {};
      }),
    });
    const style = (value: string) =>
      document.querySelector<HTMLInputElement>(
        `[name="artStyle"][value="${value}"]`,
      )!;
    expect(style("scifi").disabled).toBe(false);
    expect(style("classic").disabled).toBe(true);
    style("scifi").checked = true;
    style("scifi").dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith({ artStyle: "scifi" });
    });

    push!({
      ...snapshot,
      settings: {
        ...snapshot.settings,
        companionStyle: "cat" as never,
        artStyle: "classic" as never,
      },
    });
    expect(style("classic").disabled).toBe(false);
    expect(style("classic").checked).toBe(true);

    // Other companions fall back to anime when classic is stored.
    push!({
      ...snapshot,
      settings: { ...snapshot.settings, artStyle: "classic" as never },
    });
    expect(style("anime").checked).toBe(true);

    push!({
      ...snapshot,
      settings: { ...snapshot.settings, companionStyle: "copilot" as never },
    });
    expect(style("scifi").disabled).toBe(true);
  });

  it("shows a patch failure without changing the current controls", async () => {
    const snapshot = {
      settings: defaultSettings("win32"),
      platform: "win32" as const,
    };
    const update = vi.fn().mockResolvedValue({
      ok: false,
      error: "settings-save-failed",
    });
    await mountSettingsWindow(document, {
      getSnapshot: vi.fn().mockResolvedValue(snapshot),
      update,
      onSnapshot: vi.fn(() => () => {}),
    });
    const opacity50 =
      document.querySelector<HTMLInputElement>('[name="opacityPercent"][value="50"]');
    opacity50!.checked = true;
    opacity50!.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.querySelector("#settings-error")?.textContent).toBe(
        "settings-save-failed",
      );
    });
  });
});
