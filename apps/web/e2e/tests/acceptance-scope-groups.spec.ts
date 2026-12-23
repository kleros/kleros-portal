import type { Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { escapeRegExp, nameField, openCreateForm, verifiedUser } from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

test.beforeEach(async () => {
  await atlas.reset();
});

const COURT_LABELS = GRANTABLE.filter((entry) => entry.scope.startsWith("court-v2:")).map((entry) => entry.description);
const GROUP_SIZE = COURT_LABELS.length;
const POLICY = GRANTABLE.find((entry) => entry.scope === "court-v2:policy:create")!.description;

const groupBox = (page: Page) => page.getByRole("checkbox", { name: "Court V2", exact: true });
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
    .filter({ hasText: /^Court V2$/ })
    .click();

async function openPicker(page: Page, wallet: Parameters<typeof verifiedUser>[1]) {
  await verifiedUser(page, wallet);
  await openCreateForm(page);
  await expect(groupBox(page)).toBeVisible();
}

/** The checked state of every checkbox on the page that is neither "Court V2" nor a Court V2 scope. */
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
    if (name === "Court V2" || COURT_LABELS.some((label) => name.includes(label))) continue;
    states[`${index}:${name}`] = await box.isChecked();
  }
  return states;
}

test("A1: ticking Court V2 ticks all its scopes, and ticking it again clears them", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  for (const label of COURT_LABELS) await expect(scopeBox(page, label)).not.toBeChecked();

  await clickGroupLabel(page);
  await expect(groupBox(page)).toBeChecked();
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).toBeChecked();

  await clickGroupLabel(page);
  await expect(groupBox(page)).not.toBeChecked();
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).not.toBeChecked();
});

test("A2: with one Court V2 scope ticked, Court V2 is partly checked and the group shows 1 of its scopes", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  await clickLabel(page, POLICY);
  await expect(scopeBox(page, POLICY)).toBeChecked();

  await expect(groupBox(page)).toBeChecked({ indeterminate: true });
  const ariaChecked = await groupBox(page).evaluate(
    (el) => el.getAttribute("aria-checked") ?? ((el as HTMLInputElement).indeterminate ? "mixed" : null),
  );
  expect(ariaChecked).toBe("mixed");
  await expect(page.getByText(`1 of ${GROUP_SIZE}`)).toBeVisible();
});

test("A3: Hide court v2 hides the group's scopes and becomes Show court v2, which shows them again", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).toBeVisible();

  await page.getByRole("button", { name: "Hide court v2" }).click();
  const show = page.getByRole("button", { name: "Show court v2" });
  await expect(show).toBeVisible();
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Hide court v2" })).toHaveCount(0);
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).toBeHidden();

  await show.click();
  const hide = page.getByRole("button", { name: "Hide court v2" });
  await expect(hide).toBeVisible();
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).toBeVisible();
});

test("A5: ticking and clearing Court V2 changes nothing outside its group", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  await nameField(page).fill("Group isolation");
  const before = await otherCheckboxStates(page);

  await clickGroupLabel(page);
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).toBeChecked();
  expect(await otherCheckboxStates(page)).toEqual(before);
  await expect(nameField(page)).toHaveValue("Group isolation");

  await clickGroupLabel(page);
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).not.toBeChecked();
  expect(await otherCheckboxStates(page)).toEqual(before);
  await expect(nameField(page)).toHaveValue("Group isolation");
});

test("Implicit: the Court V2 group offers exactly its self-grantable scopes", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  for (const label of COURT_LABELS) await expect(scopeBox(page, label), label).toBeVisible();
  const courtBoxes = page.getByRole("checkbox", { name: /court v2/i });
  const selectAllBoxes = 1;
  await expect(courtBoxes).toHaveCount(COURT_LABELS.length + selectAllBoxes);
});

test("A2: a group is headed by its product slug, split on dashes and capitalised", async ({ page, wallet }) => {
  await openPicker(page, wallet);

  for (const heading of ["Court V1", "Court V2", "Token List", "Escrow", "Foresight"])
    await expect(page.getByText(heading, { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Upload", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Uploads", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "All uploads" })).toHaveCount(0);
});
