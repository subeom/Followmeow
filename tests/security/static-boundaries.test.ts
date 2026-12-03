import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(directory, entry.name))
      : [join(directory, entry.name)],
  );
}

describe("privacy source boundary", () => {
  it("contains no forbidden privileged or network API", () => {
    const allPaths = files("src").filter((path) => !path.endsWith(".png"));
    const source = allPaths.map((path) => readFileSync(path, "utf8")).join("\n");
    expect(source).not.toMatch(
      /\bfetch\s*\(|XMLHttpRequest|WebSocket|node:http|node:https|globalShortcut|robotjs|accessibility|AXUIElement|CGEventTap|keycode|shell\.openExternal/,
    );
    const nonMainClipboardFiles = allPaths.filter(
      (path) =>
        path !== join("src", "main", "clipboard-observer.ts") &&
        path !== join("src", "main", "index.ts"),
    );
    for (const path of nonMainClipboardFiles) {
      expect(readFileSync(path, "utf8"), path).not.toMatch(
        /\belectron\b[\s\S]*\bclipboard\b|\bclipboard\.(read|write|availableFormats|clear)/,
      );
    }
  });

  it("allows only the two preload IPC messages", () => {
    const preload = readFileSync("src/preload/index.ts", "utf8");
    expect(
      [...preload.matchAll(/"(followmeow:[^"]+)"/g)]
        .map((match) => match[1])
        .sort(),
    ).toEqual(["followmeow:frame", "followmeow:renderer-ready"]);
  });
});
