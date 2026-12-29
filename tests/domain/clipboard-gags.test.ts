import { describe, expect, it } from "vitest";
import {
  CLIPBOARD_GAGS,
  GAG_DURATION_MS,
  gagPose,
  pickClipboardGag,
  REST_GAG_POSE,
} from "../../src/domain/clipboard-gags";
import { gagMarkup } from "../../src/renderer/gag-art";
import { ART_STYLE_CHOICES } from "../../src/domain/companion-art";

describe("copy routines", () => {
  it("picks a fitting routine and varies it between copies", () => {
    expect(pickClipboardGag("secret", "light", 3)).toBe("boxHide");
    expect(pickClipboardGag("fish", "medium", 0)).toBe("fishBonk");
    expect(pickClipboardGag("scroll", "heavy", 0)).toBe("sneeze");
    expect(pickClipboardGag("code", "light", 0)).not.toBe(
      pickClipboardGag("code", "light", 1),
    );
    expect(pickClipboardGag("none", "none", 0)).toBeNull();
  });

  it.each(CLIPBOARD_GAGS)("%s starts and ends at rest", (kind) => {
    const end = GAG_DURATION_MS[kind];
    expect(gagPose(kind, 0)).toBe(REST_GAG_POSE);
    expect(gagPose(kind, end)).toBe(REST_GAG_POSE);
    const almost = gagPose(kind, end - 1);
    for (const key of ["dx", "dy", "lean"] as const) {
      expect(almost[key]).toBeCloseTo(0, 1);
    }
    for (const key of ["sx", "sy", "alpha"] as const) {
      expect(almost[key]).toBeCloseTo(1, 1);
    }
  });

  it("hides the companion only while the box is over it", () => {
    expect(gagPose("boxHide", 1_000).alpha).toBe(0);
    expect(gagPose("boxHide", 2_100).alpha).toBe(1);
  });

  it.each(CLIPBOARD_GAGS)("draws %s props in every style, mirrored when facing left", (kind) => {
    const middle = GAG_DURATION_MS[kind] * 0.5;
    for (const style of ART_STYLE_CHOICES) {
      const right = gagMarkup(kind, middle, { facesRight: true, glyph: "한", style });
      const left = gagMarkup(kind, middle, { facesRight: false, glyph: "한", style });
      expect(right).toContain("<");
      // The page's security policy forbids inline styles.
      expect(right).not.toContain("style=");
      expect(left).not.toBe(right);
    }
    expect(gagMarkup(kind, GAG_DURATION_MS[kind], {
      facesRight: true,
      glyph: "A",
      style: "classic",
    })).toBe("");
  });

  it("keeps the input language readable on the box", () => {
    expect(
      gagMarkup("boxHide", 1_000, { facesRight: false, glyph: "한", style: "classic" }),
    ).toContain(">한</text>");
  });
});
