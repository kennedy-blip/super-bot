// Runs the Python/Jinja2 generator with whichever python3 is available.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = path.join(repoRoot, "static-site", "build.py");
const out = path.join(repoRoot, "static-site", "dist");

const candidates = process.env.PYTHON ? [process.env.PYTHON] : ["python3", "python"];
let lastError = null;

for (const python of candidates) {
  const result = spawnSync(python, [script, "--out", out], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  if (result.error && result.error.code === "ENOENT") {
    lastError = result.error;
    continue;
  }
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

throw lastError ?? new Error("No python interpreter found (set PYTHON to override)");
