// @vitest-environment node
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { format } from "node:util";

import fc from "fast-check";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ADDRESS, signToken } from "@/test/jwt";

const PROJECT_ID = "P2oauthloginproject";
const MANAGEMENT_KEY = "K2-sentinel-management-key-never-echoed";
const REQ_ID = "req123";
const ATLAS_ADDRESS = "0xAbC0000000000000000000000000000000000001";
const LOWERCASE_ADDRESS = "0xabc0000000000000000000000000000000000001";
const REDIRECT_URL = "https://descope.test/flow/resume?step=consent&code=one-time-secret";
const COMPLETE_PATH = "/v1/mgmt/flow/externalauth/complete";

const in1h = () => Math.floor(Date.now() / 1000) + 3600;
let VALID_TOKEN: string;
let INVALID_TOKEN: string;
let EXPIRED_TOKEN: string;
let NO_USER_TOKEN: string;
let ATLAS_FAULT_TOKEN: string;

interface Recorded {
  method: string;
  path: string;
  authorization: string | undefined;
  raw: string;
}

const atlasCalls: Recorded[] = [];
const descopeCalls: Recorded[] = [];
let descopeAnswer: { status: number; body: string; location?: string };

const record = (req: IncomingMessage, into: Recorded[], then: (raw: string) => void) => {
  let raw = "";
  req.on("data", (chunk: Buffer) => (raw += chunk.toString()));
  req.on("end", () => {
    into.push({ method: req.method ?? "", path: req.url ?? "", authorization: req.headers.authorization, raw });
    then(raw);
  });
};

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const atlasAuthError = (message: string, code: string) => ({
  data: null,
  errors: [
    {
      message,
      locations: [{ line: 1, column: 3 }],
      path: ["user"],
      extensions: { code, timestamp: new Date().toISOString(), equivalentHTTPStatusCode: 401 },
    },
  ],
});

const atlasServer = createServer((req, res) =>
  record(req, atlasCalls, () => {
    const token = req.headers.authorization?.replace(/^Bearer /, "");
    if (token === VALID_TOKEN) return json(res, 200, { data: { user: { address: ATLAS_ADDRESS } } });
    if (token === NO_USER_TOKEN) return json(res, 200, { data: { user: null } });
    if (token === ATLAS_FAULT_TOKEN) return json(res, 500, { message: "internal error" });
    if (token === EXPIRED_TOKEN) return json(res, 200, atlasAuthError("Expired Token", "ExpiredTokenError"));
    if (!token) return json(res, 200, atlasAuthError("An Auth token must be provided", "NoTokenProvidedError"));
    return json(res, 200, atlasAuthError("Invalid Token", "InvalidTokenError"));
  }),
);

const descopeServer = createServer((req, res) =>
  record(req, descopeCalls, () => {
    res.writeHead(descopeAnswer.status, {
      "content-type": "application/json",
      ...(descopeAnswer.location ? { location: descopeAnswer.location } : {}),
    });
    res.end(descopeAnswer.body);
  }),
);

const listen = (server: Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );

let atlasUrl: string;
let descopeUrl: string;
let POST: (request: Request) => Promise<Response>;

async function loadRoute(overrides: Record<string, string | undefined> = {}) {
  vi.stubEnv("NEXT_PUBLIC_ATLAS_URI", atlasUrl);
  vi.stubEnv("DESCOPE_PROJECT_ID", PROJECT_ID);
  vi.stubEnv("DESCOPE_MANAGEMENT_KEY", MANAGEMENT_KEY);
  vi.stubEnv("DESCOPE_BASE_URL", descopeUrl);
  for (const [name, value] of Object.entries(overrides)) vi.stubEnv(name, value);
  vi.resetModules();
  return (await import("../route")).POST;
}

beforeAll(async () => {
  VALID_TOKEN = await signToken({ sub: ADDRESS, exp: in1h() });
  INVALID_TOKEN = await signToken({ sub: LOWERCASE_ADDRESS, exp: in1h(), forged: true });
  EXPIRED_TOKEN = await signToken({ sub: LOWERCASE_ADDRESS, exp: 1 });
  NO_USER_TOKEN = await signToken({ sub: LOWERCASE_ADDRESS, exp: in1h(), nouser: true });
  ATLAS_FAULT_TOKEN = await signToken({ sub: LOWERCASE_ADDRESS, exp: in1h(), fault: true });
  atlasUrl = await listen(atlasServer);
  descopeUrl = await listen(descopeServer);
});

afterAll(async () => {
  await new Promise((resolve) => atlasServer.close(resolve));
  await new Promise((resolve) => descopeServer.close(resolve));
});

let consoleText: () => string;

beforeEach(async () => {
  atlasCalls.length = 0;
  descopeCalls.length = 0;
  descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl: REDIRECT_URL }) };
  const spies = (["log", "info", "warn", "error", "debug", "trace"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
  consoleText = () => spies.flatMap((spy) => spy.mock.calls.map((args) => format(...args))).join("\n");
  POST = await loadRoute();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const call = (route: typeof POST, body: unknown, authorization?: string) =>
  route(
    new Request("http://localhost:3000/api/oauth/login", {
      method: "POST",
      headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const signIn = (body: unknown, authorization: string | null = `Bearer ${VALID_TOKEN}`) =>
  call(POST, body, authorization ?? undefined);

const EXPECTED_DESCOPE_BODY = {
  externalAuthReqId: REQ_ID,
  loginId: LOWERCASE_ADDRESS,
  customClaims: { kleros_address: LOWERCASE_ADDRESS },
};

const descopeBodies = () => descopeCalls.map((recorded) => JSON.parse(recorded.raw) as unknown);

const expectErrorBody = (body: unknown) =>
  expect(body).toEqual({ error: { code: expect.any(String), message: expect.any(String) } });

describe("A1 the route takes the identity from Atlas only", () => {
  it("A1 sends Descope Atlas's address, lowercased, and answers 200 with Descope's https redirect", async () => {
    const response = await signIn({ externalAuthReqId: REQ_ID });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ redirectUrl: REDIRECT_URL });
    expect(descopeCalls.map(({ method, path }) => ({ method, path }))).toEqual([
      { method: "POST", path: COMPLETE_PATH },
    ]);
    expect(descopeBodies()).toEqual([EXPECTED_DESCOPE_BODY]);
  });

  it("A1 an address and roles in the request body change nothing in the Descope call", async () => {
    const response = await signIn({
      externalAuthReqId: REQ_ID,
      address: "0x0000000000000000000000000000000000000bad",
      roles: ["admin"],
    });

    expect(response.status).toBe(200);
    expect(descopeBodies()).toEqual([EXPECTED_DESCOPE_BODY]);
  });

  it("A1 property: any other body fields leave the Descope call exactly as without them", async () => {
    const extraKey = fc
      .oneof(
        fc.constantFrom("address", "roles", "loginId", "customClaims", "kleros_address", "sub", "redirectUrl"),
        fc.string({ minLength: 1, maxLength: 12 }),
      )
      .filter((key) => key !== "externalAuthReqId" && key !== "__proto__");
    await fc.assert(
      fc.asyncProperty(fc.dictionary(extraKey, fc.jsonValue(), { minKeys: 1, maxKeys: 4 }), async (extras) => {
        descopeCalls.length = 0;
        const response = await signIn({ ...extras, externalAuthReqId: REQ_ID });
        expect(response.status).toBe(200);
        expect(descopeBodies()).toEqual([EXPECTED_DESCOPE_BODY]);
      }),
      { numRuns: 25 },
    );
  });

  it("A1 property: an absolute https redirect from Descope is answered as given", async () => {
    const segment = fc.stringMatching(/^[a-z0-9]{1,10}$/);
    const httpsUrl = fc
      .tuple(segment, segment, fc.array(segment, { maxLength: 3 }), segment)
      .map(([sub, host, path, step]) => `https://${sub}.${host}.test/${path.join("/")}?step=${step}`);
    await fc.assert(
      fc.asyncProperty(httpsUrl, async (redirectUrl) => {
        descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl }) };
        const response = await signIn({ externalAuthReqId: REQ_ID });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ redirectUrl });
      }),
      { numRuns: 20 },
    );
  });
});

describe("A2 the route refuses without calling Descope", () => {
  it("A2 no Authorization header gives 401", async () => {
    const response = await signIn({ externalAuthReqId: REQ_ID }, null);

    expect(response.status).toBe(401);
    expectErrorBody(await response.json());
    expect(descopeCalls).toEqual([]);
  });

  it.each([
    ["an invalid token", () => INVALID_TOKEN],
    ["an expired token", () => EXPIRED_TOKEN],
  ])("A2 a token Atlas answers 401 for gives 401: %s", async (_label, token) => {
    const response = await signIn({ externalAuthReqId: REQ_ID }, `Bearer ${token()}`);

    expect(response.status).toBe(401);
    expectErrorBody(await response.json());
    expect(atlasCalls.length).toBeGreaterThan(0);
    expect(descopeCalls).toEqual([]);
  });

  it.each([
    ["a body that is not JSON", "not json"],
    ["no externalAuthReqId", {}],
    ["an empty externalAuthReqId", { externalAuthReqId: "" }],
    ["a numeric externalAuthReqId", { externalAuthReqId: 123 }],
    ["a null externalAuthReqId", { externalAuthReqId: null }],
    ["an array externalAuthReqId", { externalAuthReqId: ["req123"] }],
    ["a JSON array body", [{ externalAuthReqId: REQ_ID }]],
  ])("A2 %s gives 400 and Atlas is not called", async (_label, body) => {
    const response = await signIn(body);

    expect(response.status).toBe(400);
    expectErrorBody(await response.json());
    expect(atlasCalls).toEqual([]);
    expect(descopeCalls).toEqual([]);
  });

  it("A2 property: a body without a non-empty string externalAuthReqId gives 400 and calls neither Atlas nor Descope", async () => {
    const notANonEmptyString = fc.oneof(
      fc.constant(""),
      fc.integer(),
      fc.boolean(),
      fc.constant(null),
      fc.array(fc.string()),
      fc.object(),
    );
    const badBody = fc
      .oneof(
        fc.jsonValue(),
        fc.record({ externalAuthReqId: notANonEmptyString, roles: fc.jsonValue() }, { requiredKeys: [] }),
      )
      .filter((body) => {
        if (typeof body !== "object" || body === null || Array.isArray(body)) return true;
        const id = (body as Record<string, unknown>).externalAuthReqId;
        return !(typeof id === "string" && id.length > 0);
      });
    await fc.assert(
      fc.asyncProperty(badBody, async (body) => {
        atlasCalls.length = 0;
        descopeCalls.length = 0;
        const response = await signIn(JSON.stringify(body));
        expect(response.status).toBe(400);
        expect(atlasCalls).toEqual([]);
        expect(descopeCalls).toEqual([]);
      }),
      { numRuns: 40 },
    );
  });

  it.each([["DESCOPE_PROJECT_ID"], ["DESCOPE_MANAGEMENT_KEY"]])("A2 a missing %s gives 500", async (name) => {
    const route = await loadRoute({ [name]: undefined });

    const response = await call(route, { externalAuthReqId: REQ_ID }, `Bearer ${VALID_TOKEN}`);

    expect(response.status).toBe(500);
    expectErrorBody(await response.json());
    expect(descopeCalls).toEqual([]);
  });
});

describe("A3 the route never passes on an unsafe or failed Descope answer", () => {
  it.each([[400], [401], [404], [500], [503]])("A3 a Descope %i answer gives 502", async (status) => {
    descopeAnswer = { status, body: JSON.stringify({ errorCode: "E000000", errorDescription: "refused" }) };

    const response = await signIn({ externalAuthReqId: REQ_ID });

    expect(response.status).toBe(502);
    expectErrorBody(await response.json());
  });

  it("A3 a Descope non-2xx answer gives 502 even when it carries an https redirect", async () => {
    descopeAnswer = { status: 500, body: JSON.stringify({ redirectUrl: REDIRECT_URL }) };

    const response = await signIn({ externalAuthReqId: REQ_ID });

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(REDIRECT_URL);
  });

  it.each([[301], [302], [307], [308]])(
    "A3 a Descope %i back to its own host is not followed, so the management key is sent once",
    async (status) => {
      descopeAnswer = { status, location: "/elsewhere", body: JSON.stringify({ redirectUrl: REDIRECT_URL }) };

      const response = await signIn({ externalAuthReqId: REQ_ID });

      expect(response.status).toBe(502);
      expect(descopeCalls.map(({ path }) => path)).toEqual([COMPLETE_PATH]);
    },
  );

  it.each([
    ["javascript:alert(1)"],
    ["http://x.example/"],
    ["/flow/resume?step=consent"],
    ["//descope.test/flow/resume"],
    ["data:text/html,<script>alert(1)</script>"],
    ["ftp://x.example/"],
  ])("A3 a redirectUrl of %s gives 502 and is not in the response", async (redirectUrl) => {
    descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl }) };

    const response = await signIn({ externalAuthReqId: REQ_ID });

    expect(response.status).toBe(502);
    const text = await response.text();
    expectErrorBody(JSON.parse(text));
    expect(text).not.toContain(redirectUrl);
  });

  it.each([["https://"], ["https:"], ["https://[descope.test]/"]])(
    "A3 a redirectUrl of %s starts with https but is not an absolute URL: 502",
    async (redirectUrl) => {
      descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl }) };

      const response = await signIn({ externalAuthReqId: REQ_ID });

      expect(response.status).toBe(502);
      expectErrorBody(await response.json());
    },
  );

  it("A3 a redirectUrl with a host that is not valid is not in the response", async () => {
    const redirectUrl = "https://exa mple.test/flow/resume?code=one-time-secret";
    descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl }) };

    const response = await signIn({ externalAuthReqId: REQ_ID });

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(redirectUrl);
  });

  it("A3 property: an absolute URL with any scheme but https gives 502 and is not in the response", async () => {
    const otherScheme = fc.webUrl({ validSchemes: ["http", "ftp", "ws", "wss", "file"], withQueryParameters: true });
    await fc.assert(
      fc.asyncProperty(otherScheme, async (redirectUrl) => {
        descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl }) };
        const response = await signIn({ externalAuthReqId: REQ_ID });
        expect(response.status).toBe(502);
        expect(await response.text()).not.toContain(redirectUrl);
      }),
      { numRuns: 25 },
    );
  });
});

describe("D26 failures between Atlas and Descope", () => {
  it.each([
    ["Atlas fails", () => ATLAS_FAULT_TOKEN],
    ["Atlas answers no user", () => NO_USER_TOKEN],
  ])("D26 %s: 502 and Descope is not called", async (_label, token) => {
    const response = await signIn({ externalAuthReqId: REQ_ID }, `Bearer ${token()}`);

    expect(response.status).toBe(502);
    expectErrorBody(await response.json());
    expect(descopeCalls).toEqual([]);
  });

  it("D26 a Descope body that is not JSON gives 502", async () => {
    descopeAnswer = { status: 200, body: "<html>not json</html>" };

    const response = await signIn({ externalAuthReqId: REQ_ID });

    expect(response.status).toBe(502);
    expectErrorBody(await response.json());
  });

  it("D26 Descope unreachable gives 502", async () => {
    const closed = createServer();
    const closedUrl = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    const route = await loadRoute({ DESCOPE_BASE_URL: closedUrl });

    const response = await call(route, { externalAuthReqId: REQ_ID }, `Bearer ${VALID_TOKEN}`);

    expect(response.status).toBe(502);
    expectErrorBody(await response.json());
  });

  it("D26 the Descope env is checked before the Authorization header", async () => {
    const route = await loadRoute({ DESCOPE_MANAGEMENT_KEY: undefined });

    const response = await call(route, { externalAuthReqId: REQ_ID });

    expect(response.status).toBe(500);
  });

  it("D26 the Authorization header is checked before the body", async () => {
    const response = await signIn({}, null);

    expect(response.status).toBe(401);
  });
});

describe("A4 secrets stay on the server", () => {
  interface Path {
    name: string;
    run: () => Promise<Response>;
    status: number;
    leaks: () => string[];
  }

  const unsafeRedirect = "javascript:alert(1)//one-time-secret";
  const paths: Path[] = [
    {
      name: "success",
      run: () => signIn({ externalAuthReqId: REQ_ID }),
      status: 200,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "no Authorization header",
      run: () => signIn({ externalAuthReqId: REQ_ID }, null),
      status: 401,
      leaks: () => [MANAGEMENT_KEY],
    },
    {
      name: "token Atlas rejects",
      run: () => signIn({ externalAuthReqId: REQ_ID }, `Bearer ${INVALID_TOKEN}`),
      status: 401,
      leaks: () => [INVALID_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "bad body",
      run: () => signIn({ externalAuthReqId: "" }),
      status: 400,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "missing project id",
      run: async () =>
        call(
          await loadRoute({ DESCOPE_PROJECT_ID: undefined }),
          { externalAuthReqId: REQ_ID },
          `Bearer ${VALID_TOKEN}`,
        ),
      status: 500,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "missing management key",
      run: async () =>
        call(
          await loadRoute({ DESCOPE_MANAGEMENT_KEY: undefined }),
          { externalAuthReqId: REQ_ID },
          `Bearer ${VALID_TOKEN}`,
        ),
      status: 500,
      leaks: () => [VALID_TOKEN],
    },
    {
      name: "Atlas fails",
      run: () => signIn({ externalAuthReqId: REQ_ID }, `Bearer ${ATLAS_FAULT_TOKEN}`),
      status: 502,
      leaks: () => [ATLAS_FAULT_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "Atlas answers no user",
      run: () => signIn({ externalAuthReqId: REQ_ID }, `Bearer ${NO_USER_TOKEN}`),
      status: 502,
      leaks: () => [NO_USER_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "Descope unreachable",
      run: async () => {
        const closed = createServer();
        const closedUrl = await listen(closed);
        await new Promise((resolve) => closed.close(resolve));
        return call(
          await loadRoute({ DESCOPE_BASE_URL: closedUrl }),
          { externalAuthReqId: REQ_ID },
          `Bearer ${VALID_TOKEN}`,
        );
      },
      status: 502,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY],
    },
    {
      name: "Descope non-2xx",
      run: () => {
        descopeAnswer = { status: 500, body: JSON.stringify({ redirectUrl: REDIRECT_URL }) };
        return signIn({ externalAuthReqId: REQ_ID });
      },
      status: 502,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY, REDIRECT_URL],
    },
    {
      name: "unsafe redirect",
      run: () => {
        descopeAnswer = { status: 200, body: JSON.stringify({ redirectUrl: unsafeRedirect }) };
        return signIn({ externalAuthReqId: REQ_ID });
      },
      status: 502,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY, unsafeRedirect],
    },
    {
      name: "Descope body not JSON",
      run: () => {
        descopeAnswer = { status: 200, body: "not json" };
        return signIn({ externalAuthReqId: REQ_ID });
      },
      status: 502,
      leaks: () => [VALID_TOKEN, MANAGEMENT_KEY],
    },
  ];

  it.each(paths.map((path) => [path.name, path] as const))(
    "A4 %s: cache-control no-store, and no token, key or redirect URL in the console",
    async (_name, path) => {
      const response = await path.run();

      expect(response.status).toBe(path.status);
      const directives = (response.headers.get("cache-control") ?? "").split(",").map((part) => part.trim());
      expect(directives).toContain("no-store");
      const logged = consoleText();
      for (const secret of [...path.leaks(), MANAGEMENT_KEY, REDIRECT_URL]) expect(logged).not.toContain(secret);
    },
  );

  it.each(paths.filter((path) => path.status !== 200).map((path) => [path.name, path] as const))(
    "D26 %s: the error body holds no token, key or redirect URL",
    async (_name, path) => {
      const response = await path.run();

      const text = await response.text();
      expectErrorBody(JSON.parse(text));
      for (const secret of [...path.leaks(), MANAGEMENT_KEY, REDIRECT_URL]) expect(text).not.toContain(secret);
    },
  );
});
