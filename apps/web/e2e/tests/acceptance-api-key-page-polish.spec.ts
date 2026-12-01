import type { Page } from "@playwright/test";

import { SCOPES } from "@/features/api-keys/scopes";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { createKey, pickScope, rowWith, secretIn, settle, verifiedUser } from "../utils/api-keys";

test.beforeEach(async () => {
  await atlas.reset();
});

const grantable = SCOPES.filter((scope) => scope.selfGrantable);

/** Exactly sk_kleros_ plus 43 base62 characters, with no further characters attached. */
const EXACT_SECRET = /sk_kleros_[0-9A-Za-z]{43}(?![0-9A-Za-z])/;

const headerCreate = (page: Page) => page.getByRole("button", { name: "Create key", exact: true }).first();

const keyNameField = (page: Page) => page.getByRole("dialog").getByLabel("Key name");

async function openCreateDialog(page: Page) {
  await settle(page);
  await headerCreate(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(keyNameField(page)).toBeVisible();
  return dialog;
}

/** Fills and submits the create dialog, returning the dialog element as it was before submitting. */
async function createInDialog(page: Page, name: string) {
  const dialog = await openCreateDialog(page);
  const before = await dialog.elementHandle();
  await keyNameField(page).fill(name);
  await pickScope(page, grantable[0]!.label);
  await dialog
    .getByRole("button", { name: /create/i })
    .last()
    .click();
  return { dialog, before: before! };
}

/** Replaces navigator.clipboard before any page script, recording what writeText receives. */
async function stubClipboard(page: Page, outcome: "resolve" | "reject") {
  await page.addInitScript((mode) => {
    const written: string[] = [];
    (window as unknown as { __written: string[] }).__written = written;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          written.push(text);
          return mode === "resolve" ? Promise.resolve() : Promise.reject(new DOMException("denied", "NotAllowedError"));
        },
        readText: () => Promise.resolve(written.at(-1) ?? ""),
      },
    });
  }, outcome);
  return () => page.evaluate(() => (window as unknown as { __written?: string[] }).__written ?? []);
}

test("A1: with no keys, the header offers Create key, the list says No keys yet, and the dialog has Key name and scopes", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  await settle(page);

  const emptyNote = page.locator("main").getByText("No keys yet");
  await expect(headerCreate(page)).toBeVisible();
  await expect(emptyNote).toBeVisible();
  const buttonBox = (await headerCreate(page).boundingBox())!;
  const emptyBox = (await emptyNote.boundingBox())!;
  expect(buttonBox.y, "Create key sits above the list").toBeLessThan(emptyBox.y);

  const dialog = await openCreateDialog(page);
  await expect(keyNameField(page)).toBeEditable();
  for (const scope of grantable) await expect(dialog).toContainText(scope.label);
});

test("A2: the create dialog turns into the secret view, ignores Escape, and closes on Done", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);

  const { dialog, before } = await createInDialog(page, "Deploy key");

  const secret = await secretIn(dialog);
  expect(secret).toMatch(EXACT_SECRET);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(await before.evaluate((element) => element.isConnected), "the same dialog element").toBe(true);
  await expect(dialog.getByRole("button", { name: "Copy key" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();

  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await expect(dialog).toBeVisible();
  expect(await secretIn(dialog)).toBe(secret);

  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("A3: Copy key writes the secret to the clipboard and the button reads Copied", async ({ page, wallet }) => {
  const written = await stubClipboard(page, "resolve");
  await verifiedUser(page, wallet);
  const { dialog } = await createInDialog(page, "Deploy key");
  const secret = await secretIn(dialog);

  await dialog.getByRole("button", { name: "Copy key" }).click();

  await expect.poll(written).toEqual([secret]);
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
});

test("A3: when the clipboard refuses, the dialog says copying was blocked and keeps the secret on screen", async ({
  page,
  wallet,
}) => {
  const written = await stubClipboard(page, "reject");
  await verifiedUser(page, wallet);
  const { dialog } = await createInDialog(page, "Deploy key");
  const secret = await secretIn(dialog);

  await dialog.getByRole("button", { name: "Copy key" }).click();

  await expect.poll(written).toEqual([secret]);
  await expect(dialog).toContainText(/blocked/i);
  await expect(dialog).toBeVisible();
  expect(await secretIn(dialog)).toBe(secret);
});

test("A4: the name field counts its characters out of 25", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  const dialog = await openCreateDialog(page);

  await keyNameField(page).fill("Deploy");
  await expect(dialog).toContainText(/(?<!\d)6\s*\/\s*25(?!\d)/);

  await keyNameField(page).fill("Deploy server");
  await expect(dialog).toContainText(/(?<!\d)13\s*\/\s*25(?!\d)/);
});

test("A5: Revoke opens a dialog titled with the key's name and showing its prefix; Cancel keeps it, Revoke key removes it", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  const { prefix } = await createKey(page, "Old key", [grantable[0]!.label]);
  const row = rowWith(page, ["Old key", prefix]);
  const revokeDialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));

  await row
    .getByRole("button", { name: /revoke/i })
    .first()
    .click();
  await expect(revokeDialog.getByRole("heading", { name: "Revoke Old key?", exact: true })).toBeVisible();
  await expect(revokeDialog).toContainText(prefix);
  await revokeDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(revokeDialog).toBeHidden();
  await expect(row).toBeVisible();
  expect(await atlas.requestsTo("revokeApiKey")).toEqual([]);

  await row
    .getByRole("button", { name: /revoke/i })
    .first()
    .click();
  await revokeDialog.getByRole("button", { name: "Revoke key" }).click();
  await expect(page.locator("main")).not.toContainText(prefix);
  expect(await atlas.requestsTo("revokeApiKey")).toHaveLength(1);
  await wallet.revisit("/api-keys");
  await settle(page);
  await expect(page.locator("main")).not.toContainText(prefix);
});

test("A6: a key created second is listed above the one created first", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  const first = await createKey(page, "First", [grantable[0]!.label]);
  const second = await createKey(page, "Second", [grantable[0]!.label]);

  for (const view of ["after create", "after reload"]) {
    if (view === "after reload") await wallet.revisit("/api-keys");
    const firstRow = rowWith(page, ["First", first.prefix], [second.prefix]);
    const secondRow = rowWith(page, ["Second", second.prefix], [first.prefix]);
    await expect(firstRow).toBeVisible();
    await expect(secondRow).toBeVisible();
    const firstY = (await firstRow.boundingBox())!.y;
    const secondY = (await secondRow.boundingBox())!.y;
    expect(secondY, `Second above First ${view}`).toBeLessThan(firstY);
  }
});
