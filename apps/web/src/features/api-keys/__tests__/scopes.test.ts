import { describe, expect, it } from "vitest";

import type { Scope } from "../api/get-scopes";
import { groupScopes, headingOf } from "../utils/scopeGroups";

const scope = (id: string): Scope => ({ scope: id, description: id });

describe("groupScopes", () => {
  it("puts scopes that share resource and action in one group", () => {
    const groups = groupScopes([scope("ipfs:upload:courtv1"), scope("ipfs:upload:curate")]);

    expect([...groups.keys()]).toEqual(["ipfs:upload"]);
    expect(groups.get("ipfs:upload")).toHaveLength(2);
  });

  it("puts scopes of two resources in two groups", () => {
    const groups = groupScopes([scope("ipfs:upload:courtv1"), scope("disputes:create:x")]);

    expect([...groups.keys()]).toEqual(["ipfs:upload", "disputes:create"]);
  });

  it("splits one resource by action", () => {
    const groups = groupScopes([scope("disputes:create:x"), scope("disputes:read:x")]);

    expect([...groups.keys()]).toEqual(["disputes:create", "disputes:read"]);
  });

  it("keeps the order Atlas answered in, within and across groups", () => {
    const groups = groupScopes([scope("b:two:z"), scope("a:one:y"), scope("b:two:a")]);

    expect([...groups.keys()]).toEqual(["b:two", "a:one"]);
    expect(groups.get("b:two")!.map((entry) => entry.scope)).toEqual(["b:two:z", "b:two:a"]);
  });

  it("returns no group for no scopes", () => {
    expect(groupScopes([]).size).toBe(0);
  });

  it("groups a scope with no qualifier by what it has", () => {
    expect([...groupScopes([scope("disputes:create")]).keys()]).toEqual(["disputes:create"]);
  });

  it("heads a group with its action word, capitalised and not pluralised", () => {
    expect(headingOf("ipfs:upload")).toBe("Upload");
    expect(headingOf("disputes:create")).toBe("Create");
  });
});
