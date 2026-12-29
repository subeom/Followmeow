import { describe, expect, it } from "vitest";
import { defaultSettings } from "../../src/domain/settings";
import { buildTrayMenuModel } from "../../src/main/tray";

describe("tray menu model", () => {
  it("has stable menu order and selected radio values", () => {
    const menu = buildTrayMenuModel(
      "0.1.0",
      {
        ...defaultSettings("darwin"),
        languageMode: "한",
        followSpeedPercent: 125,
        motionPolicy: "reduced",
      },
      "darwin",
    );

    expect(menu.map((item) => item.label)).toEqual([
      "Followmeow 0.1.0",
      "Enable Followmeow",
      "separator",
      "Gallery…",
      "Companion",
      "Animation style",
      "Torso label",
      "Follow speed",
      "Cat size",
      "Cat color",
      "Opacity",
      "Cursor distance",
      "Cursor position",
      "Clipboard comedy",
      "Reduce motion",
      "Show over full screen",
      "Launch at login",
      "separator",
      "Settings…",
      "About Followmeow",
      "Quit",
    ]);
    expect(
      menu
        .find((item) => item.label === "Companion")
        ?.items?.map((item) => item.label),
    ).toEqual([
      "Cat",
      "Copilot (2026)",
      "Fox",
      "Bunny",
      "Penguin",
      "Owl",
      "Dragon",
      "Robot",
      "Ghost",
      "Jellyfish",
      "Axolotl",
      "Hummingbird",
    ]);
    expect(
      menu
        .find((item) => item.label === "Companion")
        ?.items?.find((item) => item.label === "Cat")?.checked,
    ).toBe(true);
    expect(
      menu
        .find((item) => item.label === "Companion")
        ?.items?.find((item) => item.label === "Hummingbird")?.action,
    ).toEqual({ type: "set-companion-style", value: "hummingbird" });
    expect(
      menu
        .find((item) => item.label === "Torso label")
        ?.items?.map((item) => item.label),
    ).toEqual(["Automatic", "Hidden", "A", "한"]);
    expect(
      menu
        .find((item) => item.label === "Torso label")
        ?.items?.find((item) => item.label === "한")?.checked,
    ).toBe(true);
    expect(
      menu
        .find((item) => item.label === "Follow speed")
        ?.items?.find((item) => item.label === "Playful (125%)")?.checked,
    ).toBe(true);
    expect(
      menu
        .find((item) => item.label === "Cat size")
        ?.items?.map((item) => item.label),
    ).toEqual(["50%", "75%", "100%", "125%", "150%"]);
    expect(
      menu
        .find((item) => item.label === "Opacity")
        ?.items?.map((item) => item.label),
    ).toEqual(["50%", "75%", "90%", "100%"]);
    expect(
      menu
        .find((item) => item.label === "Cursor distance")
        ?.items?.map((item) => item.label),
    ).toEqual(["Close (4)", "Normal (7)", "Far (10)"]);
    const gapItems = menu
      .find((item) => item.label === "Cursor distance")
      ?.items;
    expect(gapItems?.map((item) => item.action?.value)).toEqual([4, 7, 10]);
    expect(
      menu.find((item) => item.label === "Show over full screen"),
    ).toMatchObject({
      type: "checkbox",
      checked: true,
      action: { type: "set-full-screen", value: false },
    });

  });

  it("includes the 50% Cat size preset and placement submenu", () => {
    const menu = buildTrayMenuModel(
      "0.3.0",
      defaultSettings("darwin"),
      "darwin",
    );
    expect(
      menu
        .find((item) => item.label === "Cat size")
        ?.items?.map((item) => item.label),
    ).toEqual(["50%", "75%", "100%", "125%", "150%"]);
    expect(
      menu
        .find((item) => item.label === "Cat size")
        ?.items?.find((item) => item.label === "50%")?.checked,
    ).toBe(true);
    expect(
      menu
        .find((item) => item.label === "Cursor position")
        ?.items?.map((item) => item.label),
    ).toEqual([
      "Auto trail",
      "Top left",
      "Top right",
      "Bottom left",
      "Bottom right",
    ]);
  });

  it("checks automatic mode by default", () => {
    const menu = buildTrayMenuModel(
      "0.1.0",
      defaultSettings("win32"),
      "win32",
    );
    expect(
      menu
        .find((item) => item.label === "Torso label")
        ?.items?.find((item) => item.label === "Automatic")?.checked,
    ).toBe(true);
    expect(menu.map((item) => item.label)).not.toContain(
      "Show over full screen",
    );
  });

  it("switches the animation style, offering classic art to the Cat only", () => {
    const styleItems = (companionStyle: "cat" | "copilot" | "owl") =>
      buildTrayMenuModel(
        "0.1.0",
        { ...defaultSettings("darwin"), companionStyle, artStyle: "clay" },
        "darwin",
      ).find((item) => item.label === "Animation style")!.items!;
    const states = (companionStyle: "cat" | "copilot" | "owl") =>
      styleItems(companionStyle).map((item) => [
        item.label,
        item.checked,
        item.enabled,
      ]);

    expect(states("owl")).toEqual([
      ["Classic Cat (default)", false, false],
      ["Anime / Manga", false, true],
      ["Claymation", true, true],
      ["Sci-Fi Hologram", false, true],
      ["Watercolor", false, true],
      ["Oil Painting", false, true],
      ["Realistic", false, true],
      ["3D Cat Model (trial)", false, false],
    ]);
    expect(states("cat").map(([, checked, enabled]) => [checked, enabled]))
      .toEqual([
        [false, true],
        [false, true],
        [true, true],
        [false, true],
        [false, true],
        [false, true],
        [false, true],
        [false, true],
      ]);
    expect(styleItems("cat")[0]!.action).toEqual({
      type: "set-art-style",
      value: "classic",
    });
    expect(styleItems("copilot").some((item) => item.enabled)).toBe(false);
  });

  it("checks selected appearance and distance presets", () => {
    const menu = buildTrayMenuModel(
      "0.1.0",
      {
        ...defaultSettings("darwin"),
        catSizePercent: 150,
        opacityPercent: 90,
        cursorGapDip: 4,
      },
      "darwin",
    );

    expect(
      menu
        .find((item) => item.label === "Cat size")
        ?.items?.find((item) => item.label === "150%")?.checked,
    ).toBe(true);
    expect(
      menu
        .find((item) => item.label === "Opacity")
        ?.items?.find((item) => item.label === "90%")?.checked,
    ).toBe(true);
    expect(
      menu
        .find((item) => item.label === "Cursor distance")
        ?.items?.find((item) => item.label === "Close (4)")?.checked,
    ).toBe(true);
  });
});
