// @vitest-environment jsdom

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { REST_CAT_FRAME } from "../helpers/cat-frame";

beforeAll(() => {
  execFileSync(process.execPath, ["scripts/bundle-runtime.mjs"], {
    cwd: process.cwd(),
    stdio: "pipe",
  });
  execFileSync(process.execPath, ["scripts/copy-static.mjs"], {
    cwd: process.cwd(),
    stdio: "pipe",
  });
});

describe("packaged browser runtime", () => {
  it("loads the renderer bundle without CommonJS globals and accepts a frame", async () => {
    const html = readFileSync("dist/renderer/index.html", "utf8");
    const css = readFileSync("dist/renderer/index.css", "utf8");
    document.open();
    document.write(html);
    document.close();
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);

    const ready = vi.fn();
    let onFrame: ((frame: unknown) => void) | undefined;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: false }),
    });
    Object.assign(window, {
      followmeow: {
        ready,
        onFrame(listener: (frame: unknown) => void) {
          onFrame = listener;
          return () => {};
        },
      },
    });

    expect(html).toContain('<script src="./index.bundle.js">');
    const bundle = readFileSync("dist/renderer/index.bundle.js", "utf8");
    expect(bundle).not.toMatch(/\brequire\s*\(/);
    expect(() => {
      vm.runInContext(
        bundle,
        vm.createContext({
          window,
          document,
          console,
          HTMLElement: window.HTMLElement,
          HTMLImageElement: window.HTMLImageElement,
        }),
      );
    }).not.toThrow();

    expect(ready).toHaveBeenCalledOnce();
    const cat = document.querySelector<SVGSVGElement>("#followmeow-cat");
    const near =
      document.querySelector<SVGPathElement>("#cat-idle-near");
    const pathWrites = vi.spyOn(near!, "setAttribute");
    const firstFrame = {
      kind: "show",
      sequence: 1,
      observedAtMs: 1,
      bounds: { x: 10, y: 20, width: 99, height: 93 },
      catSizePercent: 150,
      opacityPercent: 75,
      motion: "idle",
      facesRight: true,
      glyph: "A",
      phaseMs: 0,
      cat: REST_CAT_FRAME,
    };
    onFrame?.(firstFrame);
    expect(
      document.querySelector<HTMLElement>("#followmeow-canvas")?.dataset
        .visible,
    ).toBe("true");
    const canvas =
      document.querySelector<HTMLElement>("#followmeow-canvas");
    expect(canvas?.style.width).toBe("99px");
    expect(canvas?.style.height).toBe("93px");
    expect(canvas?.style.getPropertyValue("--followmeow-opacity")).toBe("0.75");
    expect(cat?.style.width).toBe("99px");
    expect(cat?.style.height).toBe("93px");
    expect(near?.getAttribute("d")).toMatch(/^M /);
    expect(
      document.querySelector("#cat-glyph-current")?.textContent,
    ).toBe("A");
    expect(
      document.querySelector<SVGTextElement>("#cat-glyph-current")?.getAttribute(
        "opacity",
      ),
    ).toBe("1");
    expect(
      document.querySelector<SVGTextElement>("#cat-glyph-current")?.getAttribute(
        "fill",
      ),
    ).toBe("#30425A");
    onFrame?.({
      ...firstFrame,
      sequence: 2,
      observedAtMs: 2,
    });
    const writesAfterFirst =
      pathWrites.mock.calls.filter(([name]) => name === "d").length;
    onFrame?.({
      ...firstFrame,
      sequence: 3,
      observedAtMs: 3,
      cat: {
        ...firstFrame.cat,
        reducedMotion: true,
      },
    });
    expect(
      document.querySelector<HTMLElement>("#followmeow-canvas")?.dataset
        .reducedMotion,
    ).toBe("true");
    onFrame?.({
      ...firstFrame,
      sequence: 4,
      observedAtMs: 4,
      glyph: "한",
      cat: {
        ...firstFrame.cat,
        previousGlyph: "A",
        sourceTransitionProgress: 0.25,
        haloColor: "#30425A",
        startleGlyph: "A",
        startle: {
          ...firstFrame.cat.startle,
          active: true,
          progress: 0.5,
          haloScale: 1.12,
          haloAlpha: 0.16,
        },
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 130));
    expect(
      document.querySelector("#cat-glyph-previous")?.textContent,
    ).toBe("A");
    expect(
      document.querySelector("#cat-glyph-current")?.textContent,
    ).toBe("한");
    expect(
      Number(
        document.querySelector<SVGTextElement>(
          "#cat-glyph-previous",
        )?.getAttribute("opacity"),
      ),
    ).toBe(0.75);
    expect(
      Number(
        document.querySelector<SVGTextElement>(
          "#cat-glyph-current",
        )?.getAttribute("opacity"),
      ),
    ).toBe(0.25);
    expect(
      document.querySelector<SVGPathElement>(
        "#cat-glyph-body-clip-path",
      )?.getAttribute("d"),
    ).toMatch(/^M /);
    const halo =
      document.querySelector<SVGPathElement>("#cat-halo");
    expect(halo?.getAttribute("fill")).toBe("#30425A");
    expect(Number(halo?.getAttribute("opacity"))).toBeGreaterThan(0);
    expect(halo?.getAttribute("filter")).toBe("url(#cat-halo-blur)");
    expect(
      pathWrites.mock.calls.filter(([name]) => name === "d"),
    ).toHaveLength(
      writesAfterFirst,
    );
    onFrame?.({
      ...firstFrame,
      sequence: 5,
      observedAtMs: 5,
      motion: "idle",
      cat: {
        ...firstFrame.cat,
        transition: {
          ...firstFrame.cat.transition,
          active: true,
          progress: 0.5,
          idleWeight: 0.5,
          movingState: "walk",
          targetIdle: true,
        },
      },
    });
    const movingNear =
      document.querySelector<SVGPathElement>("#cat-moving-near");
    const movingDetail =
      document.querySelector<SVGPathElement>("#cat-moving-detail");
    // Halfway into the sit the drawn side view is still the one on show.
    expect(movingNear!.getAttribute("d")).toMatch(/^M /);
    expect(movingDetail!.getAttribute("d")).toMatch(/^M /);
    expect(movingNear!.getAttribute("opacity")).toBe("1");
    expect(
      document.querySelector("#cat-idle-near")!.getAttribute("d"),
    ).toBe("");
    onFrame?.({
      kind: "hide",
      sequence: 5,
      observedAtMs: 6,
      reason: "stale-cursor",
    });
    expect(
      document.querySelector<HTMLElement>("#followmeow-canvas")?.dataset
        .visible,
    ).toBe("true");

    // A rigged companion switches the page over to its own canvas.
    Object.defineProperty(window.HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => null,
    });
    onFrame?.({
      ...firstFrame,
      sequence: 6,
      observedAtMs: 7,
      companionStyle: "fox",
      artStyle: "scifi",
      catColor: "auto",
    });
    const rigged = document.querySelector<HTMLCanvasElement>(
      "#alternate-companion-canvas",
    )!;
    expect(canvas?.dataset.rigged).toBe("true");
    expect(window.getComputedStyle(rigged).display).toBe("block");
    expect(window.getComputedStyle(cat!).display).toBe("none");
    expect(rigged.width).toBe(99);
    onFrame?.({
      kind: "hide",
      sequence: 7,
      observedAtMs: 8,
      reason: "stale-cursor",
    });
    expect(canvas?.dataset.visible).toBe("false");

    // A copy routine draws over the companion and stops with the overlay.
    const gagLayer = document.querySelector("#gag-layer")!;
    onFrame?.({
      ...firstFrame,
      sequence: 8,
      observedAtMs: 9,
      gag: { kind: "boxHide", id: 1 },
    });
    expect(gagLayer.querySelector("rect")).not.toBeNull();
    onFrame?.({
      kind: "hide",
      sequence: 9,
      observedAtMs: 10,
      reason: "disabled",
    });
    expect(gagLayer.innerHTML).toBe("");
  });
});

describe("packaged preload runtime", () => {
  it("is self-contained except for Electron and forwards only valid frames", () => {
    const bundle = readFileSync("dist/preload/index.bundle.cjs", "utf8");
    expect(bundle).not.toMatch(/require\(["']\.\.?\//);

    const ipcHandlers = new Map<string, (event: unknown, value: unknown) => void>();
    const exposed: Record<string, unknown> = {};
    const ipcRenderer = {
      send: vi.fn(),
      on: vi.fn(
        (channel: string, handler: (event: unknown, value: unknown) => void) =>
          ipcHandlers.set(channel, handler),
      ),
      removeListener: vi.fn(),
    };
    const contextBridge = {
      exposeInMainWorld: vi.fn((name: string, value: unknown) => {
        exposed[name] = value;
      }),
    };
    const module = { exports: {} };
    const require = vi.fn((id: string) => {
      if (id === "electron") {
        return { contextBridge, ipcRenderer };
      }
      throw new Error(`unexpected preload dependency: ${id}`);
    });

    expect(() => {
      vm.runInNewContext(bundle, {
        module,
        exports: module.exports,
        require,
        console,
      });
    }).not.toThrow();

    const bridge = exposed.followmeow as {
      ready: () => void;
      onFrame: (listener: (frame: unknown) => void) => void;
    };
    bridge.ready();
    expect(ipcRenderer.send).toHaveBeenCalledWith("followmeow:renderer-ready");

    const listener = vi.fn();
    bridge.onFrame(listener);
    ipcHandlers.get("followmeow:frame")?.(
      {},
      {
        kind: "show",
        sequence: 1,
        observedAtMs: 1,
        bounds: { x: 0, y: 0, width: 66, height: 62 },
        catSizePercent: 100,
        opacityPercent: 100,
        motion: "idle",
        facesRight: true,
        glyph: "hidden",
        phaseMs: 0,
        cat: REST_CAT_FRAME,
      },
    );
    ipcHandlers.get("followmeow:frame")?.({}, { kind: "show", sequence: -1 });
    expect(listener).toHaveBeenCalledOnce();
  });
});

describe("packaged settings runtime", () => {
  it("loads the settings bundle and renders a validated snapshot", async () => {
    const html = readFileSync("dist/settings/index.html", "utf8");
    document.open();
    document.write(html);
    document.close();

    const snapshot = {
      settings: {
        enabled: true,
        languageMode: "automatic",
        followSpeedPercent: 100,
        catSizePercent: 75,
        opacityPercent: 90,
        cursorGapDip: 48,
        cursorPlacement: "topLeft",
        showOverFullScreen: true,
        launchAtLogin: false,
        motionPolicy: "system",
      },
      platform: "darwin",
    } as const;
    Object.assign(window, {
      followmeowSettings: {
        getSnapshot: async () => snapshot,
        update: vi.fn(),
        onSnapshot: vi.fn(() => () => {}),
      },
    });

    const bundle = readFileSync("dist/settings/index.bundle.js", "utf8");
    vm.runInContext(
      bundle,
      vm.createContext({
        window,
        document,
        console,
        HTMLInputElement: window.HTMLInputElement,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      document.querySelector<HTMLInputElement>(
        '[name="catSizePercent"][value="75"]',
      )?.checked,
    ).toBe(true);
    expect(
      document.querySelector<HTMLInputElement>(
        '[name="cursorPlacement"][value="topLeft"]',
      )?.checked,
    ).toBe(true);
  });
});
