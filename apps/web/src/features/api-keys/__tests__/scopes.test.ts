import { describe, expect, it } from "vitest";

import type { Scope } from "../api/get-scopes";
import { groupScopes, headingOf } from "../utils/scopeGroups";

const scope = (id: string): Scope => ({ scope: id, description: id });

describe("groupScopes", () => {
  it("A1: groups scopes by product, in the order each product first appears", () => {
    const groups = groupScopes([
      scope("court-v2:evidence:create"),
      scope("escrow:evidence:create"),
      scope("court-v2:policy:create"),
    ]);

    expect([...groups.keys()]).toEqual(["court-v2", "escrow"]);
    expect(groups.get("court-v2")!.map((entry) => entry.scope)).toEqual([
      "court-v2:evidence:create",
      "court-v2:policy:create",
    ]);
    expect(groups.get("escrow")!.map((entry) => entry.scope)).toEqual(["escrow:evidence:create"]);
  });

  it("A1: keeps one product's resources in one group", () => {
    const groups = groupScopes([scope("curate:evidence:create"), scope("curate:list-logo:create")]);

    expect([...groups.keys()]).toEqual(["curate"]);
  });

  it("returns no group for no scopes", () => {
    expect(groupScopes([]).size).toBe(0);
  });

  it("groups a scope with no colon under its whole id", () => {
    expect([...groupScopes([scope("legacy")]).keys()]).toEqual(["legacy"]);
  });
});

describe("headingOf", () => {
  it.each([
    ["court-v2", "Court V2"],
    ["token-list", "Token List"],
    ["escrow", "Escrow"],
  ])("A2: heads the product %s with %s", (product, heading) => {
    expect(headingOf(product)).toBe(heading);
  });
});
