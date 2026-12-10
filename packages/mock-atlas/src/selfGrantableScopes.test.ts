import { once } from "node:events";
import type { AddressInfo } from "node:net";

import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMockAtlasServer } from "./server";

const documents = {
  scopes: `query SelfGrantableScopes { selfGrantableScopes { scope description } }`,
  create: `mutation CreateApiKey($input: CreateApiKeyInput!) { createApiKey(input: $input) { id scopes } }`,
  nonce: `mutation GetNonce($address: Address!) { nonce(address: $address) }`,
  login: `mutation Login($message: String!, $signature: String!) { login(message: $message, signature: $signature) }`,
  addUser: `mutation AddUser($settings: AddUserSettingsDto!) { addUser(addUserSettings: $settings) }`,
  confirm: `mutation ConfirmEmail($address: Address!, $token: String!) {
    confirmEmail(confirmEmailInput: { address: $address, token: $token }) { isConfirmed }
  }`,
};

const SELF_GRANTABLE = [
  "ipfs:upload:courtv1",
  "ipfs:upload:courtv2",
  "ipfs:upload:foresight",
  "ipfs:upload:curate",
  "ipfs:upload:escrow",
  "ipfs:upload:governor",
  "ipfs:upload:reality",
  "ipfs:upload:tokenlist",
];
const ADMIN_ONLY = ["ipfs:upload:pohv2", "ipfs:upload:test", "throttle:bypass:ipfs"];

type GraphqlResponse = {
  data?: Record<string, unknown> | null;
  errors?: { message: string; extensions?: { code?: string } }[];
};
type SelfGrantableScope = { scope: string; description: string };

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

async function verified() {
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
  await gql(documents.addUser, { settings: { email: "builder@example.com", product: "CourtV2" } }, token);
  const { token: confirmation } = (await (
    await fetch(`${base}/__test/confirmation?address=${account.address}`)
  ).json()) as { token: string };
  await gql(documents.confirm, { address: account.address, token: confirmation });
  return token;
}

const scopes = async (token: string) => {
  const body = await gql(documents.scopes, {}, token);
  expect(body.errors).toBeUndefined();
  return body.data?.selfGrantableScopes as SelfGrantableScope[];
};

describe("selfGrantableScopes (A6)", () => {
  it("A6: answers each entry as a scope and a description string", async () => {
    const answer = await scopes(await verified());

    expect(answer).not.toEqual([]);
    for (const entry of answer) {
      expect(Object.keys(entry).sort()).toEqual(["description", "scope"]);
      expect(typeof entry.scope).toBe("string");
      expect(typeof entry.description).toBe("string");
    }
  });

  it("A6: lists the self-grantable scopes of its catalog and none of the admin-only ones", async () => {
    const answer = (await scopes(await verified())).map((entry) => entry.scope);

    expect([...answer].sort()).toEqual([...SELF_GRANTABLE].sort());
    for (const scope of ADMIN_ONLY) expect(answer).not.toContain(scope);
  });

  it("A6: createApiKey grants every scope the query lists, and refuses the admin-only ones", async () => {
    const token = await verified();

    for (const { scope } of await scopes(token)) {
      const body = await gql(documents.create, { input: { name: "Listed", scopes: [scope] } }, token);
      expect(body.errors, scope).toBeUndefined();
      expect((body.data?.createApiKey as { scopes: string[] }).scopes, scope).toEqual([scope]);
    }
    for (const scope of ADMIN_ONLY) {
      const body = await gql(documents.create, { input: { name: "Admin", scopes: [scope] } }, token);
      expect(body.errors?.[0]?.extensions?.code, scope).toBe("ScopeNotSelfGrantableError");
    }
  });
});
