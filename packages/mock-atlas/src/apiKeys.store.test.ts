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
  createApiKey(store, ADDRESS, { name: "Production", scopes: ["ipfs:upload:courtv2"] });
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
    createApiKey(store, ADDRESS, { name: "Again", scopes: ["ipfs:upload:courtv2"] });

    expect(listApiKeys(store, ADDRESS).map((key) => key.id)).toEqual([1]);
  });
});
