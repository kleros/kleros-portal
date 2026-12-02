import { createHash, randomBytes } from "node:crypto";

import { GraphqlError } from "./graphql";
import { now, type Store, type User } from "./store";

// Mirrors Atlas packages/auth/src/permissions/catalog.ts at d7cbe633: permission → selfGrantable.
export const PERMISSIONS: Readonly<Record<string, boolean>> = {
  "ipfs:upload:courtv1": true,
  "ipfs:upload:courtv2": true,
  "ipfs:upload:foresight": true,
  "ipfs:upload:pohv2": false,
  "ipfs:upload:curate": true,
  "ipfs:upload:escrow": true,
  "ipfs:upload:governor": true,
  "ipfs:upload:reality": true,
  "ipfs:upload:tokenlist": true,
  "ipfs:upload:test": false,
  "throttle:bypass:ipfs": false,
};

export type ApiKeyRow = {
  id: number;
  userAddress: string;
  keyHash: string;
  keyPrefix: string;
  name: string;
  scopes: string[];
  createdAt: string;
  revoked: boolean;
};

const SECRET_PREFIX = "sk_kleros_";
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
// Atlas api-key-secret.ts: 32 random bytes as base62, padded to 43; the prefix keeps 6 of them.
const SECRET_LENGTH = 43;
const PREFIX_LENGTH = SECRET_PREFIX.length + 6;
// Atlas CreateApiKeyInput: @MaxLength(25) and @Matches on the name.
const NAME_PATTERN = /^[\p{L}\p{N} ._-]*$/u;

const generateSecret = () => {
  let value = BigInt(`0x${randomBytes(32).toString("hex")}`);
  let encoded = "";
  while (value > 0n) {
    encoded = BASE62[Number(value % 62n)] + encoded;
    value /= 62n;
  }
  return SECRET_PREFIX + encoded.padStart(SECRET_LENGTH, "0");
};

const toDto = ({ id, keyPrefix, name, scopes, createdAt }: ApiKeyRow) => ({ id, keyPrefix, name, scopes, createdAt });

// Atlas's ValidationPipe failure, after its HttpException transformer.
const badRequest = () => new GraphqlError("Bad Request Exception", "HttpClientError", 400);

const accountOrThrow = (store: Store, address: string): User => {
  const user = store.users.get(address);
  if (!user)
    throw new GraphqlError("Registration is required before managing API keys", "RegistrationRequiredError", 403);
  return user;
};

const activeKeys = (store: Store, address: string) =>
  [...store.apiKeys.values()].filter((row) => row.userAddress === address && !row.revoked);

export const listApiKeys = (store: Store, address: string) => {
  accountOrThrow(store, address);
  return activeKeys(store, address).map(toDto);
};

export const createApiKey = (store: Store, address: string, input: unknown) => {
  const { name, scopes } = (input ?? {}) as { name?: unknown; scopes?: unknown };
  if (typeof name !== "string" || Array.from(name).length > 25 || !NAME_PATTERN.test(name)) throw badRequest();
  if (
    !Array.isArray(scopes) ||
    scopes.length === 0 ||
    !scopes.every((scope) => typeof scope === "string" && Object.hasOwn(PERMISSIONS, scope.toLowerCase()))
  )
    throw badRequest();

  const user = accountOrThrow(store, address);
  if (!user.isEmailVerified)
    throw new GraphqlError(
      "A verified email is required before creating API keys",
      "EmailVerificationRequiredError",
      403,
    );
  const granted = [...new Set((scopes as string[]).map((scope) => scope.toLowerCase()))];
  const refused = granted.filter((scope) => !PERMISSIONS[scope]);
  if (refused.length > 0)
    throw new GraphqlError(`Scopes cannot be self-granted: ${refused.join(", ")}`, "ScopeNotSelfGrantableError", 403);

  const secret = generateSecret();
  const row: ApiKeyRow = {
    id: store.nextApiKeyId++,
    userAddress: address,
    keyHash: createHash("sha256").update(secret).digest("hex"),
    keyPrefix: secret.slice(0, PREFIX_LENGTH),
    name,
    scopes: granted,
    createdAt: new Date(now(store)).toISOString(),
    revoked: false,
  };
  store.apiKeys.set(row.id, row);
  return { ...toDto(row), apiKey: secret };
};

export const revokeApiKey = (store: Store, address: string, id: unknown) => {
  accountOrThrow(store, address);
  const row = typeof id === "number" ? store.apiKeys.get(id) : undefined;
  if (!row || row.revoked || row.userAddress !== address)
    throw new GraphqlError(`API key ${String(id)} not found`, "ApiKeyNotFoundError", 403);
  row.revoked = true;
  return true;
};
