import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const manifest = "satellite-extension.json";

function copyManifest(): Plugin {
  return {
    name: "copy-manifest",
    apply: "build",
    async writeBundle(options) {
      const outDir = options.dir ?? "dist";
      await copyFile(manifest, resolve(outDir, manifest));
      const { icon } = JSON.parse(await readFile(manifest, "utf8")) as { icon?: string };
      if (icon !== undefined) {
        await mkdir(dirname(resolve(outDir, icon)), { recursive: true });
        await copyFile(icon, resolve(outDir, icon));
      }
    },
  };
}

function mockSatellite(): Plugin {
  const files: Record<string, string> = {
    "/_satellite/view.js": "/dev/mock-satellite.ts",
    "/_satellite/theme.css": "/dev/mock-theme.css",
  };
  return {
    name: "mock-satellite",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        const mock = request.url === undefined ? undefined : files[request.url];
        if (mock !== undefined) request.url = mock;
        next();
      });
    },
    transformIndexHtml(html) {
      return html.replace(
        '<script src="/_satellite/view.js"',
        '<script type="module" src="/_satellite/view.js"',
      );
    },
  };
}

export default defineConfig({
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
  plugins: [copyManifest(), mockSatellite()],
});
