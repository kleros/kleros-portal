export type CatalogScope = { scope: string; description: string; selfGrantable: boolean };

const entry = (scope: string, selfGrantable: boolean, description: string): CatalogScope => ({
  scope,
  description,
  selfGrantable,
});

export const SCOPE_CATALOG: readonly CatalogScope[] = [
  entry("court-v1:evidence:create", true, "Upload evidence files for Court V1"),
  entry("court-v1:policy:create", true, "Upload policy files for Court V1"),
  entry("court-v1:generic:create", false, "Upload generic files for Court V1"),
  entry("court-v2:evidence:create", true, "Upload evidence files for Court V2"),
  entry("court-v2:policy:create", true, "Upload policy files for Court V2"),
  entry("court-v2:generic:create", false, "Upload generic files for Court V2"),
  entry("escrow:evidence:create", true, "Upload evidence files for Escrow"),
  entry("escrow:policy:create", true, "Upload policy files for Escrow"),
  entry("escrow:generic:create", false, "Upload generic files for Escrow"),
  entry("curate:evidence:create", true, "Upload evidence files for Curate"),
  entry("curate:policy:create", true, "Upload policy files for Curate"),
  entry("curate:generic:create", false, "Upload generic files for Curate"),
  entry("curate:list-logo:create", true, "Upload list logo files for Curate"),
  entry("curate:item-image:create", true, "Upload item image files for Curate"),
  entry("curate:item-file:create", true, "Upload item files for Curate"),
  entry("poh-v2:identification-video:create", false, "Upload identification video files for Proof of Humanity"),
  entry("poh-v2:photo:create", false, "Upload photo files for Proof of Humanity"),
  entry("poh-v2:policy:create", false, "Upload policy files for Proof of Humanity"),
  entry("poh-v2:generic:create", false, "Upload generic files for Proof of Humanity"),
  entry("poh-v2:evidence:create", false, "Upload evidence files for Proof of Humanity"),
  entry("foresight:market-image:create", true, "Upload market image files for Foresight"),
  entry("foresight:market-metadata:create", true, "Upload market metadata files for Foresight"),
  entry("reality:policy:create", true, "Upload policy files for Reality"),
  entry("reality:generic:create", false, "Upload generic files for Reality"),
  entry("governor:policy:create", true, "Upload policy files for Governor"),
  entry("governor:generic:create", false, "Upload generic files for Governor"),
  entry("token-list:generic:create", false, "Upload generic files for Token List"),
  entry("token-list:token-logo:create", true, "Upload token logo files for Token List"),
  entry("token-list:item-file:create", true, "Upload item files for Token List"),
  entry("atlas:test-file:create", false, "Upload test files"),
  entry("atlas:ipfs-throttle:bypass", false, "Skip the IPFS upload throttler"),
];

export const selfGrantableScopes = () =>
  SCOPE_CATALOG.filter((entry) => entry.selfGrantable).map(({ scope, description }) => ({ scope, description }));
