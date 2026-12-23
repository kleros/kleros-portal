import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "../../../..");
const SERVER_MODULE = "features/oauth-login/server/handleAgentSignIn.ts";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(full);
    return /\.(m?js|tsx?)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const files = sources(SRC).map((file) => ({
  name: path.relative(SRC, file),
  text: readFileSync(file, "utf8"),
}));

it("only the route imports the module that holds the Descope management key", () => {
  const importers = files.filter(({ text }) => /["'][^"']*server\/handleAgentSignIn["']/.test(text));

  expect(importers.map(({ name }) => name)).toEqual(["app/api/oauth/login/route.ts"]);
});

it("only that module reads the Descope settings", () => {
  const readers = files.filter(({ text }) => /process\.env\.DESCOPE_/.test(text));

  expect(readers.map(({ name }) => name)).toEqual([SERVER_MODULE]);
});

it("no source names a public Descope variable", () => {
  expect(files.filter(({ text }) => /NEXT_PUBLIC_DESCOPE/.test(text)).map(({ name }) => name)).toEqual([]);
});
