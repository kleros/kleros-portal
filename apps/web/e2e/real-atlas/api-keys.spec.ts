import { expect, test, type Page } from "@playwright/test";

import { WalletFixture } from "../fixtures/wallet";
import { createKey, rowWith } from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

/** Atlas's docker compose `sendgrid` service, which keeps every email Atlas sends. */
const SENDGRID_MOCK = process.env.REAL_SENDGRID_MOCK ?? "http://localhost:7363";

/** Where Atlas serves REST `POST /ipfs/file`: the same origin playwright.real-atlas.config.ts points the app at. */
const UPLOAD_URI = process.env.REAL_ATLAS_URI ?? "http://localhost:3001";

/** The first confirmation link Atlas has emailed to `email`, as the sendgrid mock recorded it. */
async function confirmationLink(email: string): Promise<string> {
  let links: string[] = [];
  await expect
    .poll(
      async () => {
        const mails: unknown = await fetch(`${SENDGRID_MOCK}/api/mails?to=${encodeURIComponent(email)}`).then(
          (response) => response.json(),
        );
        links = (JSON.stringify(mails).match(/https?:\/\/[^"\s\\]*email-confirmation[^"\s\\]*/g) ?? []).map((link) =>
          link.replace(/\\u0026/g, "&"),
        );
        return links.length;
      },
      { message: `an email to ${email}` },
    )
    .toBeGreaterThan(0);
  return links[0]!;
}

/** An upload with `secret` as the credential, in the form Atlas's own IPFS tests send (ipfs-api-keys.integration-spec.ts). */
async function uploadStatus(secret: string) {
  const form = new FormData();
  form.set("name", "test");
  form.set("product", "CourtV2");
  form.set("role", "evidence");
  form.set("file", new Blob(["portal api key check"], { type: "text/plain" }), "file.txt");
  const response = await fetch(`${UPLOAD_URI}/ipfs/file`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
    body: form,
  });
  return response.status;
}

async function verifiedUser(page: Page, wallet: WalletFixture) {
  const email = `portal-keys-${wallet.address.slice(2, 10).toLowerCase()}@example.com`;
  await page.goto("/notifications");
  await wallet.connect();
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Save email" }).click();
  await expect(page.getByRole("navigation", { name: "Products" })).toBeVisible();
  await page.goto(await confirmationLink(email));
  await expect(page.getByRole("heading", { name: "Your email is confirmed" })).toBeVisible();
  await wallet.revisit("/api-keys");
}

test("A1/A3: a key created on the page uploads until it is revoked there, then Atlas refuses it with 401", async ({
  page,
}) => {
  const wallet = new WalletFixture(page);
  const courtV2 = GRANTABLE.find((entry) => entry.scope === "ipfs:upload:courtv2")!;
  await verifiedUser(page, wallet);

  const { secret, prefix } = await createKey(page, "Real Atlas key", [courtV2.description]);

  const row = rowWith(page, ["Real Atlas key", prefix]);
  await expect(row).toBeVisible();
  expect([401, 403]).not.toContain(await uploadStatus(secret));
  await row
    .getByRole("button", { name: /revoke/i })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .or(page.getByRole("alertdialog"))
    .or(row)
    .getByRole("button", { name: /revoke|confirm|yes|delete/i })
    .last()
    .click();
  await expect(page.locator("main")).not.toContainText(prefix);
  expect(await uploadStatus(secret)).toBe(401);
});
