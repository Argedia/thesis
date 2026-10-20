import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@thesis/core-engine": source("./core-engine/src/index.ts"),
      "@thesis/game-system": source("./game-system/src/index.ts"),
      "@thesis/storage": source("./storage/src/index.ts"),
      "@thesis/ui-editor": source("./ui-editor/src/index.tsx")
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"]
  }
});
