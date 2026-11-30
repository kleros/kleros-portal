import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { SCOPES } from "@/features/api-keys/scopes";

const SRC = path.resolve(import.meta.dirname, "../../..");
const SCOPE_MODULE = path.join(SRC, "features/api-keys/scopes.ts");
/** The feature's own code, where a scope's product slug written out would be a scope hardcoded. */
const FEATURE_DIRS = [path.join(SRC, "features/api-keys"), path.join(SRC, "app/(portal)/api-keys")];

// The oracle: `PERMISSIONS` in Atlas packages/auth/src/permissions/catalog.ts at d7cbe633 (id → selfGrantable).
const ATLAS_CATALOG = {
  "ipfs:upload:courtv1": true,
  "ipfs:upload:courtv2": true,
  "ipfs:upload:foresight": true,
  "ipfs:upload:pohv2": false,
  "ipfs:upload:curate": true,
  "ipfs:upload:escrow": true,
  "ipfs:upload:governor": true,
  "ipfs:upload:reality": true,
  "ipfs:upload:tokenlist": true,
  "ipfs:upload:test": false,
  "throttle:bypass:ipfs": false,
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && full !== SCOPE_MODULE ? [full] : [];
  });
}

/** Every string literal and template text in `file`, with its line, read through the TypeScript parser. */
function literals(file: string): { text: string; where: string }[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { text: string; where: string }[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      found.push({ text: node.text, where: `${path.relative(SRC, file)}:${line}` });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("the scope module (A4)", () => {
  it("A4: holds Atlas's catalog at d7cbe633, each id with its self-grantable flag", () => {
    expect(Object.fromEntries(SCOPES.map((scope) => [scope.id, scope.selfGrantable]))).toEqual(ATLAS_CATALOG);
  });
});

describe("scope literals outside the scope module (A4, T4)", () => {
  it("T4: no source file outside scopes.ts and tests writes a scope id", () => {
    const ids = new Set<string>(SCOPES.map((scope) => scope.id));
    expect(ids.size).toBeGreaterThan(0);

    const found = sources(SRC)
      .flatMap(literals)
      .filter(({ text }) => [...ids].some((id) => text.includes(id)));

    expect(found).toEqual([]);
  });

  it("T4: the API key feature writes no scope's product slug", () => {
    const slugs = new Set<string>(SCOPES.map((scope) => scope.id.split(":").at(-1)!));

    const found = FEATURE_DIRS.flatMap(sources)
      .flatMap(literals)
      .filter(({ text }) => slugs.has(text.trim().toLowerCase()));

    expect(found).toEqual([]);
  });
});
