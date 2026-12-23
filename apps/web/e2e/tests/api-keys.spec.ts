import type { Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import {
  closeSecretDialog,
  createButton,
  createOpener,
  createKey,
  DATE_SHOWN,
  escapeRegExp,
  fillCreateForm,
  linesAddedSince,
  nameField,
  openCreateForm,
  pageText,
  pickScope,
  register,
  registerStep,
  rowWith,
  SECRET_PATTERN,
  SECRET_SLICE,
  secretIn,
  settle,
  SHOWN_ONCE,
  signIn,
  submitKey,
  verifiedUser,
  verifyStep,
} from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.beforeEach(async () => {
  await atlas.reset();
});

const grantable = GRANTABLE;

// What each refusal's message is about, loosely; each test also checks the others' are absent.
const SCOPE_TOPIC = /scope|permission/i;
const REFUSAL = /not (be )?(allowed|permitted|granted)|cannot|can.?t|isn.?t|aren.?t|refus|denied|only/i;
const NAME_TOPIC = /\bname\b/i;
const NAME_RULE = /letter|character|digit|symbol|allowed|invalid|only/i;
const UNSUPPORTED =
  /not (yet )?(available|supported|ready|enabled)|coming soon|unavailable|isn.?t (available|ready)|not .*yet/i;
const scopeShown = (scope: (typeof GRANTABLE)[number]) =>
  new RegExp(`${escapeRegExp(scope.description)}|${escapeRegExp(scope.scope)}`);

/**
 * Every string held by the running page's TanStack Query caches, queries and mutations alike (keys, state, data and
 * variables), reached through React's fiber tree; null when no QueryClient is found.
 */
function cachedStrings(page: Page) {
  return page.evaluate(() => {
    type Fiber = { memoizedProps?: { client?: unknown }; return?: Fiber };
    type Entry = { state: unknown; queryKey?: unknown; mutationKey?: unknown; options?: unknown };
    type Client = {
      getQueryCache: () => { getAll: () => Entry[] };
      getMutationCache: () => { getAll: () => Entry[] };
    };
    const start = document.querySelector("main");
    const key = start && Object.keys(start).find((name) => name.startsWith("__reactFiber$"));
    let fiber = key ? (start as unknown as Record<string, Fiber>)[key] : undefined;
    while (fiber && !(fiber.memoizedProps?.client as Partial<Client> | undefined)?.getQueryCache) fiber = fiber.return;
    const client = fiber?.memoizedProps?.client as Client | undefined;
    if (!client) return null;
    const strings: string[] = [];
    // ancestors only, so a value shared by two entries is read in both
    const walk = (value: unknown, ancestors: object[]) => {
      if (typeof value === "string") strings.push(value);
      if (typeof value !== "object" || value === null || ancestors.includes(value)) return;
      for (const child of Object.values(value)) walk(child, [...ancestors, value]);
    };
    const entries = [...client.getQueryCache().getAll(), ...client.getMutationCache().getAll()];
    for (const entry of entries) walk([entry.queryKey, entry.mutationKey, entry.state], []);
    return { entries: entries.length, text: strings.join("\n") };
  });
}

/** A recorder, installed before any page script, of every value written to localStorage or sessionStorage. */
async function recordStorageWrites(page: Page) {
  await page.addInitScript(() => {
    const writes: string[] = [];
    (window as unknown as { __storageWrites: string[] }).__storageWrites = writes;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      writes.push(`${key}=${value}`);
      return setItem.call(this, key, value);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __storageWrites?: string[] }).__storageWrites ?? []);
}

test("A1: a verified user creates a key and sees its secret once, with a copy button and a warning", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);

  await submitKey(page, "Deploy key_1.0-b", [grantable[0]!.description]);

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

  const { prefix } = await createKey(page, "Deploy key_1.0-b", [grantable[0]!.description]);

  await expect(rowWith(page, ["Deploy key_1.0-b", prefix])).toBeVisible();
});

test("A2: two keys with different scopes both appear, each with its name, prefix, scopes and created date", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  const [first, second, third] = grantable;

  const alpha = await createKey(page, "Alpha uploads", [first!.description]);
  await expect(rowWith(page, ["Alpha uploads", alpha.prefix])).toBeVisible();
  const beta = await createKey(page, "Beta uploads", [second!.description, third!.description]);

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
  const kept = await createKey(page, "Kept key", [grantable[0]!.description]);
  const revoked = await createKey(page, "Revoked key", [grantable[0]!.description]);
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

  await expect(registerStep(page)).toBeVisible();
  await settle(page);
  await expect(verifyStep(page)).toBeHidden();
});

test("A5: an unconfirmed email is told to confirm it, with a link to the email flow", async ({ page, wallet }) => {
  await register(page, wallet);
  await wallet.revisit("/api-keys");
  await settle(page);

  // The refusal may come before submitting (creation blocked) or from Atlas after it; both end at the same next step.
  if (await createOpener(page).isVisible()) await createOpener(page).click();
  // isEditable and isEnabled wait for an element, so each is asked only of one already on screen
  if ((await nameField(page).isVisible()) && (await nameField(page).isEditable())) {
    await nameField(page).fill("Deploy key");
    await pickScope(page, grantable[0]!.description);
    if ((await createButton(page).isVisible()) && (await createButton(page).isEnabled()))
      await createButton(page).click();
  }

  await expect(verifyStep(page)).toBeVisible();
  await expect(registerStep(page)).toBeHidden();
  expect(await pageText(page)).not.toMatch(SECRET_PATTERN);
});

test("A5: a scope Atlas will not let the user grant gets its own message", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  const picked = GRANTABLE.find((entry) => entry.scope === "court-v2:evidence:create")!;
  // The picker never offers a scope Atlas refuses, so the request is edited on its way to mock-atlas.
  await page.route("**/graphql", async (route) => {
    const body = route.request().postData() ?? "";
    if (!body.includes("createApiKey")) return route.continue();
    await route.continue({ postData: body.replaceAll(picked.scope, "poh-v2:photo:create") });
  });
  await fillCreateForm(page, "Deploy key", [picked.description]);
  const before = await page.evaluate(() => document.body.innerText);

  await createButton(page).click();

  await expect.poll(() => linesAddedSince(page, before)).toMatch(SCOPE_TOPIC);
  const added = await linesAddedSince(page, before);
  expect(added).toMatch(REFUSAL);
  expect(added).not.toMatch(NAME_TOPIC);
  expect(added).not.toMatch(UNSUPPORTED);
  await expect(registerStep(page)).toBeHidden();
  await expect(verifyStep(page)).toBeHidden();
  expect(await pageText(page)).not.toMatch(SECRET_PATTERN);
});

test("A5: a name Atlas refuses shows its message inline, and the nearest valid name is accepted", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  await fillCreateForm(page, "Deploy key!", [grantable[0]!.description]);
  const before = await page.evaluate(() => document.body.innerText);

  await createButton(page).click();

  await expect.poll(() => linesAddedSince(page, before)).toMatch(NAME_TOPIC);
  const added = await linesAddedSince(page, before);
  expect(added).toMatch(NAME_RULE);
  expect(added).not.toMatch(SCOPE_TOPIC);
  expect(added).not.toMatch(UNSUPPORTED);
  await expect(registerStep(page)).toBeHidden();
  await expect(verifyStep(page)).toBeHidden();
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
  const { prefix } = await createKey(page, "N".repeat(25), [grantable[0]!.description]);
  await expect(rowWith(page, ["N".repeat(25), prefix])).toBeVisible();
});

test("A5: an Atlas without API keys says keys are not available yet", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await settle(page);
  const before = await page.evaluate(() => document.body.innerText);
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

  await wallet.revisit("/api-keys");

  await expect.poll(() => linesAddedSince(page, before)).toMatch(UNSUPPORTED);
  const added = await linesAddedSince(page, before);
  expect(added).not.toMatch(SCOPE_TOPIC);
  expect(added).not.toMatch(NAME_TOPIC);
  await expect(registerStep(page)).toBeHidden();
  await expect(verifyStep(page)).toBeHidden();
});

test("A6/T1: no write to localStorage or sessionStorage ever holds the secret, open dialog included", async ({
  page,
  wallet,
}) => {
  const storageWrites = await recordStorageWrites(page);
  await verifiedUser(page, wallet);

  await submitKey(page, "Deploy key", [grantable[0]!.description]);

  const secret = await secretIn(page.getByRole("dialog"));
  const whileOpen = await storageWrites();
  await closeSecretDialog(page);
  const writes = await storageWrites();
  expect(writes.slice(0, whileOpen.length)).toEqual(whileOpen);
  expect(writes.filter((entry) => entry.includes(secret) || entry.includes("sk_kleros_"))).toEqual([]);
  const stored = await page.evaluate(() =>
    [localStorage, sessionStorage].flatMap((storage) =>
      Object.keys(storage).map((key) => `${key}=${storage.getItem(key)}`),
    ),
  );
  expect(stored.filter((entry) => entry.includes("sk_kleros_"))).toEqual([]);
});

test("A6/T2: once the dialog closes, no cached query or mutation holds the secret", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);

  const { secret } = await createKey(page, "Deploy key", [grantable[0]!.description]);

  await expect.poll(() => cachedStrings(page), { message: "the page's QueryClient" }).not.toBeNull();
  await expect.poll(async () => (await cachedStrings(page))?.text.includes(secret)).toBe(false);
  const cached = await cachedStrings(page);
  expect(cached!.entries).toBeGreaterThan(0);
  expect(cached!.text).not.toMatch(SECRET_SLICE);
});
