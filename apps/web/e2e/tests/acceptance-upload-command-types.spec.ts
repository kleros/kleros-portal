import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { SECRET_SLICE, secretIn, submitKey, verifiedUser } from "../utils/api-keys";
import { GRANTABLE } from "../utils/scopes";

const COURT_V2 = GRANTABLE.find((entry) => entry.scope === "ipfs:upload:courtv2")!.description;
const FORESIGHT = GRANTABLE.find((entry) => entry.scope === "ipfs:upload:foresight")!.description;

test.beforeEach(async () => {
  await atlas.reset();
});

for (const label of [COURT_V2, FORESIGHT]) {
  test(`A1: the key dialog for "${label}" shows the key and no upload command`, async ({ page, wallet }) => {
    await verifiedUser(page, wallet);

    await submitKey(page, "Command-free key", [label]);

    const dialog = page.getByRole("dialog");
    expect(await secretIn(dialog)).toMatch(SECRET_SLICE);
    await expect(dialog.getByRole("region", { name: "Upload command" })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Copy key" })).toBeVisible();
    await expect(dialog).not.toContainText("curl");
  });
}

test("A2: the key dialog shows the secret in one place only", async ({ page, wallet }) => {
  await verifiedUser(page, wallet);

  await submitKey(page, "One place key", [COURT_V2]);

  const dialog = page.getByRole("dialog");
  const secret = await secretIn(dialog);
  await expect(dialog.getByText(secret)).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Copy command" })).toHaveCount(0);
});
