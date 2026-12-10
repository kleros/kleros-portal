import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderHookWithQuery } from "@/test/render";

import { useSelfGrantableScopes } from "../get-scopes";

const serve = (answer: () => Response | Promise<Response>) =>
  vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>(async () => answer()));

describe("useSelfGrantableScopes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls a malformed answer an Atlas failure, not a lost connection", async () => {
    serve(() => Response.json({ data: { selfGrantableScopes: [{ description: "no id" }] } }));
    const { result } = renderHookWithQuery(useSelfGrantableScopes);

    await waitFor(() => expect(result.current).toMatchObject({ status: "failed", problem: "server" }), {
      timeout: 8_000,
    });
  }, 15_000);

  it("calls a request that got no answer a lost connection", async () => {
    serve(() => Promise.reject(new TypeError("Failed to fetch")));
    const { result } = renderHookWithQuery(useSelfGrantableScopes);

    await waitFor(() => expect(result.current).toMatchObject({ status: "failed", problem: "offline" }), {
      timeout: 8_000,
    });
  }, 15_000);
});
