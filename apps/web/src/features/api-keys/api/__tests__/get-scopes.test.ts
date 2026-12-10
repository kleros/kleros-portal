import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderHookWithQuery } from "@/test/render";

import { useSelfGrantableScopes } from "../get-scopes";

const serve = (answer: () => Response | Promise<Response>) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async () => answer()),
  );

describe("useSelfGrantableScopes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["null", null],
    ["an entry without scope", [{ description: "no id" }]],
  ])("calls a malformed answer (%s) an Atlas failure at once, without asking again", async (_name, answer) => {
    serve(() => Response.json({ data: { selfGrantableScopes: answer } }));
    const { result, client } = renderHookWithQuery(useSelfGrantableScopes);

    await waitFor(() => expect(result.current).toMatchObject({ status: "failed", problem: "server" }));
    expect(client.getQueryState(["selfGrantableScopes"])).toMatchObject({ status: "error", fetchStatus: "idle" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("calls a request that got no answer a lost connection", async () => {
    serve(() => Promise.reject(new TypeError("Failed to fetch")));
    const { result } = renderHookWithQuery(useSelfGrantableScopes);

    await waitFor(() => expect(result.current).toMatchObject({ status: "failed", problem: "offline" }));
  });

  it("calls a refresh failed at its first unanswered attempt, before the retries end", async () => {
    let online = true;
    serve(() =>
      online
        ? Response.json({ data: { selfGrantableScopes: [{ scope: "s", description: "d" }] } })
        : Promise.reject(new TypeError("Failed to fetch")),
    );
    const { result, client } = renderHookWithQuery(useSelfGrantableScopes);
    await waitFor(() => expect(result.current).toMatchObject({ status: "ready" }));

    online = false;
    await act(() => void client.refetchQueries({ queryKey: ["selfGrantableScopes"] }));

    await waitFor(() => expect(result.current).toMatchObject({ status: "failed", problem: "offline" }));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stays failed while Try again waits for its answer, and is ready once a good answer arrives", async () => {
    const good = () => Response.json({ data: { selfGrantableScopes: [{ scope: "s", description: "d" }] } });
    let answer: () => Response | Promise<Response> = good;
    serve(() => answer());
    const { result, client } = renderHookWithQuery(useSelfGrantableScopes);
    await waitFor(() => expect(result.current).toMatchObject({ status: "ready" }));

    answer = () => new Response("Internal Server Error", { status: 500 });
    await act(() => void client.refetchQueries({ queryKey: ["selfGrantableScopes"] }));
    await waitFor(() => expect(result.current).toMatchObject({ status: "failed", problem: "server" }));

    let answerRetry = (_response: Response) => {};
    answer = () => new Promise<Response>((resolve) => (answerRetry = resolve));
    const failed = result.current;
    if (failed.status !== "failed") throw new Error("expected a failed answer");
    act(() => failed.retry());

    await waitFor(() => expect(client.getQueryState(["selfGrantableScopes"])?.fetchStatus).toBe("fetching"));
    expect(result.current).toMatchObject({ status: "failed", problem: "server" });

    await act(async () => answerRetry(good()));
    await waitFor(() => expect(result.current).toMatchObject({ status: "ready" }));
  });
});
