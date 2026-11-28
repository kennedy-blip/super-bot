import { spawnSync } from "node:child_process";
import { cpSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.join(repoRoot, "static-site");
const generatedRoot = path.join(siteRoot, "dist");
const publishRoot = path.join(repoRoot, "dist");

// Render's build command is unchanged:
//   npm ci && ./node_modules/.bin/vite build
// with publish directory `dist`. Vite is therefore only a publisher here: it
// shells out to the Python/Jinja2 generator, then copies the rendered files to
// the repository-root dist/ so the published bytes are exactly the Python
// build output (no bundling, no hashed asset names).
const result = spawnSync(process.execPath, [path.join(siteRoot, "tests", "run_build.mjs")], {
  cwd: repoRoot,
  stdio: "inherit",
});
if (result.error) throw result.error;
if (result.status !== 0) {
  throw new Error(`static-site build failed with status ${result.status}`);
}

/** Discard Vite's own render and publish the generated site verbatim. */
function publishGeneratedSite() {
  return {
    name: "superbot:publish-generated-site",
    closeBundle() {
      for (const entry of readdirSync(publishRoot)) {
        rmSync(path.join(publishRoot, entry), { recursive: true, force: true });
      }
      cpSync(generatedRoot, publishRoot, { recursive: true });
      console.log("[superbot] copied static-site/dist -> dist");
    },
  };
}

export default {
  plugins: [publishGeneratedSite()],
  root: generatedRoot,
  base: "./",
  publicDir: false,
  build: {
    outDir: publishRoot,
    emptyOutDir: true,
    rollupOptions: {
      input: path.join(generatedRoot, "index.html"),
    },
  },
};
