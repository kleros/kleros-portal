import { describe, expect, it } from "vitest";

import { createApiKey, listApiKeys } from "./apiKeys";
import { createStore, deleteUser, reset } from "./store";

const ADDRESS = "0x00000000000000000000000000000000000000aa";

function verifiedStore() {
  const store = createStore();
  store.users.set(ADDRESS, {
    address: ADDRESS,
    email: "builder@example.com",
    isEmailVerified: true,
    emailUpdateableAt: new Date(0).toISOString(),
    lastEmailUpdatedAt: "",
    roles: ["user"],
  });
  createApiKey(store, ADDRESS, { name: "Production", scopes: ["court-v2:evidence:create"] });
  return store;
}

describe("API keys in the store", () => {
  it("removes an account's keys with the account", () => {
    const store = verifiedStore();

    deleteUser(store, ADDRESS);

    expect(store.apiKeys.size).toBe(0);
  });

  it("clears keys and restarts ids on reset", () => {
    const store = verifiedStore();

    reset(store);
    store.users.set(ADDRESS, verifiedStore().users.get(ADDRESS)!);
    createApiKey(store, ADDRESS, { name: "Again", scopes: ["court-v2:evidence:create"] });

    expect(listApiKeys(store, ADDRESS).map((key) => key.id)).toEqual([1]);
  });
});

const codeOf = (action: () => unknown) => {
  try {
    action();
    return "created";
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe("the order of Atlas's create checks", () => {
  it("refuses bad input with 400 before asking whether the wallet is registered", () => {
    const store = createStore();

    expect(codeOf(() => createApiKey(store, ADDRESS, { name: "bad!", scopes: ["court-v2:evidence:create"] }))).toBe(
      "HttpClientError",
    );
  });

  it("refuses an empty scope list with 400", () => {
    expect(codeOf(() => createApiKey(verifiedStore(), ADDRESS, { name: "ok", scopes: [] }))).toBe("HttpClientError");
  });

  it("refuses an unknown scope with 400, not as a scope the account may not grant", () => {
    expect(
      codeOf(() => createApiKey(verifiedStore(), ADDRESS, { name: "ok", scopes: ["court-v2:evidence:retired"] })),
    ).toBe("HttpClientError");
  });
});
