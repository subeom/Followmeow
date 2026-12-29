import {
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { SettingsStore } from "../../src/main/settings-store";

describe("settings store", () => {
  it("round-trips a valid change with an atomic rename", async () => {
    const directory = await mkdtemp(join(tmpdir(), "followmeow-settings-"));
    const store = new SettingsStore(join(directory, "settings.json"), "darwin");
    await store.load();
    await store.save({
      ...store.value,
      enabled: false,
      languageMode: "A",
    });

    const saved = JSON.parse(
      await readFile(join(directory, "settings.json"), "utf8"),
    );
    expect(saved.enabled).toBe(false);
    expect(saved.languageMode).toBe("A");
  });

  it("starts an older file's unchosen anime default on the Classic Cat", async () => {
    const directory = await mkdtemp(join(tmpdir(), "followmeow-settings-"));
    const path = join(directory, "settings.json");
    const storedStyle = async (contents: object) => {
      await writeFile(path, JSON.stringify(contents), "utf8");
      const store = new SettingsStore(path, "darwin");
      expect(await store.load()).toEqual([]);
      return store;
    };

    expect((await storedStyle({ artStyle: "anime" })).value.artStyle).toBe(
      "classic",
    );
    expect((await storedStyle({ artStyle: "clay" })).value.artStyle).toBe("clay");
    expect((await storedStyle({})).value.artStyle).toBe("classic");

    // Anime chosen in this build survives a restart.
    const store = await storedStyle({});
    await store.save({ ...store.value, artStyle: "anime" });
    const reloaded = new SettingsStore(path, "darwin");
    expect(await reloaded.load()).toEqual([]);
    expect(reloaded.value.artStyle).toBe("anime");
  });

  it("backs up malformed JSON once and loads defaults", async () => {
    const directory = await mkdtemp(join(tmpdir(), "followmeow-settings-"));
    const path = join(directory, "settings.json");
    await writeFile(path, "{broken", "utf8");
    const store = new SettingsStore(path, "win32");
    const warnings = await store.load();

    expect(store.value).toEqual(defaultSettings("win32"));
    expect(warnings).toContain("invalid-json");
    expect(await readFile(join(directory, "settings.invalid.json"), "utf8")).toBe(
      "{broken",
    );
  });
});
