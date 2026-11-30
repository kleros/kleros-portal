export interface Scope {
  id: string;
  label: string;
  description: string;
  /** Whether Atlas lets a user put this scope on their own key. */
  selfGrantable: boolean;
}

// Temporary: copied from Atlas packages/auth/src/permissions/catalog.ts at d7cbe633 until Atlas has a scope query.
export const SCOPES: readonly Scope[] = [
  {
    id: "ipfs:upload:courtv1",
    label: "Court V1 uploads",
    description: "Upload files to the CourtV1 bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:courtv2",
    label: "Court V2 uploads",
    description: "Upload files to the CourtV2 bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:foresight",
    label: "Foresight uploads",
    description: "Upload files to the Foresight bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:pohv2",
    label: "Proof of Humanity uploads",
    description: "Upload files to the ProofOfHumanity bucket",
    selfGrantable: false,
  },
  {
    id: "ipfs:upload:curate",
    label: "Curate uploads",
    description: "Upload files to the Curate bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:escrow",
    label: "Escrow uploads",
    description: "Upload files to the Escrow bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:governor",
    label: "Governor uploads",
    description: "Upload files to the Governor bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:reality",
    label: "Reality uploads",
    description: "Upload files to the Reality bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:tokenlist",
    label: "Token List uploads",
    description: "Upload files to the TokenList bucket",
    selfGrantable: true,
  },
  {
    id: "ipfs:upload:test",
    label: "Test bucket uploads",
    description: "Upload files to the Test bucket",
    selfGrantable: false,
  },
  {
    id: "throttle:bypass:ipfs",
    label: "Unthrottled uploads",
    description: "Skip the IPFS upload throttler",
    selfGrantable: false,
  },
];

/** The label of a stored scope id, or the id itself when the list does not know it. */
export const scopeLabel = (id: string, scopes: readonly Scope[] = SCOPES) =>
  scopes.find((scope) => scope.id === id)?.label ?? id;

// Atlas d7cbe633 packages/api/src/ipfs: the `product` value `POST /ipfs/file` expects for each scope, and a `role` that
// product accepts (productRolesRestrictions).
const UPLOAD_FIELDS: Record<string, { product: string; role: string }> = {
  "ipfs:upload:courtv1": { product: "CourtV1", role: "generic" },
  "ipfs:upload:courtv2": { product: "CourtV2", role: "generic" },
  "ipfs:upload:foresight": { product: "Foresight", role: "foresight-metadata" },
  "ipfs:upload:curate": { product: "Curate", role: "generic" },
  "ipfs:upload:escrow": { product: "Escrow", role: "generic" },
  "ipfs:upload:governor": { product: "Governor", role: "generic" },
  "ipfs:upload:reality": { product: "Reality", role: "generic" },
  "ipfs:upload:tokenlist": { product: "TokenList", role: "generic" },
};

/** The multipart `product` and `role` an upload under `scopeId` sends, or undefined for a scope the portal never offers. */
export const uploadFields = (scopeId: string) => UPLOAD_FIELDS[scopeId];
