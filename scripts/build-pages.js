import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(root, "docs");
const pagesDist = path.join(root, "client", "dist-pages");
const assetsDir = path.join(docsDir, "assets");

const result = spawnSync("npx", ["vite", "build", "--config", "client/vite.config.ts"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, BREAKBOT_PAGES: "1" },
  shell: process.platform === "win32",
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (!existsSync(path.join(docsDir, ".nojekyll"))) {
  writeFileSync(path.join(docsDir, ".nojekyll"), "");
}

if (!existsSync(path.join(docsDir, "static-api.js"))) {
  console.error("docs/static-api.js is missing. Refusing to publish a Pages build without the in-browser demo backend.");
  process.exit(1);
}

mkdirSync(assetsDir, { recursive: true });
for (const name of readdirSync(assetsDir)) {
  rmSync(path.join(assetsDir, name), { force: true });
}
cpSync(path.join(pagesDist, "assets"), assetsDir, { recursive: true });

const builtHtml = readFileSync(path.join(pagesDist, "index.html"), "utf8");
const withStaticApi = builtHtml.includes("./static-api.js")
  ? builtHtml
  : builtHtml.replace(
      /<script type="module"/,
      '<script src="./static-api.js"></script>\n    <script type="module"',
    );

if (!withStaticApi.includes("./static-api.js")) {
  console.error("Failed to keep docs/static-api.js in the GitHub Pages HTML.");
  process.exit(1);
}

writeFileSync(path.join(docsDir, "index.html"), withStaticApi);
console.log("Wrote GitHub Pages demo to docs/ without changing the /breakbot base path.");
