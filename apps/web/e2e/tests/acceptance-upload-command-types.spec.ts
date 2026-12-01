import type { Locator, Page } from "@playwright/test";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { SECRET_SLICE, secretIn, submitKey, verifiedUser } from "../utils/api-keys";

const COURT_V2 = "Court V2 uploads";
const FORESIGHT = "Foresight uploads";

test.beforeEach(async () => {
  await atlas.reset();
});

/** The region's text and field values, with whitespace and shell line continuations collapsed to single spaces. */
async function commandText(region: Locator) {
  await expect(region).toBeVisible();
  const raw = await region.evaluate(
    (element) =>
      `${(element as HTMLElement).innerText} ${[
        ...element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
      ]
        .map((field) => field.value)
        .join(" ")}`,
  );
  return raw.replace(/\\\s*\n/g, " ").replace(/\s+/g, " ");
}

/** Creates a key with `scopeLabels` and returns the secret and the command its dialog shows. */
async function createAndReadCommand(page: Page, name: string, scopeLabels: string[]) {
  await submitKey(page, name, scopeLabels);
  const dialog = page.getByRole("dialog");
  const secret = await secretIn(dialog);
  const command = await commandText(dialog.getByRole("region", { name: "Upload command" }));
  return { secret, command };
}

test("A1: a Court V2 key's command uploads a PDF typed application/pdf as CourtV2 generic", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);

  const { command } = await createAndReadCommand(page, "Court upload key", [COURT_V2]);

  expect(command).toContain('-F "file=@./document.pdf;type=application/pdf"');
  expect(command).toContain("-F product=CourtV2");
  expect(command).toContain("-F role=generic");
  expect(command).not.toContain("file.json");
});

test("A2: a Foresight-only key's command uploads JSON typed application/json as Foresight foresight-metadata", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);

  const { command } = await createAndReadCommand(page, "Foresight upload key", [FORESIGHT]);

  expect(command).toContain('-F "file=@./metadata.json;type=application/json"');
  expect(command).toContain("-F product=Foresight");
  expect(command).toContain("-F role=foresight-metadata");
  expect(command).not.toContain("product=CourtV2");
});

for (const label of [COURT_V2, FORESIGHT]) {
  test(`A3: the ${label} command reads the key from $KLEROS_API_KEY and never holds the secret`, async ({
    page,
    wallet,
  }) => {
    await verifiedUser(page, wallet);

    const { secret, command } = await createAndReadCommand(page, "Env key", [label]);

    expect(command).toContain("$KLEROS_API_KEY");
    expect(command).not.toContain(secret);
    expect(command).not.toMatch(SECRET_SLICE);
  });
}
