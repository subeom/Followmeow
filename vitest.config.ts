import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Pixel rasterization and pose sweeps take several times longer on the
    // Intel and Windows CI runners than the 5 s default allows.
    testTimeout: 30_000,
    coverage: {
      include: ["src/domain/**", "src/main/**", "src/renderer/view-model.ts"],
    },
  },
});
