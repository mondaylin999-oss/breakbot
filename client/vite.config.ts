import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const pages = process.env.BREAKBOT_PAGES === "1";

export default defineConfig({
  plugins: [react()],
  root: clientDir,
  base: pages ? "./" : "/",
  build: {
    outDir: pages ? path.join(clientDir, "dist-pages") : path.join(clientDir, "dist"),
    emptyOutDir: true,
  },
  server: {
    port: 5177,
    proxy: {
      "/api": "http://127.0.0.1:7107",
      "/demo": "http://127.0.0.1:7107",
    },
  },
});
