import type { Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { escapeRegExp, nameField, openCreateForm, verifiedUser } from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

test.beforeEach(async () => {
  await atlas.reset();
});

const UPLOAD_LABELS = GRANTABLE.filter((entry) => entry.scope.startsWith("ipfs:upload:")).map(
  (entry) => entry.description,
);
const FORESIGHT = GRANTABLE.find((entry) => entry.scope === "ipfs:upload:foresight")!.description;

const allUploads = (page: Page) => page.getByRole("checkbox", { name: "Upload", exact: true });
const scopeBox = (page: Page, label: string) =>
  page.getByRole("checkbox", { name: new RegExp(escapeRegExp(label)) }).first();

/** Clicks the visible label whose text holds `text`, as a person does; the input itself is visually hidden. */
const clickLabel = (page: Page, text: string) =>
  page
    .locator("label")
    .filter({ hasText: new RegExp(escapeRegExp(text)) })
    .first()
    .click();

const clickGroupLabel = (page: Page) =>
  page
    .locator("label")
    .filter({ hasText: /^Upload$/ })
    .click();

async function openPicker(page: Page, wallet: Parameters<typeof verifiedUser>[1]) {
  await verifiedUser(page, wallet);
  await openCreateForm(page);
  await expect(allUploads(page)).toBeVisible();
}

/** The checked state of every checkbox on the page that is neither "Upload" nor an upload scope. */
async function otherCheckboxStates(page: Page) {
  const boxes = page.getByRole("checkbox");
  const states: Record<string, boolean> = {};
  for (let index = 0; index < (await boxes.count()); index++) {
    const box = boxes.nth(index);
    const name = await box.evaluate(
      (el) =>
        el.getAttribute("aria-label") ??
        (el as HTMLInputElement).labels?.[0]?.innerText ??
        el.closest("label")?.innerText ??
        el.id,
    );
    if (name === "Upload" || UPLOAD_LABELS.some((label) => name.includes(label))) continue;
    states[`${index}:${name}`] = await box.isChecked();
  }
  return states;
}

test("A1: ticking Upload ticks all 8 upload scopes, and ticking it again clears them", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label)).not.toBeChecked();

  await clickGroupLabel(page);
  await expect(allUploads(page)).toBeChecked();
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeChecked();

  await clickGroupLabel(page);
  await expect(allUploads(page)).not.toBeChecked();
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).not.toBeChecked();
});

test("A2: with one upload scope ticked, Upload is partly checked and the group shows 1 of 8", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  await clickLabel(page, FORESIGHT);
  await expect(scopeBox(page, FORESIGHT)).toBeChecked();

  await expect(allUploads(page)).toBeChecked({ indeterminate: true });
  const ariaChecked = await allUploads(page).evaluate(
    (el) => el.getAttribute("aria-checked") ?? ((el as HTMLInputElement).indeterminate ? "mixed" : null),
  );
  expect(ariaChecked).toBe("mixed");
  await expect(page.getByText(/\b1 of 8\b/)).toBeVisible();
});

test("A3: Hide upload hides the group's scopes and becomes Show upload, which shows them again", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();

  await page.getByRole("button", { name: "Hide upload" }).click();
  const show = page.getByRole("button", { name: "Show upload" });
  await expect(show).toBeVisible();
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Hide upload" })).toHaveCount(0);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeHidden();

  await show.click();
  const hide = page.getByRole("button", { name: "Hide upload" });
  await expect(hide).toBeVisible();
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();
});

test("A5: ticking and clearing Upload changes nothing outside the uploads group", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  await nameField(page).fill("Group isolation");
  const before = await otherCheckboxStates(page);

  await clickGroupLabel(page);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeChecked();
  expect(await otherCheckboxStates(page)).toEqual(before);
  await expect(nameField(page)).toHaveValue("Group isolation");

  await clickGroupLabel(page);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).not.toBeChecked();
  expect(await otherCheckboxStates(page)).toEqual(before);
  await expect(nameField(page)).toHaveValue("Group isolation");
});

test("Implicit: the uploads group offers exactly the 8 self-grantable upload scopes", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();
  const uploadBoxes = page.getByRole("checkbox", { name: /upload/i });
  const selectAllBoxes = 1;
  await expect(uploadBoxes).toHaveCount(UPLOAD_LABELS.length + selectAllBoxes);
});

test("A3: the group heading is the action word, not pluralised", async ({ page, wallet }) => {
  await openPicker(page, wallet);

  await expect(page.getByText("Upload", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Uploads", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide uploads" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "All uploads" })).toHaveCount(0);
});
