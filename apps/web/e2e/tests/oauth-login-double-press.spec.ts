import { atlas } from "../fixtures/atlas";
import { descopeStub } from "../fixtures/descope";
import { expect, test } from "../fixtures/test";

const REDIRECT_URL = "https://descope.test/flow/resume?step=consent";

const descope = descopeStub();

test.beforeAll(async () => {
  await descope.start();
});

test.afterAll(async () => {
  await descope.stop();
});

test.beforeEach(async () => {
  descope.answer({ status: 200, body: { redirectUrl: REDIRECT_URL } });
  await atlas.reset();
});

test("a double click on Continue completes the agent sign-in at Descope once", async ({ page, wallet }) => {
  await page.route("https://descope.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<p></p>" }));
  await page.goto("/oauth/login?external_auth_req_id=req123");
  await wallet.connect();
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();

  await page.getByRole("button", { name: "Continue" }).dblclick();

  await expect(page).toHaveURL(REDIRECT_URL);
  expect(descope.calls).toHaveLength(1);
});
