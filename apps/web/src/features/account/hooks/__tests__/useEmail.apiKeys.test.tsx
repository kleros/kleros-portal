import { useAtlasProvider } from "@kleros/kleros-app";
import { act } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { atlasQueryKeys } from "@/lib/atlas/queryKeys";

import { testAtlas } from "@/test/atlas";
import { ADDRESS } from "@/test/jwt";
import { renderHookWithQuery } from "@/test/render";

import { useEmail } from "../useEmail";

vi.mock("@kleros/kleros-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@kleros/kleros-app")>()),
  useAtlasProvider: vi.fn(),
}));

const KEYS = atlasQueryKeys.apiKeys(ADDRESS);

beforeEach(() => {
  const atlas = testAtlas();
  atlas.addUser.mockResolvedValue(true);
  atlas.deleteUser.mockResolvedValue(true);
  vi.mocked(useAtlasProvider).mockReturnValue(atlas);
});

it("drops the cached API keys when the email is removed, since Atlas deletes them with the user", async () => {
  const { result, client } = renderHookWithQuery(useEmail);
  client.setQueryData(KEYS, [{ id: 1 }]);

  await act(() => result.current.remove.mutateAsync());

  expect(client.getQueryData(KEYS)).toBeUndefined();
});

it("marks the cached API keys stale when an email is added", async () => {
  const { result, client } = renderHookWithQuery(useEmail);
  client.setQueryData(KEYS, [{ id: 1 }]);

  await act(() => result.current.add.mutateAsync("builder@example.com"));

  expect(client.getQueryState(KEYS)?.isInvalidated).toBe(true);
});
