import type { Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { expectAccessible } from "../utils/a11y";
import { closeSecretDialog, createKey, DATE_SHOWN, submitKey, verifiedUser } from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

// A7: the v1 layout matrix (e2e/tests/layout.spec.ts) run against the real /api-keys page and mock-atlas.
const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
const THEMES = ["light", "dark"] as const;

/** The widest name Atlas accepts: 25 characters with no break opportunity. */
const WIDEST_NAME = "W".repeat(25);

const grantable = GRANTABLE;

const KEYS_CREATED_AT = new Date("2026-12-09T12:00:00Z");

test.beforeEach(async () => {
  await atlas.reset();
});

/** Elements whose box extends past the viewport's right edge, by tag and text. */
function overflowing(page: Page) {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    return [...document.querySelectorAll<HTMLElement>("main *, header *, [role='dialog'] *")]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0) return false;
        // content inside a horizontal scroller is reachable by scrolling it
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          const { overflowX } = getComputedStyle(parent);
          if (overflowX === "auto" || overflowX === "scroll") return false;
        }
        return rect.right > limit + 0.5;
      })
      .map((element) => `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}"`);
  });
}

/** Single-line elements whose text is wider than their box, such as a fixed-width chip. */
function clippedText(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main *, header *, [role='dialog'] *")]
      .filter(
        (element) =>
          // visually hidden text is 1px wide by design
          element.clientWidth > 1 &&
          (element.textContent ?? "").trim() !== "" &&
          getComputedStyle(element).whiteSpace === "nowrap" &&
          element.scrollWidth > element.clientWidth + 1,
      )
      .map((element) => `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}"`),
  );
}

/** Switch tracks under 3:1 against the surface behind them (WCAG 1.4.11 non-text contrast); axe does not measure this. */
function weakSwitchTracks(page: Page) {
  return page.evaluate(() => {
    const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
    const luminance = ([r = 0, g = 0, b = 0]: number[]) =>
      [r, g, b]
        .map((channel) => channel / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const surface = (element: Element | null): number[] => {
      for (let node = element; node; node = node.parentElement) {
        const color = rgb(getComputedStyle(node).backgroundColor);
        if (color.length === 3 || (color[3] ?? 0) > 0) return color;
      }
      return [255, 255, 255];
    };
    return [...document.querySelectorAll<HTMLInputElement>("input[role='switch']")].flatMap((input) => {
      const label = input.closest("label");
      const track = label?.querySelector(":scope > span:last-child");
      if (!label || !track) return [];
      const a = luminance(rgb(getComputedStyle(track).backgroundColor));
      const b = luminance(surface(label.parentElement));
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return ratio < 3
        ? [`${input.getAttribute("aria-label")} (${input.checked ? "on" : "off"}): ${ratio.toFixed(2)}`]
        : [];
    });
  });
}

/** Every layout check of the v1 matrix, at each viewport, on whatever the page shows now. */
async function expectLayoutHolds(page: Page, state: string, theme: string) {
  for (const viewport of VIEWPORTS) {
    const where = `${state} in ${theme} at ${viewport.width}px`;
    await page.setViewportSize(viewport);
    expect(await overflowing(page), `overflow, ${where}`).toEqual([]);
    expect(await clippedText(page), `clipped text, ${where}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `page width, ${where}`).toBeLessThanOrEqual(
      viewport.width,
    );
    expect(await weakSwitchTracks(page), `switch contrast, ${where}`).toEqual([]);
    await expectAccessible(page, where);
  }
}

for (const theme of THEMES) {
  test(`A7: the empty page, the secret dialog and a full list hold the layout matrix · ${theme}`, async ({
    page,
    wallet,
  }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: theme });
    await verifiedUser(page, wallet);
    await expect(page.locator("main")).toBeVisible();
    await expectLayoutHolds(page, "no keys", theme);

    await submitKey(
      page,
      WIDEST_NAME,
      grantable.map((scope) => scope.description),
    );
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectLayoutHolds(page, "secret dialog", theme);
    await closeSecretDialog(page);

    await createKey(page, "Second key", [grantable[0]!.description]);
    await expect(page.locator("main")).toContainText(WIDEST_NAME);
    await expectLayoutHolds(page, "two keys, one with the widest name and every scope", theme);
  });
}

test.describe("@screenshot", () => {
  for (const theme of THEMES) {
    for (const viewport of [VIEWPORTS[1]!, VIEWPORTS[3]!]) {
      test(`A7: api keys · ${theme} · ${viewport.width} @screenshot`, async ({ page, wallet }) => {
        test.setTimeout(120_000);
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: theme });
        await verifiedUser(page, wallet);
        await atlas.setClock(KEYS_CREATED_AT);
        // the wallet, the secret, its prefix and the created date differ on every run
        const volatile = [
          page.getByText(/0x[0-9a-fA-F]{4}/),
          page.getByText(/sk_kleros_/),
          page.getByText(DATE_SHOWN),
          page.locator("[role='dialog'] input, [role='dialog'] textarea"),
        ];
        await expect(page.locator("main")).toBeVisible();
        await expect(page).toHaveScreenshot(`api-keys-empty-${theme}-${viewport.width}.png`, {
          fullPage: true,
          animations: "disabled",
          mask: volatile,
        });

        await submitKey(
          page,
          WIDEST_NAME,
          grantable.map((scope) => scope.description),
        );
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.getByText("Created Dec 9, 2026")).toBeVisible();
        await expect(page).toHaveScreenshot(`api-keys-secret-${theme}-${viewport.width}.png`, {
          animations: "disabled",
          mask: volatile,
        });

        await closeSecretDialog(page);
        await expect(page.locator("main")).toContainText(WIDEST_NAME);
        await expect(page).toHaveScreenshot(`api-keys-list-${theme}-${viewport.width}.png`, {
          fullPage: true,
          animations: "disabled",
          mask: volatile,
        });
      });
    }
  }
});
