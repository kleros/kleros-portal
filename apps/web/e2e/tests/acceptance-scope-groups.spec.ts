import type { Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { escapeRegExp, nameField, openCreateForm, pageText, verifiedUser } from "../utils/api-keys";

test.beforeEach(async () => {
  await atlas.reset();
});

const UPLOAD_LABELS = [
  "Court V1 uploads",
  "Court V2 uploads",
  "Foresight uploads",
  "Curate uploads",
  "Escrow uploads",
  "Governor uploads",
  "Reality uploads",
  "Token List uploads",
];

const allUploads = (page: Page) => page.getByRole("checkbox", { name: "All uploads" });
const scopeBox = (page: Page, label: string) =>
  page.getByRole("checkbox", { name: new RegExp(escapeRegExp(label)) }).first();

/** Clicks the visible label whose text holds `text`, as a person does; the input itself is visually hidden. */
const clickLabel = (page: Page, text: string) =>
  page
    .locator("label")
    .filter({ hasText: new RegExp(escapeRegExp(text)) })
    .first()
    .click();

async function openPicker(page: Page, wallet: Parameters<typeof verifiedUser>[1]) {
  await verifiedUser(page, wallet);
  await openCreateForm(page);
  await expect(allUploads(page)).toBeVisible();
}

/** The checked state of every checkbox on the page that is neither "All uploads" nor an upload scope. */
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
    if (name === "All uploads" || UPLOAD_LABELS.some((label) => name.includes(label))) continue;
    states[`${index}:${name}`] = await box.isChecked();
  }
  return states;
}

test("A1: ticking All uploads ticks all 8 upload scopes, and ticking it again clears them", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label)).not.toBeChecked();

  await clickLabel(page, "All uploads");
  await expect(allUploads(page)).toBeChecked();
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeChecked();

  await clickLabel(page, "All uploads");
  await expect(allUploads(page)).not.toBeChecked();
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).not.toBeChecked();
});

test("A2: with one upload scope ticked, All uploads is partly checked and the group shows 1 of 8", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  await clickLabel(page, "Foresight uploads");
  await expect(scopeBox(page, "Foresight uploads")).toBeChecked();

  await expect(allUploads(page)).toBeChecked({ indeterminate: true });
  const ariaChecked = await allUploads(page).evaluate(
    (el) => el.getAttribute("aria-checked") ?? ((el as HTMLInputElement).indeterminate ? "mixed" : null),
  );
  expect(ariaChecked).toBe("mixed");
  await expect(page.getByText(/\b1 of 8\b/)).toBeVisible();
});

test("A3: Hide uploads hides the group's scopes and becomes Show uploads, which shows them again", async ({
  page,
  wallet,
}) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();

  await page.getByRole("button", { name: "Hide uploads" }).click();
  const show = page.getByRole("button", { name: "Show uploads" });
  await expect(show).toBeVisible();
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Hide uploads" })).toHaveCount(0);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeHidden();

  await show.click();
  const hide = page.getByRole("button", { name: "Hide uploads" });
  await expect(hide).toBeVisible();
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();
});

test("A4: the picker shows no text containing bucket", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();

  expect(await pageText(page)).not.toMatch(/bucket/i);
  for (const label of UPLOAD_LABELS) {
    const box = scopeBox(page, label);
    const described = await box.evaluate((el) =>
      [el.getAttribute("aria-label"), el.getAttribute("title"), el.getAttribute("aria-description")]
        .concat(
          (el.getAttribute("aria-describedby") ?? "")
            .split(/\s+/)
            .filter(Boolean)
            .map((id) => document.getElementById(id)?.textContent ?? ""),
        )
        .join(" "),
    );
    expect(described, label).not.toMatch(/bucket/i);
  }
});

test("A5: ticking and clearing All uploads changes nothing outside the uploads group", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  await nameField(page).fill("Group isolation");
  const before = await otherCheckboxStates(page);

  await clickLabel(page, "All uploads");
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeChecked();
  expect(await otherCheckboxStates(page)).toEqual(before);
  await expect(nameField(page)).toHaveValue("Group isolation");

  await clickLabel(page, "All uploads");
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).not.toBeChecked();
  expect(await otherCheckboxStates(page)).toEqual(before);
  await expect(nameField(page)).toHaveValue("Group isolation");
});

test("Implicit: the uploads group offers exactly the 8 self-grantable upload scopes", async ({ page, wallet }) => {
  await openPicker(page, wallet);
  for (const label of UPLOAD_LABELS) await expect(scopeBox(page, label), label).toBeVisible();
  const uploadBoxes = page.getByRole("checkbox", { name: /uploads/i });
  const selectAllBoxes = 1;
  await expect(uploadBoxes).toHaveCount(UPLOAD_LABELS.length + selectAllBoxes);
});
