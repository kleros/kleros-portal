import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const FEATURE = path.resolve(import.meta.dirname, "..");
const LITERAL = /ipfs:upload|courtv1|courtv2|tokenlist|foresight:/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(full);
    return /\.test\./.test(entry.name) ? [] : [full];
  });
}

describe("A2: the copied scope list is gone", () => {
  it("A2: scopes.ts is deleted", () => {
    expect(existsSync(path.join(FEATURE, "scopes.ts"))).toBe(false);
  });

  it("A2: no file of the API key feature outside tests writes a scope or product literal", () => {
    const files = sources(FEATURE);
    expect(files).not.toEqual([]);

    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) => (LITERAL.test(line) ? [`${path.relative(FEATURE, file)}:${index + 1}`] : [])),
    );

    expect(found).toEqual([]);
  });
});
