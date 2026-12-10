import type { Scope } from "@/features/api-keys/api/get-scopes";

export const SCOPES: Scope[] = [
  { scope: "ipfs:upload:courtv1", description: "Upload files to the CourtV1 bucket" },
  { scope: "ipfs:upload:courtv2", description: "Upload files to the CourtV2 bucket" },
  { scope: "ipfs:upload:foresight", description: "Upload files to the Foresight bucket" },
  { scope: "ipfs:upload:curate", description: "Upload files to the Curate bucket" },
  { scope: "ipfs:upload:escrow", description: "Upload files to the Escrow bucket" },
  { scope: "ipfs:upload:governor", description: "Upload files to the Governor bucket" },
  { scope: "ipfs:upload:reality", description: "Upload files to the Reality bucket" },
  { scope: "ipfs:upload:tokenlist", description: "Upload files to the TokenList bucket" },
];
