import type { Page } from "@playwright/test";

import { signToken } from "@/test/jwt";

import { atlas } from "../fixtures/atlas";
import { descopeStub } from "../fixtures/descope";
import { expect, test } from "../fixtures/test";
import type { WalletFixture } from "../fixtures/wallet";

const LOGIN_PAGE = "/oauth/login?external_auth_req_id=req123";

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
