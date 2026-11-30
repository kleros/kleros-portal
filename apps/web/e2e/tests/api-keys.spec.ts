import type { Page } from "@playwright/test";

import { SCOPES } from "@/features/api-keys/scopes";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import {
  closeSecretDialog,
  createButton,
  createKey,
  DATE_SHOWN,
  escapeRegExp,
  fillCreateForm,
  linesAddedSince,
  nameField,
  openCreateForm,
  pageText,
  register,
  rowWith,
  SECRET_PATTERN,
  SECRET_SLICE,
  secretIn,
  SHOWN_ONCE,
  signIn,
  submitKey,
  verifiedUser,
} from "../utils/api-keys";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.beforeEach(async () => {
  await atlas.reset();
});

const grantable = SCOPES.filter((scope) => scope.selfGrantable);
const scopeShown = (scope: (typeof SCOPES)[number]) =>
  new RegExp(`${escapeRegExp(scope.label)}|${escapeRegExp(scope.id)}`);

/** The TanStack Query cache of the running page, as JSON, reached through React's fiber tree; null when not found. */
function queryCacheJson(page: Page) {
  return page.evaluate(() => {
    type Fiber = { memoizedProps?: { client?: unknown }; return?: Fiber };
    type Client = { getQueryCache: () => { getAll: () => { queryKey: unknown; state: unknown }[] } };
    const start = document.querySelector("main");
    const key = start && Object.keys(start).find((name) => name.startsWith("__reactFiber$"));
    let fiber = key ? (start as unknown as Record<string, Fiber>)[key] : undefined;
    while (fiber && !(fiber.memoizedProps?.client as Partial<Client> | undefined)?.getQueryCache) fiber = fiber.return;
    const client = fiber?.memoizedProps?.client as Client | undefined;
    if (!client) return null;
    const seen = new WeakSet<object>();
    return JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((query) => ({ key: query.queryKey, state: query.state })),
      (_name, value: unknown) => {
        if (typeof value === "object" && value !== null) {
          if (seen.has(value)) return undefined;
          seen.add(value);
        }
        return value;
      },
    );
  });
}

test("A1: a verified user creates a key and sees its secret once, with a copy button and a warning", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);

  await submitKey(page, "Deploy key_1.0-b", [grantable[0]!.label]);

  const dialog = page.getByRole("dialog");
  const secret = await secretIn(dialog);
  await expect(dialog).toContainText(SHOWN_ONCE);
  await dialog.getByRole("button", { name: /copy/i }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret);
  await closeSecretDialog(page);
  expect(await pageText(page)).not.toContain(secret);
  await wallet.revisit("/api-keys");
  await expect(page.locator("main")).toContainText("Deploy key_1.0-b");
  expect(await pageText(page)).not.toContain(secret);
});

test("A1: after the dialog closes, the new key is listed by name and prefix", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);

  const { prefix } = await createKey(page, "Deploy key_1.0-b", [grantable[0]!.label]);

  await expect(rowWith(page, ["Deploy key_1.0-b", prefix])).toBeVisible();
});

test("A2: two keys with different scopes both appear, each with its name, prefix, scopes and created date", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  const [first, second, third] = grantable;

  const alpha = await createKey(page, "Alpha uploads", [first!.label]);
  await expect(rowWith(page, ["Alpha uploads", alpha.prefix])).toBeVisible();
  const beta = await createKey(page, "Beta uploads", [second!.label, third!.label]);

  for (const view of ["after create", "after reload"]) {
    if (view === "after reload") await wallet.revisit("/api-keys");
    await expect(
      rowWith(page, ["Alpha uploads", alpha.prefix, scopeShown(first!), DATE_SHOWN], [beta.prefix]),
      `alpha ${view}`,
    ).toBeVisible();
    await expect(
      rowWith(page, ["Beta uploads", beta.prefix, scopeShown(second!), scopeShown(third!), DATE_SHOWN], [alpha.prefix]),
      `beta ${view}`,
    ).toBeVisible();
  }
});

test("A3: revoke asks for confirmation, then removes only that key's row", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  const kept = await createKey(page, "Kept key", [grantable[0]!.label]);
  const revoked = await createKey(page, "Revoked key", [grantable[0]!.label]);
  const row = rowWith(page, ["Revoked key", revoked.prefix], [kept.prefix]);

  await row
    .getByRole("button", { name: /revoke/i })
    .first()
    .click();

  // An absence needs a window: mock-atlas answers in milliseconds, so a revoke sent without asking lands well inside it.
  await page.waitForTimeout(1_000);
  expect(await atlas.requestsTo("revokeApiKey")).toEqual([]);
  await expect(row).toBeVisible();
  await page
    .getByRole("dialog")
    .or(page.getByRole("alertdialog"))
    .or(row)
    .getByRole("button", { name: /revoke|confirm|yes|delete/i })
    .last()
    .click();
  await expect(page.locator("main")).not.toContainText(revoked.prefix);
  await expect(rowWith(page, ["Kept key", kept.prefix])).toBeVisible();
  expect(await atlas.requestsTo("revokeApiKey")).toHaveLength(1);
  await wallet.revisit("/api-keys");
  await expect(rowWith(page, ["Kept key", kept.prefix])).toBeVisible();
  await expect(page.locator("main")).not.toContainText(revoked.prefix);
});

test("A5: a wallet that never registered is told to register, with a way to do it", async ({ page, wallet }) => {
  await signIn(page, wallet, "/api-keys");

  await expect(page.getByRole("link", { name: /regist|sign up|add (an |your )?email/i }).first()).toBeVisible();
});

test("A5: an unconfirmed email is told to confirm it, with a link to the email flow", async ({ page, wallet }) => {
  await register(page, wallet);
  await wallet.revisit("/api-keys");

  await submitKey(page, "Deploy key", [grantable[0]!.label]);

  await expect(page.getByRole("link", { name: /verif|confirm|email/i }).first()).toBeVisible();
  expect(await pageText(page)).not.toMatch(SECRET_PATTERN);
});

test("A5: a scope Atlas will not let the user grant gets its own message", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  const picked = SCOPES.find((scope) => scope.id === "ipfs:upload:courtv2")!;
  // The picker never offers a scope Atlas refuses, so the request is edited on its way to mock-atlas.
  await page.route("**/graphql", async (route) => {
    const body = route.request().postData() ?? "";
    if (!body.includes("createApiKey")) return route.continue();
    await route.continue({ postData: body.replaceAll(picked.id, "ipfs:upload:pohv2") });
  });
  await fillCreateForm(page, "Deploy key", [picked.label]);
  const before = await page.evaluate(() => document.body.innerText);

  await createButton(page).click();

  await expect
    .poll(() => linesAddedSince(page, before))
    .toMatch(/not (be )?(allowed|permitted|available)|cannot|can.?t|isn.?t|aren.?t|permission|scope/i);
  expect(await pageText(page)).not.toMatch(SECRET_PATTERN);
});

test("A5: a name Atlas refuses shows its message inline, and the nearest valid name is accepted", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  await fillCreateForm(page, "Deploy key!", [grantable[0]!.label]);
  const before = await page.evaluate(() => document.body.innerText);

  await createButton(page).click();

  await expect.poll(() => linesAddedSince(page, before)).toMatch(/name|letter|character/i);
  expect(await pageText(page)).not.toMatch(SECRET_PATTERN);
  await nameField(page).fill("Deploy key");
  await createButton(page).click();
  expect(await secretIn(page.getByRole("dialog"))).toMatch(SECRET_PATTERN);
});

test("A5/D4: the name field holds 25 characters, and a 25-character name is created", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await openCreateForm(page);

  await nameField(page).fill("N".repeat(26));

  await expect(nameField(page)).toHaveValue("N".repeat(25));
  const { prefix } = await createKey(page, "N".repeat(25), [grantable[0]!.label]);
  await expect(rowWith(page, ["N".repeat(25), prefix])).toBeVisible();
});

test("A5: an Atlas without API keys says keys are not available yet", async ({ page, wallet }) => {
  // The deployed Atlas has no apiKeys field: Apollo answers any document that names one with a 400 validation error.
  await page.route("**/graphql", async (route) => {
    const body = route.request().postData() ?? "";
    if (!/apiKeys|createApiKey|revokeApiKey|ApiKey/.test(body)) return route.continue();
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        errors: [
          {
            message: 'Cannot query field "apiKeys" on type "Query".',
            locations: [{ line: 1, column: 3 }],
            extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
          },
        ],
      }),
    });
  });
  await page.goto("/api-keys");
  await wallet.connect();
  const before = await page.evaluate(() => document.body.innerText);

  await page.getByRole("button", { name: "Sign in" }).click();

  await expect
    .poll(() => linesAddedSince(page, before))
    .toMatch(
      /not (yet )?(available|supported|ready|enabled)|coming soon|unavailable|isn.?t (available|ready)|not .*yet/i,
    );
});

test("A6/T1/T2: once the dialog closes, no storage and no cached query holds the secret", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);

  const { secret } = await createKey(page, "Deploy key", [grantable[0]!.label]);

  const stored = await page.evaluate(() =>
    [localStorage, sessionStorage].flatMap((storage) =>
      Object.keys(storage).map((key) => `${key}=${storage.getItem(key)}`),
    ),
  );
  expect(stored.filter((entry) => entry.includes("sk_kleros_"))).toEqual([]);
  await expect.poll(() => queryCacheJson(page), { message: "the page's QueryClient" }).not.toBeNull();
  await expect.poll(async () => (await queryCacheJson(page))?.includes(secret)).toBe(false);
  expect(await queryCacheJson(page)).not.toMatch(SECRET_SLICE);
});
