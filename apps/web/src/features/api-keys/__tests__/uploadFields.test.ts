import { describe, expect, it } from "vitest";

import { SCOPES, uploadFields } from "../scopes";

// Atlas d7cbe633 packages/api/src/ipfs/datatypes.ts (Products, productRolesRestrictions).
const ATLAS = {
  "ipfs:upload:courtv1": { product: "CourtV1", role: "generic", type: "application/pdf" },
  "ipfs:upload:courtv2": { product: "CourtV2", role: "generic", type: "application/pdf" },
  "ipfs:upload:foresight": { product: "Foresight", role: "foresight-metadata", type: "application/json" },
  "ipfs:upload:curate": { product: "Curate", role: "generic", type: "application/pdf" },
  "ipfs:upload:escrow": { product: "Escrow", role: "generic", type: "application/pdf" },
  "ipfs:upload:governor": { product: "Governor", role: "generic", type: "application/pdf" },
  "ipfs:upload:reality": { product: "Reality", role: "generic", type: "application/pdf" },
  "ipfs:upload:tokenlist": { product: "TokenList", role: "generic", type: "application/pdf" },
};

describe("uploadFields", () => {
  it.each(Object.entries(ATLAS))("gives %s the product, role and MIME type Atlas accepts", (id, expected) => {
    expect(uploadFields(id)).toMatchObject(expected);
  });

  it("covers every scope the picker offers", () => {
    expect(
      SCOPES.filter((scope) => scope.selfGrantable)
        .map((scope) => scope.id)
        .sort(),
    ).toEqual(Object.keys(ATLAS).sort());
  });
});
