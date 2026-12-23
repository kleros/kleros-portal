import fc from "fast-check";
import { afterEach, expect, it, vi } from "vitest";

import { requestAgentSignIn } from "../agentSignIn";

afterEach(() => vi.unstubAllGlobals());

const answer = (response: Response) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async () => response),
  );

const handOff = () =>
  requestAgentSignIn({ externalAuthReqId: "req123", atlasToken: "a.b.c", signal: new AbortController().signal });

it("resolves to the route's https redirect", async () => {
  answer(Response.json({ redirectUrl: "https://descope.test/flow?step=consent" }));

  await expect(handOff()).resolves.toBe("https://descope.test/flow?step=consent");
});

it("rejects with the route's own message", async () => {
  answer(Response.json({ error: { code: "unauthenticated", message: "Sign in again." } }, { status: 401 }));

  await expect(handOff()).rejects.toThrow("Sign in again.");
});

it("rejects with its own message when the route's answer is not JSON", async () => {
  answer(new Response("<html>bad gateway</html>", { status: 502 }));

  await expect(handOff()).rejects.toThrow("The sign-in did not go through. Start again from your AI client.");
});

it("property: never resolves to a redirect that is not https, even on a 200", async () => {
  const otherScheme = fc.oneof(
    fc.webUrl({ validSchemes: ["http", "ftp", "ws", "file"] }),
    fc.constantFrom("javascript:alert(1)", "data:text/html,x", "//descope.test/x", "/relative"),
  );
  await fc.assert(
    fc.asyncProperty(otherScheme, async (redirectUrl) => {
      answer(Response.json({ redirectUrl }));
      await expect(handOff()).rejects.toThrow();
    }),
    { numRuns: 30 },
  );
});
