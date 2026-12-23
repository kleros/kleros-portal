import type { ReactNode } from "react";

import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SessionContext } from "@/components/providers/SessionContext";

import { ADDRESS, signToken } from "@/test/jwt";
import { deferred } from "@/test/network";
import { testQueryClient } from "@/test/render";

import { useAgentSignIn } from "../useAgentSignIn";

vi.mock("wagmi", () => ({ useAccount: () => ({ address: ADDRESS }) }));

const stored = () => window.sessionStorage.getItem("authToken");
const store = (token: string) => window.sessionStorage.setItem("authToken", JSON.stringify(token));
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;

let assign: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.sessionStorage.clear();
  assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

function renderAgentSignIn() {
  const client = testQueryClient();
  return renderHook(() => useAgentSignIn("req123"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ signOut: vi.fn(), signOutOfAtlas: vi.fn() }}>
          {children}
        </SessionContext.Provider>
      </QueryClientProvider>
    ),
  });
}

it("does not navigate or clear a newer sign-in when the route answers after the page is gone, even if fetch ignores the abort", async () => {
  const routeAnswer = deferred<Response>();
  const fetchIgnoringAbort = vi.fn<typeof globalThis.fetch>(() => routeAnswer.promise);
  vi.stubGlobal("fetch", fetchIgnoringAbort);
  const { result, unmount } = renderAgentSignIn();
  store(await signToken({ sub: ADDRESS, exp: inOneHour() }));
  act(() => result.current.takeSignature());
  act(() => result.current.handOff());
  await waitFor(() => expect(fetchIgnoringAbort).toHaveBeenCalledOnce());

  unmount();
  const newer = await signToken({ sub: ADDRESS, exp: inOneHour(), fresh: true });
  store(newer);
  routeAnswer.resolve(Response.json({ redirectUrl: "https://client.test/cb" }));
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(assign).not.toHaveBeenCalled();
  expect(stored()).toBe(JSON.stringify(newer));
});

it("aborts and ignores every hand-off started by presses before a re-render when the page is gone", async () => {
  const first = deferred<Response>();
  const second = deferred<Response>();
  const fetchIgnoringAbort = vi
    .fn<typeof globalThis.fetch>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  vi.stubGlobal("fetch", fetchIgnoringAbort);
  const { result, unmount } = renderAgentSignIn();
  store(await signToken({ sub: ADDRESS, exp: inOneHour() }));
  act(() => result.current.takeSignature());
  act(() => {
    result.current.handOff();
    result.current.handOff();
  });
  await waitFor(() => expect(fetchIgnoringAbort).toHaveBeenCalledTimes(2));

  unmount();
  const newer = await signToken({ sub: ADDRESS, exp: inOneHour(), fresh: true });
  store(newer);
  for (const answer of [first, second]) answer.resolve(Response.json({ redirectUrl: "https://client.test/cb" }));
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(assign).not.toHaveBeenCalled();
  expect(stored()).toBe(JSON.stringify(newer));
  expect(fetchIgnoringAbort.mock.calls.map(([, init]) => init?.signal?.aborted)).toEqual([true, true]);
});
