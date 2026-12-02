import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("renderer security", () => {
  it("has no inline script, no remote content, and denies connect", () => {
    const html = readFileSync("src/renderer/index.html", "utf8");
    const css = readFileSync("src/renderer/index.css", "utf8");
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("script-src 'self'");
    expect(html).not.toMatch(/<script(?![^>]+src=)/i);
    expect(html).not.toMatch(/(?:src|href)=["']https?:/i);
    expect(html).toMatch(/<svg\s+id="followmeow-cat"/);
    expect(html).toContain('id="cat-moving-near"');
    expect(html).toContain('id="cat-idle-near"');
    expect(html).toContain('id="cat-glyph-body-clip-path"');
    expect(html).toContain('id="cat-glyph-box-clip-rect"');
    expect(html).toContain('id="cat-glyph-previous"');
    expect(html).toContain('id="cat-glyph-current"');
    expect(html).not.toContain('id="followmeow-glyph"');
    expect(html).not.toMatch(/<img\b/i);
    expect(html).not.toMatch(/assets\/cat-(?:idle|walk|run|turn)/i);
    expect(css).not.toMatch(/#cat-halo\s*\{[^}]*fill:\s*none/);
    expect(css).not.toContain("data-fading");
  });
});
