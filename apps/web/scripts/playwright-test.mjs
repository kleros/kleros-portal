import { spawnSync } from "node:child_process";
import process from "node:process";

const args = process.argv.slice(2);
const dashDash = args.indexOf("--");
if (dashDash >= 0) args.splice(dashDash, 1);

const run = spawnSync("playwright", ["test", ...args], { stdio: "inherit" });
if (run.error) throw run.error;
process.exit(run.status ?? 1);
