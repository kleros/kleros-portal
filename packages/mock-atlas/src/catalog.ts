export type CatalogScope = { scope: string; description: string; selfGrantable: boolean };

export const SCOPE_CATALOG: readonly CatalogScope[] = [
  { scope: "ipfs:upload:courtv1", description: "Upload files to the CourtV1 bucket", selfGrantable: true },
  { scope: "ipfs:upload:courtv2", description: "Upload files to the CourtV2 bucket", selfGrantable: true },
  { scope: "ipfs:upload:foresight", description: "Upload files to the Foresight bucket", selfGrantable: true },
  { scope: "ipfs:upload:pohv2", description: "Upload files to the ProofOfHumanity bucket", selfGrantable: false },
  { scope: "ipfs:upload:curate", description: "Upload files to the Curate bucket", selfGrantable: true },
  { scope: "ipfs:upload:escrow", description: "Upload files to the Escrow bucket", selfGrantable: true },
  { scope: "ipfs:upload:governor", description: "Upload files to the Governor bucket", selfGrantable: true },
  { scope: "ipfs:upload:reality", description: "Upload files to the Reality bucket", selfGrantable: true },
  { scope: "ipfs:upload:tokenlist", description: "Upload files to the TokenList bucket", selfGrantable: true },
  { scope: "ipfs:upload:test", description: "Upload files to the Test bucket", selfGrantable: false },
  { scope: "throttle:bypass:ipfs", description: "Skip the IPFS upload throttler", selfGrantable: false },
];

export const selfGrantableScopes = () =>
  SCOPE_CATALOG.filter((entry) => entry.selfGrantable).map(({ scope, description }) => ({ scope, description }));
