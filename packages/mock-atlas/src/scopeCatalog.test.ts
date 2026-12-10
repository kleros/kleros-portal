import { describe, expect, it } from "vitest";

import { SCOPE_CATALOG, selfGrantableScopes } from "./catalog";

describe("scope catalog", () => {
  it("answers each self-grantable entry once, with its own description and no flag", () => {
    const answer = selfGrantableScopes();

    expect(answer.map((entry) => entry.scope)).toEqual(
      SCOPE_CATALOG.filter((entry) => entry.selfGrantable).map((entry) => entry.scope),
    );
    for (const entry of answer) {
      expect(entry).toEqual({
        scope: entry.scope,
        description: SCOPE_CATALOG.find((candidate) => candidate.scope === entry.scope)!.description,
      });
    }
  });
});
