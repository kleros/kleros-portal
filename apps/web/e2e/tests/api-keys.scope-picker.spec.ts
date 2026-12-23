import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { openCreateForm, verifiedUser } from "../utils/api-keys";

test.beforeEach(async () => {
  await atlas.reset();
});

test.use({ viewport: { width: 1280, height: 800 } });

test("A1: every scope box sits on its label's first line, however many lines the label takes", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  await openCreateForm(page);

  const cards = await page.locator("[role='dialog'] ul > li").evaluateAll((items) =>
    items.map((item) => {
      const label = item.querySelector("label")!;
      const box = label.querySelector(":scope > div")!.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(label).lineHeight);
      return {
        text: label.textContent,
        lines: Math.round(text.height / line),
        gapAbove: Math.round(text.top - item.getBoundingClientRect().top),
        boxOnFirstLine: box.top >= text.top - 0.5 && box.bottom <= text.top + line + 0.5,
      };
    }),
  );

  expect(
    cards.some((card) => card.lines > 1),
    "a wrapped label is on the page",
  ).toBe(true);
  expect(
    cards.some((card) => card.lines === 1),
    "a one-line label is on the page",
  ).toBe(true);
  expect(cards.filter((card) => !card.boxOnFirstLine)).toEqual([]);
  expect(new Set(cards.map((card) => card.gapAbove)).size).toBe(1);
});

test("A3: a group heading starts at the same left edge with or without a select-all box", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await openCreateForm(page);

  const left = (name: string) =>
    page.getByText(name, { exact: true }).evaluate((element) => {
      const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!;
      const range = document.createRange();
      range.selectNodeContents(text);
      return range.getBoundingClientRect().left;
    });
  const withBox = await left("Court V1");
  const withoutBox = await left("Reality");

  expect(withoutBox).toBeCloseTo(withBox, 0);
});

test("the dialog's scope picker holds its layout @screenshot", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);
  await openCreateForm(page);
  await expect(page.getByRole("dialog")).toHaveScreenshot("scope-picker-dialog-1280.png", {
    animations: "disabled",
    mask: [page.locator("[role='dialog'] input[type='text'], [role='dialog'] textarea")],
  });
});
