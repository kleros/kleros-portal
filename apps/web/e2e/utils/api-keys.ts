import { expect, type Locator, type Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import type { WalletFixture } from "../fixtures/wallet";

/** The secret format Atlas issues: sk_kleros_ plus 43 base62 characters (technical-reference § 1). */
export const SECRET_PATTERN = /sk_kleros_[0-9A-Za-z]{43}/;

/** Longer than a key prefix (sk_kleros_ plus 6), so a listed prefix never matches but any longer slice of a secret does. */
export const SECRET_SLICE = /sk_kleros_[0-9A-Za-z]{7,}/;

/** Copy that tells the user the secret will not be shown again, in any of the usual phrasings. */
export const SHOWN_ONCE =
  /won.?t (be able to )?see (it|this|the)[\w ]* again|will not (be able to )?see (it|this|the)[\w ]* again|only (be )?shown once|shown only once|not be (shown|displayed) again|cannot be (shown|recovered|retrieved)|can.?t (be )?(shown|recovered|retrieved)|never (see|show)/i;

const MONTHS = /Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/;

/** A created date in any common format: a year, a month name, a numeric day/month, or a relative phrase. */
export const DATE_SHOWN = new RegExp(
  `\\b20\\d\\d\\b|${MONTHS.source}|\\b\\d{1,2}[/.-]\\d{1,2}\\b|today|just now|ago`,
  "i",
);

export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Connects at `url` and signs in to Atlas, without registering an account. */
export async function signIn(page: Page, wallet: WalletFixture, url = "/api-keys") {
  await page.goto(url);
  await wallet.connect();
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs in and registers an email that is not confirmed yet, on the notification page that owns registration. */
export async function register(page: Page, wallet: WalletFixture, email = "builder@example.com") {
  await signIn(page, wallet, "/notifications");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Save email" }).click();
  await expect(page.getByRole("navigation", { name: "Products" })).toBeVisible();
}

/** Registers, confirms the email through mock-atlas's inbox, and opens the API key page. */
export async function verifiedUser(page: Page, wallet: WalletFixture) {
  await register(page, wallet);
  const { token } = await atlas.confirmation(wallet.address);
  await page.goto(`/email-confirmation?address=${wallet.address}&token=${token}`);
  await expect(page.getByRole("heading", { name: "Your email is confirmed" })).toBeVisible();
  await wallet.revisit("/api-keys");
}

export const nameField = (page: Page) => page.getByRole("textbox", { name: /name/i });

/** An enabled button that opens the create form; a disabled one is never clicked. */
export const createOpener = (page: Page) => page.getByRole("button", { name: /create|new/i, disabled: false }).first();

/** Lets the page finish loading its keys, so what it offers is what it means to offer. */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
}

/** Shows the create form, behind a button or already on the page. */
export async function openCreateForm(page: Page) {
  await settle(page);
  const field = nameField(page);
  if (!(await field.isVisible())) await createOpener(page).click();
  await expect(field).toBeVisible();
}

/** Next steps that only one refusal gives: register an account, or confirm the email. */
export const registerStep = (page: Page) =>
  page.getByRole("link", { name: /regist|sign up|add (an |your )?email/i }).first();
export const verifyStep = (page: Page) => page.getByRole("link", { name: /verif|confirm/i }).first();

/** Ticks the scope whose control is labelled `label`, through its label as a person does. */
export async function pickScope(page: Page, label: string) {
  const control = page.getByLabel(new RegExp(escapeRegExp(label))).first();
  if (await control.isChecked()) return;
  await page
    .locator("label")
    .filter({ hasText: new RegExp(escapeRegExp(label)) })
    .first()
    .click();
  await expect(control).toBeChecked();
}

/** The create form's submit button, the last "create" button on the page whether the form is inline or in a dialog. */
export const createButton = (page: Page) => page.getByRole("button", { name: /create/i }).last();

/** Opens the create form and fills it with `name` and `scopeLabels`, without submitting. */
export async function fillCreateForm(page: Page, name: string, scopeLabels: string[]) {
  await openCreateForm(page);
  await nameField(page).fill(name);
  for (const label of scopeLabels) await pickScope(page, label);
}

/** Fills the create form with `name` and `scopeLabels` and submits it. */
export async function submitKey(page: Page, name: string, scopeLabels: string[]) {
  await fillCreateForm(page, name, scopeLabels);
  await createButton(page).click();
}

/** The secret the open dialog shows, read from its text and its fields. */
export async function secretIn(dialog: Locator): Promise<string> {
  await expect(dialog).toBeVisible();
  let found = "";
  await expect
    .poll(async () => {
      const shown = await dialog.evaluate(
        (element) =>
          `${(element as HTMLElement).innerText} ${[
            ...element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
          ]
            .map((field) => field.value)
            .join(" ")}`,
      );
      found = SECRET_PATTERN.exec(shown)?.[0] ?? "";
      return found;
    })
    .toMatch(SECRET_PATTERN);
  return found;
}

/** Creates a key and returns the secret shown once, leaving the dialog closed. */
export async function createKey(page: Page, name: string, scopeLabels: string[]) {
  await submitKey(page, name, scopeLabels);
  const dialog = page.getByRole("dialog");
  const secret = await secretIn(dialog);
  await closeSecretDialog(page);
  return { secret, prefix: secret.slice(0, 16) };
}

export async function closeSecretDialog(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: /close|done|i.?(ve| have) (saved|copied)|got it|continue/i })
    .first()
    .click();
  await expect(dialog).toBeHidden();
}

/**
 * The innermost element in the page holding every one of `texts` and none of `without`: a key's row, found by
 * what it shows rather than by its markup.
 */
export function rowWith(page: Page, texts: (string | RegExp)[], without: string[] = []) {
  let row = page.locator("main *");
  for (const text of texts) row = row.filter({ hasText: text });
  for (const text of without) row = row.filter({ hasNotText: text });
  return row.last();
}

/** Everything the page shows, field values included, which `innerText` leaves out. */
export function pageText(page: Page) {
  return page.evaluate(
    () =>
      `${document.body.innerText} ${[
        ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
      ]
        .map((field) => field.value)
        .join(" ")}`,
  );
}

/** Lines the page shows now that it did not show in `before`. */
export async function linesAddedSince(page: Page, before: string) {
  const seen = new Set(before.split("\n").map((line) => line.trim()));
  return (await page.evaluate(() => document.body.innerText))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !seen.has(line))
    .join("\n");
}
