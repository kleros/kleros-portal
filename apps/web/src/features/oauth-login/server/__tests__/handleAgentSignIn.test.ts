// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ATLAS_URI = "https://atlas.test";

let handleAgentSignIn: (request: Request) => Promise<Response>;
let fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>;
let atlasAnswer: unknown;

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_ATLAS_URI", ATLAS_URI);
  vi.stubEnv("DESCOPE_PROJECT_ID", "P2project");
  vi.stubEnv("DESCOPE_MANAGEMENT_KEY", "K2key");
  vi.stubEnv("DESCOPE_BASE_URL", "https://descope.test");
  fetchSpy = vi.fn<typeof fetch>(async () => Response.json(atlasAnswer));
  vi.stubGlobal("fetch", fetchSpy);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.resetModules();
  ({ handleAgentSignIn } = await import("../handleAgentSignIn"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  ["an object", { message: "boom" }],
  ["a list holding null", [null]],
])("an Atlas answer whose errors are %s gives 502 atlas_failed without calling Descope", async (_, errors) => {
  atlasAnswer = { data: null, errors };

  const response = await handleAgentSignIn(
    new Request("http://localhost:3000/api/oauth/login", {
      method: "POST",
      headers: { authorization: "Bearer token", "content-type": "application/json" },
      body: JSON.stringify({ externalAuthReqId: "req123" }),
    }),
  );

  expect(response.status).toBe(502);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect((await response.json()).error.code).toBe("atlas_failed");
  expect(fetchSpy.mock.calls.map(([url]) => String(url))).toEqual([`${ATLAS_URI}/graphql`]);
});
