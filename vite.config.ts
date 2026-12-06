import { copyFileSync } from "node:fs";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
  plugins: [
    {
      name: "satellite-manifest",
      apply: "build",
      closeBundle() {
        copyFileSync("satellite-extension.json", "dist/satellite-extension.json");
      },
    },
  ],
});
