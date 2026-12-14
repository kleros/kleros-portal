import type { Page } from "@playwright/test";

import { signToken } from "@/test/jwt";

import { atlas } from "../fixtures/atlas";
import { descopeStub } from "../fixtures/descope";
import { expect, test } from "../fixtures/test";
import type { WalletFixture } from "../fixtures/wallet";

const LOGIN_PAGE = "/oauth/login?external_auth_req_id=req123";

const CLIENT_URL = "https://client.test/cb";

const descope = descopeStub();

test.beforeAll(async () => {
  await descope.start();
});

test.afterAll(async () => {
  await descope.stop();
});

test.beforeEach(async () => {
  await atlas.reset();
});

async function connect(page: Page, wallet: WalletFixture) {
  await wallet.connect();
  await expect(page.getByRole("button", { name: "Connect wallet" })).toHaveCount(0);
}

const openNotifications = (page: Page) => page.getByRole("link", { name: "Notifications" }).first().click();

const storedToken = (page: Page) => page.evaluate(() => window.sessionStorage.getItem("authToken"));

async function holdRouteAnswer(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let delivered = () => {};
  const answered = new Promise<void>((resolve) => (delivered = resolve));
  await page.route("**/api/oauth/login", async (route) => {
    await released;
    await route.fulfill({ json: { redirectUrl: CLIENT_URL } }).catch(() => undefined);
    delivered();
  });
  await page.route("https://client.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>AI client stand-in</p>" }),
  );
  return async () => {
    release();
    await answered;
  };
}

function recordConsole(page: Page) {
  const lines: string[] = [];
  page.on("console", (message) => lines.push(message.text()));
  page.on("pageerror", (error) => lines.push(`${error.message} ${error.stack}`));
  return () => lines.join("\n");
}

async function pressContinueThenLeave(page: Page, wallet: WalletFixture) {
  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Continue to your AI client" })).toBeVisible();
  const handedToken = await storedToken(page);
  expect(handedToken).toEqual(expect.any(String));
  const routeCall = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/oauth/login");
  await page.getByRole("button", { name: "Continue" }).click();
  await routeCall;

  await openNotifications(page);
  await expect(page).toHaveURL(/\/notifications$/);
  return JSON.parse(handedToken!) as string;
}

const reachesClientWithin3s = (page: Page) =>
  page.waitForURL(CLIENT_URL, { timeout: 3_000 }).then(
    () => true,
    () => false,
  );

test("leaving the agent sign-in after it cleared a stored session leaves the tab signed out", async ({
  page,
  wallet,
}) => {
  const seeded = await signToken({ sub: wallet.address.toLowerCase(), exp: Math.floor(Date.now() / 1000) + 3600 });
  await page.addInitScript((token) => {
    if (window.sessionStorage.getItem("__seeded")) return;
    window.sessionStorage.setItem("__seeded", "1");
    window.sessionStorage.setItem("authToken", JSON.stringify(token));
  }, seeded);

  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await expect.poll(() => page.evaluate(() => window.sessionStorage.getItem("authToken"))).toBeNull();

  await openNotifications(page);

  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("main").getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("leaving the agent sign-in after signing keeps the tab signed in", async ({ page, wallet }) => {
  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Continue to your AI client" })).toBeVisible();

  await openNotifications(page);

  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Where should we email you?" })).toBeVisible();
});

test("leaving the agent sign-in after a route error keeps the tab signed in", async ({ page, wallet }) => {
  descope.answer({ status: 500, body: { errorCode: "E000000", errorDescription: "stub failure" } });
  await page.goto(LOGIN_PAGE);
  await connect(page, wallet);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: "Sign in" })).toBeVisible();

  await openNotifications(page);

  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Where should we email you?" })).toBeVisible();
});

test("A1 the route's late answer does not take a tab that left the agent sign-in to the AI client", async ({
  page,
  wallet,
}) => {
  const printed = recordConsole(page);
  const answerRoute = await holdRouteAnswer(page);
  const handedToken = await pressContinueThenLeave(page, wallet);

  await answerRoute();

  expect(await reachesClientWithin3s(page)).toBe(false);
  await expect(page).toHaveURL(/\/notifications$/);
  expect(printed()).not.toContain(handedToken);
  expect(printed()).not.toContain(CLIENT_URL);
});

test("A2 a sign-in made after leaving the agent sign-in survives the route's late answer", async ({ page, wallet }) => {
  const printed = recordConsole(page);
  const answerRoute = await holdRouteAnswer(page);
  const handedToken = await pressContinueThenLeave(page, wallet);
  await page.getByRole("button", { name: "Sign out" }).click();
  await atlas.shiftClock(5);
  await connect(page, wallet);
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Where should we email you?" })).toBeVisible();
  const newer = await storedToken(page);
  expect(newer).toEqual(expect.any(String));

  await answerRoute();
  await reachesClientWithin3s(page);

  expect(await storedToken(page)).toBe(newer);
  expect(printed()).not.toContain(handedToken);
  expect(printed()).not.toContain(JSON.parse(newer!) as string);
  expect(printed()).not.toContain(CLIENT_URL);
});
