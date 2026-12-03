import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("repository baseline", () => {
  it("uses a JS-only development dependency toolchain", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8")) as {
      version: string;
      dependencies?: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(manifest.version).toBe("0.4.5");
    expect(manifest.dependencies).toBeUndefined();
    expect(Object.keys(manifest.devDependencies).sort()).toEqual(
      expect.arrayContaining(["electron", "electron-builder", "typescript", "vitest"]),
    );
  });

  it("documents the synchronized Deskflow Cat release", () => {
    const readme = readFileSync("README.md", "utf8");
    const releaseNotes = readFileSync("docs/RELEASE_NOTES.md", "utf8");
    expect(readme).toContain("Deskflow v2.0.32");
    expect(releaseNotes).toContain("0.4.5");
    expect(releaseNotes).toContain("320 ms");
    expect(releaseNotes).toContain("inline SVG");
  });

  it("enables the required strict TypeScript checks", () => {
    const config = JSON.parse(readFileSync("tsconfig.json", "utf8"));
    expect(config.compilerOptions.strict).toBe(true);
    expect(config.compilerOptions.noUncheckedIndexedAccess).toBe(true);
    expect(config.compilerOptions.exactOptionalPropertyTypes).toBe(true);
  });
});
