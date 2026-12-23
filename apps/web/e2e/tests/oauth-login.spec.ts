import type { Page, Request } from "@playwright/test";

import { signToken } from "@/test/jwt";

import { atlas } from "../fixtures/atlas";
import { descopeStub } from "../fixtures/descope";
import { expect, test } from "../fixtures/test";
import type { WalletFixture } from "../fixtures/wallet";

const REQ_ID = "req123";
const LOGIN_PAGE = `/oauth/login?external_auth_req_id=${REQ_ID}`;
const REDIRECT_URL = "https://descope.test/flow/resume?step=consent";

const descope = descopeStub();

test.beforeAll(async () => {
  await descope.start();
});

test.afterAll(async () => {
  await descope.stop();
});

test.beforeEach(async () => {
  descope.calls.length = 0;
  descope.answer({ status: 200, body: { redirectUrl: REDIRECT_URL } });
  await atlas.reset();
});

const storedToken = (page: Page) => page.evaluate(() => window.sessionStorage.getItem("authToken"));

const logins = async () => (await atlas.requestsTo("login")).length;

const stepAction = (page: Page) => page.getByRole("main").getByRole("button");

async function catchDescopeHost(page: Page) {
  const requests: Request[] = [];
  await page.route("https://descope.test/**", async (route) => {
    requests.push(route.request());
    await route.fulfill({ contentType: "text/html", body: "<p>descope consent stand-in</p>" });
  });
  return requests;
}

function recordRouteCalls(page: Page) {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/oauth/login") requests.push(request);
  });
  return requests;
}

async function connect(page: Page, wallet: WalletFixture) {
  await wallet.connect();
  await expect(page.getByRole("button", { name: "Connect wallet" })).toHaveCount(0);
}

async function signWithWallet(page: Page, routeCalls: Request[]) {
  const loginsBefore = await logins();
  const routeCallsBefore = routeCalls.length;
  const action = stepAction(page);
  const signLabel = await action.innerText();
  await action.click();
  await expect.poll(logins).toBe(loginsBefore + 1);
  expect(routeCalls).toHaveLength(routeCallsBefore);
  await expect.poll(async () => (await action.isEnabled()) && (await action.innerText()) !== signLabel).toBe(true);
}

async function continueToRoute(page: Page) {
  const routeRequest = page.waitForRequest(
    (request) => new URL(request.url()).pathname === "/api/oauth/login" && request.method() === "POST",
  );
  await stepAction(page).click();
  return routeRequest;
}

const bearer = (request: Request) => request.headers().authorization?.replace(/^Bearer /, "");

test("A5 a stored Atlas session is cleared and the wallet must sign again", async ({ page, wallet }) => {
  const seeded = await signToken({ sub: wallet.address.toLowerCase(), exp: Math.floor(Date.now() / 1000) + 3600 });
  await page.addInitScript((token) => {
    if (window.sessionStorage.getItem("__seeded")) return;
    window.sessionStorage.setItem("__seeded", "1");
    window.sessionStorage.setItem("authToken", JSON.stringify(token));
  }, seeded);
  await catchDescopeHost(page);
  const routeCalls = recordRouteCalls(page);

  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await expect.poll(() => storedToken(page)).toBeNull();

  await signWithWallet(page, routeCalls);
  const sent = await continueToRoute(page);

  expect(await logins()).toBe(1);
  expect(bearer(sent)).toEqual(expect.any(String));
  expect(bearer(sent)).not.toBe(seeded);
});

test("A5 a session signed in on another portal page does not carry into an agent sign-in", async ({ page, wallet }) => {
  await page.goto("/notifications");
  await wallet.connect();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Where should we email you?" })).toBeVisible();
  const earlier = JSON.parse((await storedToken(page)) ?? "null") as string | null;
  expect(earlier).toEqual(expect.any(String));
  await atlas.shiftClock(5);
  await catchDescopeHost(page);
  const routeCalls = recordRouteCalls(page);

  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await expect.poll(() => storedToken(page)).toBeNull();

  await signWithWallet(page, routeCalls);
  const sent = await continueToRoute(page);

  expect(await logins()).toBe(2);
  expect(bearer(sent)).toEqual(expect.any(String));
  expect(bearer(sent)).not.toBe(earlier);
});

test("A6 after a new signature the page hands the token to the route and navigates to Descope's redirect", async ({
  page,
  wallet,
}) => {
  const descopeHost = await catchDescopeHost(page);
  const routeCalls = recordRouteCalls(page);

  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await signWithWallet(page, routeCalls);
  const sent = await continueToRoute(page);

  expect(sent.headers().authorization).toMatch(/^Bearer \S+$/);
  expect(sent.postDataJSON()).toEqual(expect.objectContaining({ externalAuthReqId: REQ_ID }));

  await page.waitForURL(REDIRECT_URL);
  expect(descope.calls).toEqual([
    {
      method: "POST",
      path: "/v1/mgmt/flow/externalauth/complete",
      body: {
        externalAuthReqId: REQ_ID,
        loginId: wallet.address.toLowerCase(),
        customClaims: { kleros_address: wallet.address.toLowerCase() },
      },
    },
  ]);
  expect(descopeHost).toHaveLength(1);
  expect(descopeHost[0]!.method()).toBe("GET");
  expect(descopeHost[0]!.isNavigationRequest()).toBe(true);
  expect(await logins()).toBe(1);

  await page.goto("/robots.txt");
  expect(await storedToken(page)).toBeNull();
});

test("A7 without a request id the page points to the AI client and offers no sign-in", async ({ page, wallet }) => {
  const aiClient = /\b(AI|agent|assistant|Claude|ChatGPT)\b/i;
  await page.goto("/oauth/login");

  await expect(page.getByRole("main").getByText(aiClient).first()).toBeVisible();

  await connect(page, wallet);
  await expect(page.getByRole("main").getByText(aiClient).first()).toBeVisible();
  await expect(stepAction(page)).toHaveCount(0);
  expect(await logins()).toBe(0);
});

test("A8 a route error shows its message, stays on the page and lets the user sign in again", async ({
  page,
  wallet,
}) => {
  descope.answer({ status: 500, body: { errorCode: "E000000", errorDescription: "stub failure" } });
  const descopeHost = await catchDescopeHost(page);
  const routeCalls = recordRouteCalls(page);

  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await signWithWallet(page, routeCalls);
  const routeResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/oauth/login");
  await continueToRoute(page);
  const answered = await routeResponse;

  expect(answered.ok()).toBe(false);
  const { error } = (await answered.json()) as { error: { message: string } };
  await expect(page.getByText(error.message).first()).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/oauth/login");
  expect(new URL(page.url()).searchParams.get("external_auth_req_id")).toBe(REQ_ID);
  expect(descopeHost).toHaveLength(0);

  await connect(page, wallet);
  await signWithWallet(page, routeCalls);
  expect(await logins()).toBe(2);
});
