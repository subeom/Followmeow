// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  CAT_ONLY_STYLES,
  rigArtStyle,
  type ArtStyleChoice,
} from "../domain/companion-art";
import type { CatColorPreset, CompanionStyle } from "../domain/types";
import type {
  SettingsPatch,
  SettingsSnapshot,
  SettingsUpdateResult,
} from "../domain/settings";

export type SettingsBridge = Readonly<{
  getSnapshot(): Promise<SettingsSnapshot>;
  update(patch: SettingsPatch): Promise<SettingsUpdateResult>;
  onSnapshot(listener: (snapshot: SettingsSnapshot) => void): () => void;
}>;

declare global {
  interface Window {
    followmeowSettings: SettingsBridge;
  }
}

export async function mountSettingsWindow(
  document: Document,
  bridge: SettingsBridge = window.followmeowSettings,
): Promise<void> {
  const form = document.querySelector<HTMLFormElement>("#settings-form");
  const error = document.querySelector<HTMLElement>("#settings-error");
  if (form === null || error === null) {
    throw new Error("Followmeow settings DOM is incomplete");
  }
  const settingsForm = form;

  let snapshot = await bridge.getSnapshot();
  renderSnapshot(snapshot);
  bridge.onSnapshot((nextSnapshot) => {
    snapshot = nextSnapshot;
    renderSnapshot(snapshot);
  });

  form.addEventListener("change", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const patch = controlPatch(target);
    if (patch === null) {
      return;
    }
    setDisabled(true);
    error.textContent = "";
    try {
      const result = await bridge.update(patch);
      if (!result.ok) {
        error.textContent = result.error;
        renderSnapshot(snapshot);
        return;
      }
      snapshot = result.snapshot;
      renderSnapshot(snapshot);
    } catch {
      error.textContent = "settings-save-failed";
      renderSnapshot(snapshot);
    } finally {
      setDisabled(false);
    }
  });

  function setDisabled(disabled: boolean): void {
    const companion = snapshot.settings.companionStyle;
    for (const control of Array.from(
      settingsForm.querySelectorAll<HTMLInputElement>("input"),
    )) {
      control.disabled =
        disabled ||
        (companion === "copilot" && control.name === "catColor") ||
        (control.name === "artStyle" &&
          !offersStyle(companion, control.value));
    }
  }

  function renderSnapshot(next: SettingsSnapshot): void {
    const companion = next.settings.companionStyle;
    setValue("companionStyle", companion);
    // Show the style the companion is actually drawn in.
    setValue(
      "artStyle",
      companion === "copilot"
        ? ""
        : (rigArtStyle(companion, next.settings.artStyle) ?? "classic"),
    );
    const styleFieldset =
      settingsForm.querySelector<HTMLFieldSetElement>(".style-fieldset");
    if (styleFieldset) {
      styleFieldset.classList.toggle("is-dimmed", companion === "copilot");
      for (const styleInput of Array.from(
        styleFieldset.querySelectorAll<HTMLInputElement>('[name="artStyle"]'),
      )) {
        styleInput.disabled = !offersStyle(companion, styleInput.value);
      }
    }
    setValue("catSizePercent", String(next.settings.catSizePercent));
    setValue("catColor", next.settings.catColor);
    const colorFieldset =
      settingsForm.querySelector<HTMLFieldSetElement>(".color-fieldset");
    if (colorFieldset) {
      const isCopilot = next.settings.companionStyle === "copilot";
      colorFieldset.classList.toggle("is-dimmed", isCopilot);
      for (const colorInput of Array.from(
        colorFieldset.querySelectorAll<HTMLInputElement>('[name="catColor"]'),
      )) {
        colorInput.disabled = isCopilot;
      }
    }
    setValue("opacityPercent", String(next.settings.opacityPercent));
    setValue("cursorGapDip", String(next.settings.cursorGapDip));
    setValue("cursorPlacement", next.settings.cursorPlacement);
    setChecked("clipboardReaction", next.settings.clipboardReaction);
    setChecked("reducedMotion", next.settings.motionPolicy === "reduced");
    setChecked("launchAtLogin", next.settings.launchAtLogin);
    setChecked("showOverFullScreen", next.settings.showOverFullScreen);
    const fullScreen =
      settingsForm.querySelector<HTMLInputElement>(
        '[name="showOverFullScreen"]',
      )
        ?.closest("label");
    if (next.platform !== "darwin" && fullScreen) {
      fullScreen.hidden = true;
    }
  }

  function setValue(name: string, value: string): void {
    for (const input of Array.from(
      settingsForm.querySelectorAll<HTMLInputElement>(
        `[name="${name}"]`,
      ),
    )) {
      input.checked = input.value === value;
    }
  }

  function setChecked(name: string, checked: boolean): void {
    const input = settingsForm.querySelector<HTMLInputElement>(
      `[name="${name}"]`,
    );
    if (input) {
      input.checked = checked;
    }
  }
}

// Copilot has no styles; only the Cat also has its classic art and the trial
// 3D model.
function offersStyle(companion: CompanionStyle, style: string): boolean {
  return (
    companion !== "copilot" &&
    (!CAT_ONLY_STYLES.includes(style as ArtStyleChoice) || companion === "cat")
  );
}

function controlPatch(input: HTMLInputElement): SettingsPatch | null {
  switch (input.name) {
    case "companionStyle":
      return { companionStyle: input.value as CompanionStyle };
    case "artStyle":
      return { artStyle: input.value as ArtStyleChoice };
    case "catSizePercent":
      return { catSizePercent: Number(input.value) as 50 | 75 | 100 | 125 | 150 };
    case "catColor":
      return { catColor: input.value as CatColorPreset };
    case "opacityPercent":
      return { opacityPercent: Number(input.value) as 50 | 75 | 90 | 100 };
    case "cursorGapDip":
      return { cursorGapDip: Number(input.value) as 4 | 7 | 10 };
    case "cursorPlacement":
      return {
        cursorPlacement: input.value as
          | "auto"
          | "topLeft"
          | "topRight"
          | "bottomLeft"
          | "bottomRight",
      };
    case "clipboardReaction":
      return { clipboardReaction: input.checked };
    case "reducedMotion":
      return { motionPolicy: input.checked ? "reduced" : "system" };
    case "launchAtLogin":
      return { launchAtLogin: input.checked };
    case "showOverFullScreen":
      return { showOverFullScreen: input.checked };
    default:
      return null;
  }
}

if (typeof window !== "undefined" && window.followmeowSettings) {
  void mountSettingsWindow(document);
}
