import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("project notices", () => {
  const files = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? files(join(directory, entry.name))
        : [join(directory, entry.name)],
    );

  it("keeps GPL and required attribution text", () => {
    const license = readFileSync("LICENSE", "utf8");
    const notices = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");
    const notice = readFileSync("NOTICE", "utf8");
    expect(license).toContain("GNU GENERAL PUBLIC LICENSE");
    expect(notices).toContain("Deskflow");
    expect(notices).toContain(
      "subeomlee-microsoft-korean-input-cursor-indicator",
    );
    expect(notice).toContain("subeomlee");
    expect(notice).toContain("cat-poses.svg");
  });

  it("states automatic and manual language privacy boundaries", () => {
    const privacy = readFileSync("PRIVACY.md", "utf8");
    expect(privacy).toContain("automatic");
    expect(privacy).toContain("manual override");
    expect(privacy).toContain("does not read field text or key events");
    expect(privacy).toContain("Accessibility");
    expect(privacy).toContain("no network");
  });

  it("binds the Deskflow-derived Cat assets to v2.0.32", () => {
    const manifest = JSON.parse(
      readFileSync(
        "artwork/source/deskflow-v2.0.32/source-manifest.json",
        "utf8",
      ),
    );
    expect(manifest).toMatchObject({
      upstream: "deskflow",
      revision: "6755739860769c57861d2ac964dff03d340056d4",
      tag: "v2.0.32",
    });
    expect(manifest.paths).toEqual(
      expect.arrayContaining([
        "src/lib/gui/input/MacInputIndicatorCatArtwork.h",
        "src/lib/gui/input/InputIndicatorGeometry.cpp",
        "src/lib/gui/input/MacInputIndicatorPanel.mm",
      ]),
    );
    expect(manifest.copiedRuntimeCode).toBe(false);
    expect(readFileSync("THIRD_PARTY_NOTICES.md", "utf8")).toContain(
      "6755739860769c57861d2ac964dff03d340056d4",
    );
  });

  it("documents an honest four-platform release gate", () => {
    const smoke = readFileSync("docs/release-smoke-checklist.md", "utf8");
    for (const target of [
      "macOS x64",
      "macOS arm64",
      "Windows x64",
      "Windows arm64",
    ]) {
      expect(smoke).toContain(target);
    }
    expect(smoke).toContain("cross-packaging is not native runtime proof");
    expect(readFileSync("README.md", "utf8")).toContain(
      "control full-screen visibility on macOS only",
    );
  });

  it("marks authored production source with SPDX", () => {
    const sourceFiles = [
      ...files("src").filter((path) => path.endsWith(".ts")),
      ...readdirSync("scripts").map((name) => join("scripts", name)),
      "resources/mac-input-language.jxa",
      "resources/win-input-language.ps1",
    ];
    for (const path of sourceFiles) {
      const source = readFileSync(path, "utf8");
      expect(source, path).toContain("SPDX-License-Identifier: GPL-2.0-only");
    }
  });
});
