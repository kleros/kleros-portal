import { expect, it, vi } from "vitest";

import { atlasQueryKeys } from "@/lib/atlas/queryKeys";

import { ADDRESS } from "@/test/jwt";
import { renderHookWithQuery } from "@/test/render";

import { useSessionSignOut } from "../useSessionSignOut";

vi.mock("wagmi", () => ({ useDisconnect: () => ({ disconnect: vi.fn() }) }));
vi.mock("@/lib/web3/wagmi", () => ({ wagmiConfig: {} }));

it("removes the cached API keys on sign-out", () => {
  const resetProvider = vi.fn();
  const { result, client } = renderHookWithQuery(() => useSessionSignOut(resetProvider));
  client.setQueryData(atlasQueryKeys.apiKeys(ADDRESS), [{ id: 1 }]);

  result.current.signOut();

  expect(client.getQueryData(atlasQueryKeys.apiKeys(ADDRESS))).toBeUndefined();
  expect(resetProvider).toHaveBeenCalled();
});
