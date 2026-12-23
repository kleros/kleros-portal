import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const appDir = path.resolve(import.meta.dirname, "..");
const distDir = ".next-bundle-check";
const staticDir = path.join(appDir, distDir, "static");
const sentinel = `bundle-check-sentinel-${randomUUID()}`;

const filesUnder = (dir) =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));

try {
  const build = spawnSync("yarn", ["next", "build"], {
    cwd: appDir,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_DIST_DIR: distDir,
      NEXT_PUBLIC_REOWN_PROJECT_ID: process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "bundle-check",
      NEXT_PUBLIC_ATLAS_URI: process.env.NEXT_PUBLIC_ATLAS_URI || "http://127.0.0.1:4848",
      DESCOPE_PROJECT_ID: "bundle-check",
      DESCOPE_MANAGEMENT_KEY: sentinel,
    },
  });
  if (build.status !== 0) throw new Error(`next build exited with ${build.status}`);
  if (!existsSync(staticDir)) throw new Error(`the build wrote no ${distDir}/static`);

  const files = filesUnder(staticDir);
  const leaks = files.filter((file) => readFileSync(file).includes(sentinel));
  if (leaks.length > 0) {
    console.error(`DESCOPE_MANAGEMENT_KEY is in the client bundle:\n${leaks.join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log(`DESCOPE_MANAGEMENT_KEY is in none of the ${files.length} files under ${distDir}/static.`);
  }
} finally {
  rmSync(path.join(appDir, distDir), { recursive: true, force: true });
}
