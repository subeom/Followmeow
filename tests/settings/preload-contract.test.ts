import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("settings preload contract", () => {
  it("exposes only narrow settings snapshot and patch APIs", () => {
    const source = readFileSync("src/preload/settings.ts", "utf8");
    expect(source).toContain("getSnapshot");
    expect(source).toContain("update");
    expect(source).toContain("onSnapshot");
    expect(source).not.toMatch(/\bipcRenderer\.send\b|\bipcRenderer\.invoke\([^)]*channel/);
    expect(source).not.toMatch(/contextBridge\.\S*ipcRenderer/);
  });
});
