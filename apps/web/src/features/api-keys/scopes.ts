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

// Atlas d7cbe633 packages/api/src/ipfs: the `product` value `POST /ipfs/file` expects for each scope, a `role` that
// product accepts (productRolesRestrictions), and a sample file with a MIME type that role allows.
const GENERIC = { role: "generic", file: "document.pdf", type: "application/pdf" };
const UPLOAD_FIELDS: Record<string, { product: string; role: string; file: string; type: string }> = {
  "ipfs:upload:courtv1": { product: "CourtV1", ...GENERIC },
  "ipfs:upload:courtv2": { product: "CourtV2", ...GENERIC },
  "ipfs:upload:foresight": {
    product: "Foresight",
    role: "foresight-metadata",
    file: "metadata.json",
    type: "application/json",
  },
  "ipfs:upload:curate": { product: "Curate", ...GENERIC },
  "ipfs:upload:escrow": { product: "Escrow", ...GENERIC },
  "ipfs:upload:governor": { product: "Governor", ...GENERIC },
  "ipfs:upload:reality": { product: "Reality", ...GENERIC },
  "ipfs:upload:tokenlist": { product: "TokenList", ...GENERIC },
};

/** The multipart `product`, `role` and a sample file an upload under `scopeId` sends; undefined for a scope never offered. */
export const uploadFields = (scopeId: string) => UPLOAD_FIELDS[scopeId];

// Atlas names permissions `resource:action:qualifier`; the first two parts are the group a picker can select at once.
const GROUP_LABELS: Record<string, string> = { "ipfs:upload": "Uploads" };

/** The `resource:action` group of a scope id. */
export const scopeGroup = (scopeId: string) => scopeId.split(":").slice(0, 2).join(":");

/** A group's name for people, or the group id when the list does not know it. */
export const scopeGroupLabel = (group: string) => GROUP_LABELS[group] ?? group;
