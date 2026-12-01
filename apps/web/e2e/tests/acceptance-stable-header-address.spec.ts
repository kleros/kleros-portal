import type { Locator, Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import type { WalletFixture } from "../fixtures/wallet";

test.beforeEach(async () => {
  await atlas.reset();
});

const MONO_FAMILY = /mono|courier|consolas|menlo|monaco/i;

/** Hex-only fillers whose glyph widths differ widely in any proportional font. */
const FILLERS = ["1", "f", "d", "b", "0"];

/** The deepest header element whose text is the wallet's address in shortened form. */
async function headerAddress(page: Page, wallet: WalletFixture): Promise<Locator> {
  const head = wallet.address.slice(2, 4);
  const tail = wallet.address.slice(-4);
  const shortened = new RegExp(`^\\s*0x${head}[0-9a-f]*\\s*(…|\\.{2,3})\\s*[0-9a-f]*${tail}\\s*$`, "i");
  const header = page.locator("header").first();
  const candidates = header.getByText(shortened);
  await expect(candidates.first()).toBeVisible();
  // getByText can match a wrapper and its child; the last match in document order is the innermost.
  return candidates.last();
}

async function connectOnApiKeys(page: Page, wallet: WalletFixture) {
  await page.goto("/api-keys");
  await wallet.connect();
  return headerAddress(page, wallet);
}

test.describe("A1 header address is set in a monospace font", () => {
  test("A1: the shortened address's computed font-family is monospace and it carries font-mono", async ({
    page,
    wallet,
  }) => {
    const address = await connectOnApiKeys(page, wallet);

    const fontFamily = await address.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fontFamily, `computed font-family: ${fontFamily}`).toMatch(MONO_FAMILY);

    const carriesFontMono = await address.evaluate((el) => {
      const header = el.closest("header");
      const owner = el.closest(".font-mono");
      return owner !== null && header !== null && header.contains(owner);
    });
    expect(carriesFontMono, "the address element (or its wrapper inside the header) has the font-mono class").toBe(
      true,
    );
  });

  test("A1: addresses of the same length render at the same width in the header's address font", async ({
    page,
    wallet,
  }) => {
    const address = await connectOnApiKeys(page, wallet);
    await page.evaluate(() => document.fonts.ready);

    const widths = await address.evaluate((el, fillers) => {
      const shown = (el.textContent ?? "").trim();
      // Same length and punctuation as the shown address, every hex digit after 0x swapped for one filler.
      const variants = [shown, ...fillers.map((filler) => shown.replace(/(?<=^0x.*)[0-9a-fA-F]/g, filler))];
      const parent = el.parentElement ?? document.body;
      return variants.map((text) => {
        const clone = el.cloneNode(false) as HTMLElement;
        clone.textContent = text;
        Object.assign(clone.style, {
          position: "absolute",
          visibility: "hidden",
          display: "inline-block",
          width: "max-content",
          whiteSpace: "nowrap",
        });
        parent.appendChild(clone);
        const width = clone.getBoundingClientRect().width;
        clone.remove();
        return { text, width };
      });
    }, FILLERS);

    const first = widths[0]!;
    for (const { text, width } of widths) {
      expect(
        Math.abs(width - first.width),
        `"${text}" is ${width}px, "${first.text}" is ${first.width}px`,
      ).toBeLessThan(0.5);
    }
  });
});
