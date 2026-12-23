import type { Scope } from "@/features/api-keys/api/get-scopes";

export const SCOPES: Scope[] = [
  { scope: "court-v1:evidence:create", description: "Upload evidence files for Court V1" },
  { scope: "court-v2:evidence:create", description: "Upload evidence files for Court V2" },
  { scope: "court-v2:policy:create", description: "Upload policy files for Court V2" },
  { scope: "foresight:market-image:create", description: "Upload market image files for Foresight" },
  { scope: "curate:evidence:create", description: "Upload evidence files for Curate" },
  { scope: "escrow:evidence:create", description: "Upload evidence files for Escrow" },
  { scope: "governor:policy:create", description: "Upload policy files for Governor" },
  { scope: "reality:policy:create", description: "Upload policy files for Reality" },
  { scope: "token-list:token-logo:create", description: "Upload token logo files for Token List" },
];
