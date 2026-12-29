import { describe, expect, it } from "vitest";
import {
  applySettingsPatch,
  decodeSettings,
  defaultSettings,
} from "../../src/domain/settings";
import { ALTERNATE_COMPANIONS, ART_STYLES } from "../../src/domain/companion-art";

describe("settings", () => {
  it("uses platform defaults and automatic language mode", () => {
    expect(defaultSettings("darwin")).toMatchObject({
      catSizePercent: 50,
      cursorGapDip: 7,
      opacityPercent: 100,
      showOverFullScreen: true,
    });
    expect(defaultSettings("win32").showOverFullScreen).toBe(false);
    expect(defaultSettings("darwin").languageMode).toBe("automatic");
    expect(defaultSettings("darwin").catSizePercent).toBe(50);
    expect(defaultSettings("darwin").catColor).toBe("auto");
    expect(defaultSettings("darwin").companionStyle).toBe("cat");
    expect(defaultSettings("darwin").clipboardReaction).toBe(true);
    expect(defaultSettings("darwin").cursorPlacement).toBe("auto");
  });

  it("validates each known key independently", () => {
    const result = decodeSettings(
      {
        enabled: false,
        languageMode: "한",
        followSpeedPercent: 126,
        showOverFullScreen: "yes",
        launchAtLogin: true,
        motionPolicy: "fancy",
        catSizePercent: 125,
        opacityPercent: 75,
        cursorGapDip: 10,
        unexpected: 1,
      },
      "darwin",
    );

    expect(result.settings).toEqual({
      ...defaultSettings("darwin"),
      enabled: false,
      languageMode: "한",
      followSpeedPercent: 126,
      catSizePercent: 125,
      opacityPercent: 75,
      cursorGapDip: 10,
      launchAtLogin: true,
    });
    expect(result.warnings).toEqual([
      "unknown-key:unexpected",
      "invalid-key:showOverFullScreen",
      "invalid-key:motionPolicy",
    ]);
  });

  it("accepts only integer speed and supported language values", () => {
    expect(
      decodeSettings({ followSpeedPercent: 74.9 }, "win32").settings
        .followSpeedPercent,
    ).toBe(100);
    expect(
      decodeSettings({ followSpeedPercent: 151 }, "win32").settings
        .followSpeedPercent,
    ).toBe(100);
    expect(
      decodeSettings({ followSpeedPercent: 125 }, "win32").settings
        .followSpeedPercent,
    ).toBe(125);
    expect(
      decodeSettings({ languageMode: "guess" }, "darwin").settings.languageMode,
    ).toBe("automatic");
    expect(
      decodeSettings({ catSizePercent: 50, cursorPlacement: "topLeft" }, "darwin")
        .settings,
    ).toMatchObject({
      catSizePercent: 50,
      cursorPlacement: "topLeft",
    });

    expect(
      decodeSettings({ companionStyle: "copilot" }, "darwin").settings
        .companionStyle,
    ).toBe("copilot");
    expect(
      decodeSettings({ companionStyle: "dog" }, "darwin").warnings,
    ).toEqual(["invalid-key:companionStyle"]);
  });

  it.each(ALTERNATE_COMPANIONS)(
    "accepts the %s companion style",
    (companionStyle) => {
      expect(
        decodeSettings({ companionStyle }, "darwin").settings.companionStyle,
      ).toBe(companionStyle);
      expect(
        decodeSettings({ companionStyle }, "darwin").warnings,
      ).toEqual([]);
    },
  );

  it("switches and validates the animation style", () => {
    expect(decodeSettings({}, "darwin").settings.artStyle).toBe("classic");
    let settings = defaultSettings("darwin");
    for (const artStyle of [...ART_STYLES, "classic"] as const) {
      const result = applySettingsPatch(settings, { artStyle }, "darwin");
      expect(result.warnings).toEqual([]);
      expect(result.settings.artStyle).toBe(artStyle);
      settings = result.settings;
    }
    expect(decodeSettings({ artStyle: "mosaic" }, "darwin").warnings).toEqual([
      "invalid-key:artStyle",
    ]);
  });

  it("migrates missing appearance and placement keys to v0.3 defaults", () => {
    const decoded = decodeSettings(
      {
        enabled: true,
        languageMode: "automatic",
        followSpeedPercent: 100,
        opacityPercent: 75,
        cursorGapDip: 4,
        showOverFullScreen: true,
        launchAtLogin: false,
        motionPolicy: "system",
      },
      "darwin",
    );
    expect(decoded.settings.catSizePercent).toBe(50);
    expect(decoded.settings.cursorPlacement).toBe("auto");
    expect(decoded.warnings).toEqual([]);
  });

  it("accepts only approved appearance presets", () => {
    expect(
      decodeSettings(
        {
          catSizePercent: 125,
          opacityPercent: 90,
          cursorGapDip: 24,
        },
        "darwin",
      ).settings,
    ).toMatchObject({
      catSizePercent: 125,
      opacityPercent: 90,
      cursorGapDip: 4,
    });

    const invalid = decodeSettings(
      {
        catSizePercent: 120,
        opacityPercent: 80,
        cursorGapDip: 25,
      },
      "darwin",
    );
    expect(invalid.settings).toMatchObject({
      catSizePercent: 50,
      opacityPercent: 100,
      cursorGapDip: 7,
    });
    expect(invalid.warnings).toEqual([
      "invalid-key:catSizePercent",
      "invalid-key:cursorGapDip",
      "invalid-key:opacityPercent",
    ]);
  });

  it("preserves an explicit valid 75% saved setting", () => {
    expect(
      decodeSettings({ catSizePercent: 75 }, "darwin").settings.catSizePercent,
    ).toBe(75);
  });

  it.each([
    [24, 4],
    [34, 7],
    [48, 10],
  ] as const)(
    "migrates legacy Deskflow cursor gap %s to %s",
    (legacy, canonical) => {
      const decoded = decodeSettings(
        { cursorGapDip: legacy },
        "darwin",
      );
      expect(decoded.settings.cursorGapDip).toBe(canonical);
      expect(decoded.warnings).toEqual([]);
    },
  );

  it("applies exactly one validated settings patch at a time", () => {
    const current = defaultSettings("darwin");
    const updated = applySettingsPatch(
      current,
      { cursorPlacement: "bottomRight" },
      "darwin",
    );
    expect(updated.settings).toEqual({
      ...current,
      cursorPlacement: "bottomRight",
    });
    expect(updated.warnings).toEqual([]);

    expect(
      applySettingsPatch(
        current,
        {
          cursorPlacement: "topLeft",
          catSizePercent: 50,
        },
        "darwin",
      ).warnings,
    ).toEqual(["invalid-patch"]);
    expect(
      applySettingsPatch(
        current,
        { cursorPlacement: "sideways" },
        "darwin",
      ).warnings,
    ).toEqual(["invalid-key:cursorPlacement"]);

    const ginger = applySettingsPatch(
      current,
      { catColor: "ginger" },
      "darwin",
    );
    expect(ginger.settings.catColor).toBe("ginger");
    expect(ginger.warnings).toEqual([]);
    expect(
      applySettingsPatch(
        current,
        { catColor: "neon-rainbow" },
        "darwin",
      ).warnings,
    ).toEqual(["invalid-key:catColor"]);
  });
});
