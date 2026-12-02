import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("approved cat artwork", () => {
  it("preserves the approved source hashes", () => {
    const manifest = JSON.parse(
      readFileSync("artwork/source-manifest.json", "utf8"),
    );
    const digest = (path: string) =>
      createHash("sha256").update(readFileSync(path)).digest("hex");

    expect(digest("artwork/source/cat-poses.svg")).toBe(
      manifest.catPosesSha256,
    );
    expect(digest("artwork/source/05-turn.svg")).toBe(manifest.turnSha256);
    expect(digest("artwork/visual-spec.md")).toBe(manifest.visualSpecSha256);
  });

  it("uses inline Deskflow-derived Cat vectors without runtime image assets", () => {
    const html = readFileSync("src/renderer/index.html", "utf8");
    expect(html).toContain('id="cat-moving-near"');
    expect(html).toContain('id="cat-idle-near"');
    expect(html).not.toMatch(/<img\b/i);
    expect(existsSync("src/renderer/assets")).toBe(false);
  });
});
