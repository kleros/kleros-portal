import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { createButton, createKey, fillCreateForm, secretIn, verifiedUser } from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

const scope = GRANTABLE[0]!;

test.beforeEach(async () => {
  await atlas.reset();
});

test("a pending create survives Escape and a click outside, then shows its secret", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/graphql", async (route) => {
    if ((route.request().postData() ?? "").includes("createApiKey")) await held;
    await route.continue();
  });
  await fillCreateForm(page, "Held key", [scope.description]);
  await createButton(page).click();
  await page.waitForTimeout(300);

  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await page.waitForTimeout(500);

  await expect(page.getByRole("dialog", { name: "Create an API key" })).toBeVisible();
  release();
  expect(await secretIn(page.getByRole("dialog", { name: "Your new API key" }))).toMatch(/^sk_kleros_/);
});

test("the secret step ignores a click outside", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await fillCreateForm(page, "Kept key", [scope.description]);
  await createButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Your new API key" });
  const secret = await secretIn(dialog);

  await page.mouse.click(5, 5);
  await page.waitForTimeout(500);

  await expect(dialog).toContainText(secret);
});

test("on a short screen the secret step opens with the secret in view", async ({ page, wallet }) => {
  await page.setViewportSize({ width: 390, height: 520 });
  await verifiedUser(page, wallet);
  await fillCreateForm(page, "Short screen", [scope.description]);
  await createButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Your new API key" });
  const secret = await secretIn(dialog);
  await page.waitForTimeout(300);

  await expect(dialog.getByText(secret)).toBeInViewport();
  await expect(dialog.getByText(/won.t see this key again/)).toBeInViewport();
});

test("Revoke key stays red on hover", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await createKey(page, "Hover key", [scope.description]);
  await page.getByRole("button", { name: "Revoke Hover key" }).click();
  const revoke = page.getByRole("dialog").getByRole("button", { name: "Revoke key" });
  const resting = await revoke.evaluate((element) => getComputedStyle(element).backgroundColor);

  await revoke.hover();
  await page.waitForTimeout(300);

  expect(await revoke.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(resting);
});

test("a second click where Create key was does not close the new secret", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await fillCreateForm(page, "Double click", [scope.description]);
  const submit = createButton(page);
  await submit.scrollIntoViewIfNeeded();
  const box = (await submit.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.mouse.click(point.x, point.y);
  const dialog = page.getByRole("dialog", { name: "Your new API key" });
  const secret = await secretIn(dialog);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(300);

  await expect(dialog).toContainText(secret);
});

test("pending create and revoke buttons keep their names in the browser", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await createKey(page, "Named key", [scope.description]);
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/graphql", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("createApiKey") || body.includes("revokeApiKey")) await held;
    await route.continue();
  });

  await fillCreateForm(page, "Held key", [scope.description]);
  await createButton(page).click();
  await expect(page.getByRole("button", { name: "Creating…" })).toBeVisible();
  release();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();

  let releaseRevoke: () => void = () => {};
  const heldRevoke = new Promise<void>((resolve) => (releaseRevoke = resolve));
  await page.unroute("**/graphql");
  await page.route("**/graphql", async (route) => {
    if ((route.request().postData() ?? "").includes("revokeApiKey")) await heldRevoke;
    await route.continue();
  });
  await page.getByRole("button", { name: "Revoke Named key" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke key" }).click();
  await expect(page.getByRole("button", { name: "Revoking…" })).toBeVisible();
  releaseRevoke();
});
