import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { useAtlasProvider } from "@kleros/kleros-app";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { Kind, parse, type FieldNode, type OperationDefinitionNode } from "graphql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { testAtlas } from "@/test/atlas";
import { ADDRESS, SESSION_NOW, storeSession } from "@/test/jwt";
import { renderWithQuery } from "@/test/render";

import ApiKeysPage from "../page";

vi.mock("wagmi", () => ({ useAccount: () => ({ address: ADDRESS }) }));
vi.mock("@kleros/kleros-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@kleros/kleros-app")>()),
  useAtlasProvider: vi.fn(),
}));

const VERIFIED = { email: "builder@example.com", isEmailVerified: true, emailUpdateableAt: null };

const SECRET = "sk_kleros_QueryScopesSecret0123456789abcdefghijklmnopq";

const router = {
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
} satisfies AppRouterInstance;

interface SelfGrantableScope {
  scope: string;
  description: string;
}

const ATLAS_CATALOG: SelfGrantableScope[] = [
  { scope: "ipfs:upload:courtv1", description: "Upload files to the CourtV1 bucket" },
  { scope: "ipfs:upload:courtv2", description: "Upload files to the CourtV2 bucket" },
  { scope: "ipfs:upload:foresight", description: "Upload files to the Foresight bucket" },
  { scope: "ipfs:upload:pohv2", description: "Upload files to the ProofOfHumanity bucket" },
  { scope: "ipfs:upload:curate", description: "Upload files to the Curate bucket" },
  { scope: "ipfs:upload:escrow", description: "Upload files to the Escrow bucket" },
  { scope: "ipfs:upload:governor", description: "Upload files to the Governor bucket" },
  { scope: "ipfs:upload:reality", description: "Upload files to the Reality bucket" },
  { scope: "ipfs:upload:tokenlist", description: "Upload files to the TokenList bucket" },
  { scope: "ipfs:upload:test", description: "Upload files to the Test bucket" },
  { scope: "throttle:bypass:ipfs", description: "Skip the IPFS upload throttler" },
];

const OLD_LABELS = [
  "Court V1 uploads",
  "Court V2 uploads",
  "Foresight uploads",
  "Proof of Humanity uploads",
  "Curate uploads",
  "Escrow uploads",
  "Governor uploads",
  "Reality uploads",
  "Token List uploads",
  "Test bucket uploads",
  "Unthrottled uploads",
];

const COURTV2 = ATLAS_CATALOG[1]!;
const CURATE = ATLAS_CATALOG[4]!;
const NEW_PRODUCT = { scope: "ipfs:upload:newproduct", description: "Upload files to the NewProduct bucket" };

const refusal = (code: string, status: number) =>
  Response.json(
    { data: null, errors: [{ message: code, extensions: { code, equivalentHTTPStatusCode: status } }] },
    { status },
  );

/**
 * Atlas answering every root field of a document under its alias or name: `selfGrantableScopes` with `scopes`, or a
 * 500 when `scopes` is null; no keys yet; and `createApiKey` with a key holding the scopes it was sent, which
 * `created` records.
 */
function serveAtlas(scopes: SelfGrantableScope[] | null) {
  const created: string[][] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      const operation = parse(body.query).definitions.find(
        (definition): definition is OperationDefinitionNode => definition.kind === Kind.OPERATION_DEFINITION,
      );
      const fields = (operation?.selectionSet.selections ?? []).filter(
        (selection): selection is FieldNode => selection.kind === Kind.FIELD,
      );
      if (scopes === null && fields.some((field) => field.name.value === "selfGrantableScopes"))
        return refusal("InternalServerError", 500);
      const data: Record<string, unknown> = {};
      for (const field of fields) {
        const key = field.alias?.value ?? field.name.value;
        if (field.name.value === "selfGrantableScopes") data[key] = scopes;
        else if (field.name.value === "apiKeys") data[key] = [];
        else if (field.name.value === "createApiKey") {
          const input = body.variables.input as { name: string; scopes: string[] };
          created.push(input.scopes);
          data[key] = {
            id: created.length,
            keyPrefix: SECRET.slice(0, 16),
            name: input.name,
            scopes: input.scopes,
            createdAt: SESSION_NOW.toISOString(),
            apiKey: SECRET,
          };
        } else return Response.json({ errors: [{ message: `test stub: no answer for ${field.name.value}` }] });
      }
      return Response.json({ data });
    }),
  );
  return { created };
}

function renderPage() {
  return renderWithQuery(
    <AppRouterContext.Provider value={router}>
      <ApiKeysPage />
    </AppRouterContext.Provider>,
  );
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` standing alone, not as part of a longer scope id or word. */
const standalone = (text: string) => new RegExp(`(?<![\\w:])${escape(text)}(?![\\w:])`);

/** What the picker shows for a scope: Atlas's description, or the scope id when the description is empty. */
const shownText = (entry: SelfGrantableScope) => entry.description || entry.scope;

/** Opens the create-key dialog on a page whose scope query answers `scopes`, once the picker shows the first one. */
async function openPicker(scopes: SelfGrantableScope[]) {
  const atlas = serveAtlas(scopes);
  const user = userEvent.setup();
  renderPage();
  await waitFor(() => expect(screen.getByRole("button", { name: "Create key" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Create key" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("checkbox", { name: standalone(shownText(scopes[0]!)) });
  return { dialog, user, created: atlas.created };
}

const scopeBoxes = (dialog: HTMLElement, entry: SelfGrantableScope) =>
  within(dialog).queryAllByRole("checkbox", { name: standalone(shownText(entry)) });

/** Elements whose visible text, not an aria attribute, carries the scope's text. */
const scopeTexts = (dialog: HTMLElement, entry: SelfGrantableScope) =>
  within(dialog).queryAllByText(standalone(shownText(entry)));

const isTicked = (box: HTMLElement) =>
  box instanceof HTMLInputElement ? box.checked : box.getAttribute("aria-checked") === "true";

/** Ticks every checkbox the dialog offers, submits, and returns the scopes the create request carried. */
async function grantEverything(dialog: HTMLElement, user: ReturnType<typeof userEvent.setup>, created: string[][]) {
  for (let round = 0; round < 50; round += 1) {
    const unticked = within(dialog)
      .queryAllByRole("checkbox")
      .find((box) => !isTicked(box));
    if (!unticked) break;
    await user.click(unticked);
  }
  await user.type(within(dialog).getByRole("textbox", { name: /key name/i }), "Every scope");
  await user.click(within(dialog).getByRole("button", { name: "Create key" }));
  await waitFor(() => expect(created).toHaveLength(1));
  return [...created[0]!].sort();
}

/** For each element whose whole text is `heading`, the scopes in its nearest ancestor holding a scope checkbox. */
function scopesUnderHeading(dialog: HTMLElement, heading: string, scopes: SelfGrantableScope[]) {
  const boxes = scopes.map((entry) => ({ entry, box: scopeBoxes(dialog, entry)[0] }));
  return within(dialog)
    .queryAllByText(heading)
    .filter((element) => element.textContent?.trim() === heading)
    .map((element) => {
      let ancestor: HTMLElement | null = element;
      while (ancestor && !boxes.some(({ box }) => box && ancestor!.contains(box))) ancestor = ancestor.parentElement;
      return boxes
        .filter(({ box }) => box && ancestor?.contains(box))
        .map(({ entry }) => entry.scope)
        .sort();
    });
}

const capitalised = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SESSION_NOW);
  sessionStorage.clear();
  await storeSession();
  vi.mocked(useAtlasProvider).mockReturnValue({ ...testAtlas(), userExists: true, user: VERIFIED });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("A1: the picker shows exactly the scopes selfGrantableScopes returns", () => {
  it.each([
    ["two scopes", [COURTV2, CURATE]],
    ["the same two and a new product", [COURTV2, CURATE, NEW_PRODUCT]],
  ])("A1: an answer with %s shows those and nothing else", async (_name, answer) => {
    const { dialog } = await openPicker(answer);

    for (const entry of answer) {
      expect(scopeBoxes(dialog, entry), entry.scope).toHaveLength(1);
      expect(scopeTexts(dialog, entry), entry.scope).not.toEqual([]);
    }
    for (const entry of ATLAS_CATALOG.filter((scope) => !answer.includes(scope))) {
      expect(within(dialog).queryByText(standalone(entry.description)), entry.scope).toBeNull();
      expect(within(dialog).queryByText(standalone(entry.scope)), entry.scope).toBeNull();
    }
    for (const label of OLD_LABELS) expect(within(dialog).queryByText(new RegExp(escape(label))), label).toBeNull();
  });

  it.each([
    ["two scopes", [COURTV2, CURATE]],
    ["the same two and a new product", [COURTV2, CURATE, NEW_PRODUCT]],
  ])("A1: ticking every checkbox for an answer with %s grants exactly those scopes", async (_name, answer) => {
    const { dialog, user, created } = await openPicker(answer);

    const granted = await grantEverything(dialog, user, created);

    expect(granted).toEqual(answer.map((entry) => entry.scope).sort());
  });
});

describe("A3: groups come from the scope grammar resource:action:qualifier", () => {
  const scopes = [
    { scope: "ipfs:upload:courtv1", description: "Send court one files" },
    { scope: "ipfs:upload:curate", description: "Send curated list files" },
    { scope: "disputes:create:x", description: "Open a dispute" },
  ];

  it("A3: ipfs:upload scopes share a group headed Upload; disputes:create:x is alone under Create", async () => {
    const { dialog } = await openPicker(scopes);

    expect(scopesUnderHeading(dialog, "Upload", scopes)).toContainEqual(["ipfs:upload:courtv1", "ipfs:upload:curate"]);
    expect(scopesUnderHeading(dialog, "Create", scopes)).toContainEqual(["disputes:create:x"]);
  });
});

describe("A4: each scope's text is Atlas's description", () => {
  it("A4: shows a description verbatim, and the scope id when the description is empty", async () => {
    const answer = [COURTV2, { scope: "ipfs:upload:curate", description: "" }];

    const { dialog } = await openPicker(answer);

    expect(within(dialog).getByRole("checkbox", { name: standalone(COURTV2.description) })).toBeInTheDocument();
    expect(within(dialog).getAllByText(standalone(COURTV2.description))).not.toEqual([]);
    expect(within(dialog).getByRole("checkbox", { name: standalone("ipfs:upload:curate") })).toBeInTheDocument();
    expect(within(dialog).getAllByText(standalone("ipfs:upload:curate"))).not.toEqual([]);
    expect(within(dialog).queryByText(/Court V2 uploads/)).toBeNull();
  });
});

describe("A5: a failed scope query", () => {
  it("A5: shows the page's error notice and a disabled create button, and no empty picker", async () => {
    serveAtlas(null);
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading your keys" })).toBeNull());
    const opener = screen.queryByRole("button", { name: "Create key" });
    if (opener && !opener.hasAttribute("disabled") && opener.getAttribute("aria-disabled") !== "true")
      await user.click(opener);

    await waitFor(() =>
      expect(screen.getAllByRole("alert").some((alert) => /Atlas could not answer/.test(alert.textContent ?? ""))).toBe(
        true,
      ),
    );
    const createButtons = screen.getAllByRole("button", { name: "Create key" });
    expect(createButtons).not.toEqual([]);
    for (const button of createButtons) expect(button).toBeDisabled();
    expect(screen.queryByRole("group", { name: /scopes/i })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
  });
});

describe("D6: the secret step has no upload command", () => {
  it("D6: shows the new key and a copy action, and no curl command or placeholder command", async () => {
    const { dialog, user } = await openPicker([COURTV2, CURATE]);
    await user.type(within(dialog).getByRole("textbox", { name: /key name/i }), "Deploy key");
    await user.click(scopeBoxes(dialog, COURTV2)[0]!);

    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    await waitFor(() => expect(screen.getByRole("dialog")).toHaveTextContent(SECRET));
    const secretStep = screen.getByRole("dialog");
    expect(within(secretStep).getAllByRole("button", { name: /copy/i })).not.toEqual([]);
    expect(secretStep.textContent).not.toMatch(/curl(?![a-z])/i);
    expect(secretStep.textContent).not.toMatch(/<[a-z_-]+>/i);
  });
});

describe("A1, A3, A4 over generated answers", () => {
  const RESOURCES = ["ipfs", "disputes", "evidence", "ledger"];
  const ACTIONS = ["upload", "pin", "relay", "archive"];
  const answers = fc
    .uniqueArray(
      fc.record({
        resource: fc.constantFrom(...RESOURCES),
        action: fc.constantFrom(...ACTIONS),
        qualifier: fc.stringMatching(/^[a-z][a-z0-9]{0,7}$/),
        described: fc.boolean(),
      }),
      { minLength: 1, maxLength: 6, selector: (entry) => `${entry.resource}:${entry.action}:${entry.qualifier}` },
    )
    .map((entries) =>
      entries.map((entry, index) => ({
        scope: `${entry.resource}:${entry.action}:${entry.qualifier}`,
        description: entry.described ? `lets the key do task ${index} now` : "",
      })),
    );

  it("A1, A3, A4: every scope shows once by its text, grouped under its capitalised action, and nothing more is granted", async () => {
    await fc.assert(
      fc.asyncProperty(answers, async (answer) => {
        cleanup();
        vi.unstubAllGlobals();
        try {
          const { dialog, user, created } = await openPicker(answer);

          for (const entry of answer) {
            expect(scopeBoxes(dialog, entry), entry.scope).toHaveLength(1);
            expect(scopeTexts(dialog, entry), entry.scope).not.toEqual([]);
          }
          const groups = new Map<string, string[]>();
          for (const entry of answer) {
            const group = entry.scope.split(":").slice(0, 2).join(":");
            groups.set(group, [...(groups.get(group) ?? []), entry.scope].sort());
          }
          for (const [group, members] of groups) {
            const heading = capitalised(group.split(":")[1]!);
            expect(scopesUnderHeading(dialog, heading, answer), group).toContainEqual(members);
          }
          expect(await grantEverything(dialog, user, created)).toEqual(answer.map((entry) => entry.scope).sort());
        } finally {
          cleanup();
        }
      }),
      { numRuns: 12, seed: 20261209 },
    );
  }, 180_000);
});
