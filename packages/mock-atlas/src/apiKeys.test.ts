import { once } from "node:events";
import type { AddressInfo } from "node:net";

import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMockAtlasServer } from "./server";

// A8: the API-key surface of Atlas at api-keys/5-verified-email (d7cbe633), specs/api-keys/technical-reference.md § 12 and § 14.
const documents = {
  apiKeys: `query ApiKeys { apiKeys { id keyPrefix name scopes createdAt } }`,
  create: `mutation CreateApiKey($input: CreateApiKeyInput!) {
    createApiKey(input: $input) { apiKey id keyPrefix name scopes createdAt }
  }`,
  revoke: `mutation RevokeApiKey($id: Int!) { revokeApiKey(id: $id) }`,
  nonce: `mutation GetNonce($address: Address!) { nonce(address: $address) }`,
  login: `mutation Login($message: String!, $signature: String!) { login(message: $message, signature: $signature) }`,
  addUser: `mutation AddUser($settings: AddUserSettingsDto!) { addUser(addUserSettings: $settings) }`,
  confirm: `mutation ConfirmEmail($address: Address!, $token: String!) {
    confirmEmail(confirmEmailInput: { address: $address, token: $token }) { isConfirmed }
  }`,
};

type GraphqlError = { message: string; extensions?: { code?: string; equivalentHTTPStatusCode?: number } };
type GraphqlResponse = { data?: Record<string, unknown> | null; errors?: GraphqlError[] };
type ApiKey = { id: number; keyPrefix: string; name: string; scopes: string[]; createdAt: string };
type CreatedKey = ApiKey & { apiKey: string };

let server: ReturnType<typeof createMockAtlasServer>;
let base: string;

beforeEach(async () => {
  server = createMockAtlasServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  });
});

async function gql(query: string, variables: Record<string, unknown> = {}, token?: string) {
  const response = await fetch(`${base}/graphql`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  return (await response.json()) as GraphqlResponse;
}

/** A fresh wallet signed in over SIWE, with no Atlas account. */
async function signedIn() {
  const account = privateKeyToAccount(generatePrivateKey());
  const nonce = (await gql(documents.nonce, { address: account.address })).data?.nonce as string;
  const message = createSiweMessage({
    address: account.address,
    chainId: 1,
    domain: "localhost:3000",
    uri: "http://localhost:3000",
    version: "1",
    nonce,
    issuedAt: new Date(),
    expirationTime: new Date(Date.now() + 600_000),
  });
  const signature = await account.signMessage({ message });
  const token = ((await gql(documents.login, { message, signature })).data?.login as { accessToken: string })
    .accessToken;
  return { address: account.address, token };
}

/** Signed in and registered with an email that is not confirmed yet. */
async function registered() {
  const user = await signedIn();
  await gql(documents.addUser, { settings: { email: "builder@example.com", product: "CourtV2" } }, user.token);
  return user;
}

/** Signed in, registered, and with the email confirmed. */
async function verified() {
  const user = await registered();
  const { token } = (await (await fetch(`${base}/__test/confirmation?address=${user.address}`)).json()) as {
    token: string;
  };
  await gql(documents.confirm, { address: user.address, token });
  return user;
}

const create = (token: string, input: { name: string; scopes: string[] }) => gql(documents.create, { input }, token);
const list = async (token: string) => (await gql(documents.apiKeys, {}, token)).data?.apiKeys as ApiKey[];

/** Atlas's own check for a 400 refusal (packages/api/test/integration/utils.ts `expectStatus`). */
function expectRefusedWith(body: GraphqlResponse, status: number) {
  expect(body.errors).toHaveLength(1);
  expect(body.errors![0]!.extensions?.equivalentHTTPStatusCode).toBe(status);
}

describe("createApiKey (A8)", () => {
  it("A8: returns a sk_kleros_ secret once, with its first 16 characters as the prefix", async () => {
    const { token } = await verified();

    const body = await create(token, { name: "Production", scopes: ["court-v2:evidence:create"] });

    expect(body.errors).toBeUndefined();
    const created = body.data?.createApiKey as CreatedKey;
    expect(created).toEqual({
      apiKey: expect.stringMatching(/^sk_kleros_[0-9A-Za-z]{43}$/),
      id: expect.any(Number),
      keyPrefix: created.apiKey.slice(0, 16),
      name: "Production",
      scopes: ["court-v2:evidence:create"],
      createdAt: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(created.createdAt))).toBe(false);
  });

  it("A8: stores the scopes lowercased and without duplicates", async () => {
    const { token } = await verified();

    const body = await create(token, {
      name: "Mixed case",
      scopes: ["COURT-V2:EVIDENCE:CREATE", "court-v2:evidence:create"],
    });

    expect((body.data?.createApiKey as CreatedKey).scopes).toEqual(["court-v2:evidence:create"]);
  });

  it("A8: refuses a wallet that never registered with RegistrationRequiredError", async () => {
    const { token } = await signedIn();

    const body = await create(token, { name: "Production", scopes: ["court-v2:evidence:create"] });

    expect(body.errors?.[0]).toMatchObject({
      message: "Registration is required before managing API keys",
      extensions: { code: "RegistrationRequiredError", equivalentHTTPStatusCode: 403 },
    });
  });

  it("A8: refuses an unconfirmed email with EmailVerificationRequiredError", async () => {
    const { token } = await registered();

    const body = await create(token, { name: "Production", scopes: ["court-v2:evidence:create"] });

    expect(body.errors?.[0]).toMatchObject({
      message: "A verified email is required before creating API keys",
      extensions: { code: "EmailVerificationRequiredError", equivalentHTTPStatusCode: 403 },
    });
    expect(await list(token)).toEqual([]);
  });

  it.each(["court-v2:generic:create", "poh-v2:photo:create", "atlas:test-file:create", "atlas:ipfs-throttle:bypass"])(
    "A8: refuses the catalog scope %s, which is not self-grantable, with ScopeNotSelfGrantableError",
    async (scope) => {
      const { token } = await verified();

      const body = await create(token, { name: "Production", scopes: [scope] });

      expect(body.errors?.[0]).toMatchObject({
        message: `Scopes cannot be self-granted: ${scope}`,
        extensions: { code: "ScopeNotSelfGrantableError", equivalentHTTPStatusCode: 403 },
      });
      expect(await list(token)).toEqual([]);
    },
  );

  it.each([
    "court-v1:evidence:create",
    "court-v2:evidence:create",
    "foresight:market-image:create",
    "curate:evidence:create",
    "escrow:evidence:create",
    "governor:policy:create",
    "reality:policy:create",
    "token-list:token-logo:create",
  ])("A8: accepts the self-grantable scope %s", async (scope) => {
    const { token } = await verified();

    const body = await create(token, { name: "Production", scopes: [scope] });

    expect(body.errors).toBeUndefined();
    expect((body.data?.createApiKey as CreatedKey).scopes).toEqual([scope]);
  });

  it("A8: refuses a scope outside the catalog with a 400", async () => {
    const { token } = await verified();

    expectRefusedWith(await create(token, { name: "Production", scopes: ["court-v2:evidence:delete"] }), 400);
    expect(await list(token)).toEqual([]);
  });

  it("A8: refuses a name of 26 characters with a 400", async () => {
    const { token } = await verified();

    expectRefusedWith(await create(token, { name: "a".repeat(26), scopes: ["court-v2:evidence:create"] }), 400);
    expect(await list(token)).toEqual([]);
  });

  it("A8: accepts a name of 25 characters", async () => {
    const { token } = await verified();

    const body = await create(token, { name: "a".repeat(25), scopes: ["court-v2:evidence:create"] });

    expect((body.data?.createApiKey as CreatedKey).name).toBe("a".repeat(25));
  });

  it.each([
    ["an exclamation mark", "Deploy key!"],
    ["a newline", "Deploy\nkey"],
    ["markup", "<b>key</b>"],
  ])("A8: refuses a name with %s with a 400", async (_label, name) => {
    const { token } = await verified();

    expectRefusedWith(await create(token, { name, scopes: ["court-v2:evidence:create"] }), 400);
    expect(await list(token)).toEqual([]);
  });

  it.each([
    ["letters, digits, spaces and . _ -", "Deploy key_1.0-b"],
    ["non-Latin letters", "Clé производство"],
    ["nothing", ""],
  ])("A8: accepts a name of %s", async (_label, name) => {
    const { token } = await verified();

    const body = await create(token, { name, scopes: ["court-v2:evidence:create"] });

    expect(body.errors).toBeUndefined();
    expect((body.data?.createApiKey as CreatedKey).name).toBe(name);
  });

  it("A8: refuses a request without a token with NoTokenProvidedError", async () => {
    const body = await gql(documents.create, { input: { name: "Production", scopes: ["court-v2:evidence:create"] } });

    expect(body.errors?.[0]).toMatchObject({
      message: "An Auth token must be provided",
      extensions: { code: "NoTokenProvidedError", equivalentHTTPStatusCode: 401 },
    });
  });
});

describe("apiKeys (A8)", () => {
  it("A8: lists the caller's keys without their secrets", async () => {
    const { token } = await verified();
    const first = (await create(token, { name: "First", scopes: ["court-v2:evidence:create"] })).data
      ?.createApiKey as CreatedKey;
    const second = (
      await create(token, { name: "Second", scopes: ["foresight:market-image:create", "curate:evidence:create"] })
    ).data?.createApiKey as CreatedKey;

    const keys = await list(token);

    const { apiKey: _firstSecret, ...firstRow } = first;
    const { apiKey: _secondSecret, ...secondRow } = second;
    expect(keys).toHaveLength(2);
    expect(keys).toEqual(expect.arrayContaining([firstRow, secondRow]));
  });

  it("A8: leaves out keys that belong to another account", async () => {
    const owner = await verified();
    await create(owner.token, { name: "Owner", scopes: ["court-v2:evidence:create"] });
    const other = await verified();

    expect(await list(owner.token)).toHaveLength(1);
    expect(await list(other.token)).toEqual([]);
  });

  it("A8: lists keys for a registered account whose email is not confirmed", async () => {
    const { token } = await registered();

    const body = await gql(documents.apiKeys, {}, token);

    expect(body).toEqual({ data: { apiKeys: [] } });
  });

  it("A8: refuses a wallet that never registered with RegistrationRequiredError", async () => {
    const { token } = await signedIn();

    const body = await gql(documents.apiKeys, {}, token);

    expect(body.errors?.[0]).toMatchObject({
      message: "Registration is required before managing API keys",
      extensions: { code: "RegistrationRequiredError", equivalentHTTPStatusCode: 403 },
    });
  });
});

describe("revokeApiKey (A8)", () => {
  it("A8: revokes the caller's key, which leaves the list", async () => {
    const { token } = await verified();
    const kept = (await create(token, { name: "Kept", scopes: ["court-v2:evidence:create"] })).data
      ?.createApiKey as CreatedKey;
    const revoked = (await create(token, { name: "Revoked", scopes: ["court-v2:evidence:create"] })).data
      ?.createApiKey as CreatedKey;

    const body = await gql(documents.revoke, { id: revoked.id }, token);

    expect(body).toEqual({ data: { revokeApiKey: true } });
    expect((await list(token)).map((key) => key.id)).toEqual([kept.id]);
  });

  it("A8: refuses another account's key and a missing one alike, with ApiKeyNotFoundError", async () => {
    const owner = await verified();
    const foreign = (await create(owner.token, { name: "Owner", scopes: ["court-v2:evidence:create"] })).data
      ?.createApiKey as CreatedKey;
    const other = await verified();
    const missingId = foreign.id + 1000;

    const notOwned = await gql(documents.revoke, { id: foreign.id }, other.token);
    const missing = await gql(documents.revoke, { id: missingId }, other.token);

    expect(notOwned.errors?.[0]).toMatchObject({
      message: `API key ${foreign.id} not found`,
      extensions: { code: "ApiKeyNotFoundError", equivalentHTTPStatusCode: 403 },
    });
    expect(missing.errors?.[0]).toMatchObject({
      message: `API key ${missingId} not found`,
      extensions: { code: "ApiKeyNotFoundError", equivalentHTTPStatusCode: 403 },
    });
    expect((await list(owner.token)).map((key) => key.id)).toEqual([foreign.id]);
  });

  it("A8: refuses a key that is already revoked with ApiKeyNotFoundError", async () => {
    const { token } = await verified();
    const { id } = (await create(token, { name: "Production", scopes: ["court-v2:evidence:create"] })).data
      ?.createApiKey as CreatedKey;
    await gql(documents.revoke, { id }, token);

    const body = await gql(documents.revoke, { id }, token);

    expect(body.errors?.[0]).toMatchObject({
      message: `API key ${id} not found`,
      extensions: { code: "ApiKeyNotFoundError", equivalentHTTPStatusCode: 403 },
    });
  });

  it("A8: refuses a wallet that never registered with RegistrationRequiredError", async () => {
    const { token } = await signedIn();

    const body = await gql(documents.revoke, { id: 1 }, token);

    expect(body.errors?.[0]).toMatchObject({
      message: "Registration is required before managing API keys",
      extensions: { code: "RegistrationRequiredError", equivalentHTTPStatusCode: 403 },
    });
  });
});
