// @vitest-environment node
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import fc from "fast-check";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ADDRESS, signToken } from "@/test/jwt";

const PROJECT_ID = "P2redirectproject";
const MANAGEMENT_KEY = "K2-redirect-sentinel-management-key";
const REQ_ID = "req-redirect";
const ATLAS_ADDRESS = "0xAbC0000000000000000000000000000000000002";
const COMPLETE_PATH = "/v1/mgmt/flow/externalauth/complete";
const DESCOPE_REDIRECT = "https://descope.test/flow/resume?step=consent";
const ELSEWHERE_REDIRECT = "https://client.test/cb";

let token: string;
let completeAnswer: { status: number; location?: string; body: string };

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const drain = (req: NodeJS.ReadableStream, then: () => void) => {
  req.resume();
  req.on("end", then);
};

const atlasServer = createServer((req, res) =>
  drain(req, () => json(res, 200, { data: { user: { address: ATLAS_ADDRESS } } })),
);

const descopeServer = createServer((req, res) =>
  drain(req, () => {
    if (req.url !== COMPLETE_PATH) return json(res, 200, { redirectUrl: ELSEWHERE_REDIRECT });
    res.writeHead(completeAnswer.status, {
      "content-type": "application/json",
      ...(completeAnswer.location ? { location: completeAnswer.location } : {}),
    });
    res.end(completeAnswer.body);
  }),
);

const elsewhereServer = createServer((req, res) =>
  drain(req, () => json(res, 200, { redirectUrl: ELSEWHERE_REDIRECT })),
);

const listen = (server: Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );

let atlasUrl: string;
let descopeUrl: string;
let elsewhereUrl: string;
let POST: (request: Request) => Promise<Response>;

beforeAll(async () => {
  token = await signToken({ sub: ADDRESS, exp: Math.floor(Date.now() / 1000) + 3600 });
  atlasUrl = await listen(atlasServer);
  descopeUrl = await listen(descopeServer);
  elsewhereUrl = await listen(elsewhereServer);
});

afterAll(async () => {
  await Promise.all(
    [atlasServer, descopeServer, elsewhereServer].map((server) => new Promise((resolve) => server.close(resolve))),
  );
});

beforeEach(async () => {
  completeAnswer = { status: 200, body: JSON.stringify({ redirectUrl: DESCOPE_REDIRECT }) };
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
  vi.stubEnv("NEXT_PUBLIC_ATLAS_URI", atlasUrl);
  vi.stubEnv("DESCOPE_PROJECT_ID", PROJECT_ID);
  vi.stubEnv("DESCOPE_MANAGEMENT_KEY", MANAGEMENT_KEY);
  vi.stubEnv("DESCOPE_BASE_URL", descopeUrl);
  vi.resetModules();
  POST = (await import("../route")).POST;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const signIn = () =>
  POST(
    new Request("http://localhost:3000/api/oauth/login", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ externalAuthReqId: REQ_ID }),
    }),
  );

const redirectTo = (status: number, location: string) => {
  completeAnswer = { status, location, body: JSON.stringify({ redirectUrl: ELSEWHERE_REDIRECT }) };
};

const expectDescopeFailed = async (response: Response, location: string) => {
  expect(response.status).toBe(502);
  const text = await response.text();
  expect(JSON.parse(text)).toMatchObject({ error: { code: "descope_failed" } });
  const resolved = new URL(location, descopeUrl).href;
  for (const secret of [ELSEWHERE_REDIRECT, location, resolved, token, MANAGEMENT_KEY]) {
    expect(text).not.toContain(secret);
  }
};

describe("A1 a redirect from Descope's externalauth/complete gives 502 descope_failed", () => {
  it.each([[301], [302], [307], [308]])(
    "A1 a Descope %i to /elsewhere, which answers 200 with a redirectUrl, gives 502 descope_failed",
    async (status) => {
      redirectTo(status, "/elsewhere");

      await expectDescopeFailed(await signIn(), "/elsewhere");
    },
  );

  it.each([[301], [302], [307], [308]])(
    "A1 a Descope %i to another host that answers 200 with a redirectUrl gives 502 descope_failed",
    async (status) => {
      const location = `${elsewhereUrl}/cb`;
      redirectTo(status, location);

      await expectDescopeFailed(await signIn(), location);
    },
  );

  it("A1 property: a Descope 301, 302, 307 or 308 to any URL gives 502 descope_failed", async () => {
    const segment = fc.stringMatching(/^[a-z0-9]{1,10}$/);
    const location = fc.oneof(
      fc.array(segment, { maxLength: 3 }).map((parts) => `/moved/${parts.join("/")}`),
      fc.array(segment, { maxLength: 3 }).map((parts) => `${elsewhereUrl}/${parts.join("/")}`),
      fc.array(segment, { maxLength: 3 }).map((parts) => `${descopeUrl}/${parts.join("/")}`),
    );
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(301, 302, 307, 308), location, async (status, where) => {
        redirectTo(status, where);
        await expectDescopeFailed(await signIn(), where);
      }),
      { numRuns: 30 },
    );
  });

  it("A2 a plain Descope 200 from the same stub still gives 200 with its redirectUrl", async () => {
    const response = await signIn();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ redirectUrl: DESCOPE_REDIRECT });
  });
});
