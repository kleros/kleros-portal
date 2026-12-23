import type { Locator, Page } from "@playwright/test";
import { Kind, parse, type FieldNode, type OperationDefinitionNode } from "graphql";

import { atlas } from "../fixtures/atlas";
import { expect, test } from "../fixtures/test";
import { escapeRegExp, nameField, secretIn, settle, verifiedUser } from "../utils/api-keys";

test.beforeEach(async () => {
  await atlas.reset();
});

type SelfGrantableScope = { scope: string; description: string };

/** The root fields of the GraphQL document a request carries. */
function rootFields(postData: string | null): FieldNode[] {
  try {
    const { query } = JSON.parse(postData ?? "") as { query: string };
    const operation = parse(query).definitions.find(
      (definition): definition is OperationDefinitionNode => definition.kind === Kind.OPERATION_DEFINITION,
    );
    return (operation?.selectionSet.selections ?? []).filter(
      (selection): selection is FieldNode => selection.kind === Kind.FIELD,
    );
  } catch {
    return [];
  }
}

/** The key the request's `selfGrantableScopes` answer sits under, its alias or its name; null for other requests. */
function scopeKey(postData: string | null) {
  const field = rootFields(postData).find((entry) => entry.name.value === "selfGrantableScopes");
  return field ? (field.alias?.value ?? field.name.value) : null;
}

/** Answers the page's scope query with `answer`, and lets every other field reach mock-atlas. */
const answerScopeQuery = (page: Page, answer: SelfGrantableScope[]) =>
  page.route("**/graphql", async (route) => {
    const key = scopeKey(route.request().postData());
    if (!key) return route.continue();
    const response = await route.fetch();
    const json = (await response.json()) as { data?: Record<string, unknown> | null };
    await route.fulfill({ response, json: { data: { ...json.data, [key]: answer } } });
  });

/** Opens the create-key dialog through the page's Create key button once it is enabled. */
async function openDialog(page: Page) {
  await settle(page);
  const opener = page.getByRole("button", { name: "Create key" });
  await expect(opener).toBeEnabled();
  await opener.click();
  await expect(nameField(page)).toBeVisible();
  return page.getByRole("dialog");
}

const standalone = (text: string) => new RegExp(`(?<![\\w:])${escapeRegExp(text)}(?![\\w:])`);

const scopeBox = (dialog: Locator, text: string) => dialog.getByRole("checkbox", { name: standalone(text) });

/** Ticks `box` through the label that wraps it, as a person does; the input itself is visually hidden. */
async function tick(box: Locator) {
  await box.locator("xpath=ancestor::label[1]").click();
  await expect(box).toBeChecked();
}

/** The scope's text as the page draws it, not only as an accessible name. */
const scopeText = (dialog: Locator, text: string) => dialog.getByText(standalone(text)).first();

test("A6: the create-key dialog shows every scope mock-atlas answers, by its description", async ({ page, wallet }) => {
  const answered = page.waitForResponse((response) => scopeKey(response.request().postData()) !== null, {
    timeout: 20_000,
  });
  await verifiedUser(page, wallet);
  const dialog = await openDialog(page);

  const response = await answered;
  const key = scopeKey(response.request().postData())!;
  const answer = ((await response.json()) as { data: Record<string, SelfGrantableScope[]> }).data[key]!;
  expect(answer).not.toEqual([]);

  for (const entry of answer) {
    const text = entry.description || entry.scope;
    await expect(scopeBox(dialog, text), entry.scope).toHaveCount(1);
    await expect(scopeText(dialog, text), entry.scope).toBeVisible();
  }
});

test("A1: an answer that adds a new product's scope shows it with the others, and grants nothing more", async ({
  page,
  wallet,
}) => {
  const answer: SelfGrantableScope[] = [
    { scope: "court-v2:evidence:create", description: "Upload files to the CourtV2 bucket" },
    { scope: "curate:evidence:create", description: "Upload files to the Curate bucket" },
    { scope: "new-product:evidence:create", description: "Upload files to the NewProduct bucket" },
  ];
  await answerScopeQuery(page, answer);
  await verifiedUser(page, wallet);

  const dialog = await openDialog(page);

  for (const entry of answer) {
    await expect(scopeBox(dialog, entry.description), entry.scope).toHaveCount(1);
    await expect(scopeText(dialog, entry.description), entry.scope).toBeVisible();
  }
  await expect(dialog).not.toContainText("Upload files to the CourtV1 bucket");

  const boxes = dialog.getByRole("checkbox");
  for (let round = 0; round < 50; round += 1) {
    const states = await Promise.all((await boxes.all()).map((box) => box.isChecked()));
    const unticked = states.indexOf(false);
    if (unticked === -1) break;
    await tick(boxes.nth(unticked));
  }
  await nameField(page).fill("Every scope");
  const created = page.waitForRequest((request) =>
    rootFields(request.postData()).some((field) => field.name.value === "createApiKey"),
  );
  await dialog.getByRole("button", { name: "Create key" }).click();

  const { variables } = (await created).postDataJSON() as { variables: { input: { scopes: string[] } } };
  expect([...variables.input.scopes].sort()).toEqual(answer.map((entry) => entry.scope).sort());
});

test("A5: a scope query answered with a 500 shows the page's error notice and a disabled create button", async ({
  page,
  wallet,
}) => {
  await page.route("**/graphql", async (route) => {
    if (!scopeKey(route.request().postData())) return route.continue();
    await route.fulfill({
      status: 500,
      json: {
        data: null,
        errors: [
          {
            message: "Internal server error",
            extensions: { code: "InternalServerError", equivalentHTTPStatusCode: 500 },
          },
        ],
      },
    });
  });
  await verifiedUser(page, wallet);
  await settle(page);
  const opener = page.getByRole("button", { name: "Create key" });
  if ((await opener.count()) > 0 && (await opener.first().isEnabled())) await opener.first().click();

  await expect(page.getByRole("alert").filter({ hasText: "Atlas could not answer" })).toBeVisible();
  const createButtons = page.getByRole("button", { name: "Create key" });
  await expect(createButtons.first()).toBeDisabled();
  for (const button of await createButtons.all()) await expect(button).toBeDisabled();
  await expect(page.getByRole("group", { name: /scopes/i })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test("D6: the secret step shows the key and a copy action, and no curl or placeholder command", async ({
  page,
  wallet,
}) => {
  await verifiedUser(page, wallet);
  const dialog = await openDialog(page);
  await nameField(page).fill("Deploy key");
  await tick(dialog.getByRole("checkbox").first());

  await dialog.getByRole("button", { name: "Create key" }).click();

  const secret = await secretIn(dialog);
  expect(secret).not.toBe("");
  await expect(dialog.getByRole("button", { name: /copy/i }).first()).toBeVisible();
  const shown = await dialog.innerText();
  expect(shown).not.toMatch(/curl(?![a-z])/i);
  expect(shown).not.toMatch(/<[a-z_-]+>/i);
});
