import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { useAtlasProvider } from "@kleros/kleros-app";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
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

const SECRET = "sk_kleros_RobustScopesSecret0123456789abcdefghijklmnop";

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

interface ListedKey {
  id: number;
  keyPrefix: string;
  name: string;
  scopes: string[];
  createdAt: string;
}

const COURTV1 = { scope: "court-v1:evidence:create", description: "Upload files to the CourtV1 bucket" };
const COURTV2 = { scope: "court-v2:evidence:create", description: "Upload files to the CourtV2 bucket" };
const CURATE = { scope: "curate:evidence:create", description: "Upload files to the Curate bucket" };
const ESCROW = { scope: "escrow:evidence:create", description: "Upload files to the Escrow bucket" };

const FAIL = Symbol("500");

const refusal = (code: string, status: number) =>
  Response.json(
    { data: null, errors: [{ message: code, extensions: { code, equivalentHTTPStatusCode: status } }] },
    { status },
  );

function serveAtlas(scopes: unknown, keys: ListedKey[] = []) {
  const atlas = { scopes, created: [] as string[][], scopeRequests: 0 };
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
      if (fields.some((field) => field.name.value === "selfGrantableScopes")) {
        atlas.scopeRequests += 1;
        if (atlas.scopes === FAIL) return refusal("InternalServerError", 500);
      }
      const data: Record<string, unknown> = {};
      for (const field of fields) {
        const key = field.alias?.value ?? field.name.value;
        if (field.name.value === "selfGrantableScopes") data[key] = atlas.scopes;
        else if (field.name.value === "apiKeys") data[key] = keys;
        else if (field.name.value === "createApiKey") {
          const input = body.variables.input as { name: string; scopes: string[] };
          atlas.created.push(input.scopes);
          data[key] = {
            id: 100 + atlas.created.length,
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
  return atlas;
}

function renderPage() {
  return renderWithQuery(
    <AppRouterContext.Provider value={router}>
      <ApiKeysPage />
    </AppRouterContext.Provider>,
  );
}

async function refocusTab(atlas: { scopeRequests: number }) {
  const before = atlas.scopeRequests;
  await act(async () => {
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(() => expect(atlas.scopeRequests).toBeGreaterThan(before));
}

const pageCreateButton = () =>
  screen.getAllByRole("button", { name: "Create key" }).find((button) => !button.closest("[role='dialog']"));

const isDisabled = (button: HTMLElement | undefined) =>
  Boolean(button) && (button!.hasAttribute("disabled") || button!.getAttribute("aria-disabled") === "true");

const scopeNotice = () =>
  screen
    .queryAllByRole("alert")
    .find((alert) => /Atlas could not answer|Check your connection/.test(alert.textContent ?? ""));

async function expectFailedQuery() {
  await waitFor(() => expect(scopeNotice()).toBeDefined(), { timeout: 8_000 });
  expect(within(scopeNotice()!).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  const opener = pageCreateButton();
  expect(opener).toBeDefined();
  expect(isDisabled(opener)).toBe(true);
}

async function expectGoodQuery() {
  await waitFor(() => expect(isDisabled(pageCreateButton())).toBe(false));
  expect(scopeNotice()).toBeUndefined();
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const standalone = (text: string) => new RegExp(`(?<![\\w:])${escape(text)}(?![\\w:])`);

const scopeBox = (dialog: HTMLElement, entry: SelfGrantableScope) =>
  within(dialog).queryByRole("checkbox", { name: standalone(entry.description) });

async function openPicker(answer: SelfGrantableScope[]) {
  const atlas = serveAtlas(answer);
  const user = userEvent.setup();
  renderPage();
  await waitFor(() => expect(isDisabled(pageCreateButton())).toBe(false));
  await user.click(pageCreateButton()!);
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(scopeBox(dialog, answer[0]!)).not.toBeNull());
  return { atlas, dialog, user };
}

async function submit(dialog: HTMLElement, user: ReturnType<typeof userEvent.setup>) {
  await user.type(within(dialog).getByRole("textbox", { name: /key name/i }), "Deploy key");
  await user.click(within(dialog).getByRole("button", { name: "Create key" }));
}

const pills = () =>
  screen.getAllByRole("list", { name: "Scopes" }).flatMap((list) => within(list).getAllByRole("listitem"));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SESSION_NOW);
  sessionStorage.clear();
  await storeSession();
  vi.mocked(useAtlasProvider).mockReturnValue({ ...testAtlas(), userExists: true, user: VERIFIED });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("A1: a failed scope query shows the notice and disables Create key, even after a good load", () => {
  it("A1: good answer, then a 500 on refresh shows the notice and disables Create key; a good retry undoes both", async () => {
    const atlas = serveAtlas([COURTV2, CURATE]);
    const user = userEvent.setup();
    renderPage();
    await expectGoodQuery();

    atlas.scopes = FAIL;
    await refocusTab(atlas);
    await expectFailedQuery();

    atlas.scopes = [COURTV2, CURATE];
    await user.click(within(scopeNotice()!).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(scopeNotice()).toBeUndefined());
    await expectGoodQuery();
  }, 30_000);

  it("A1, A2: a 500 on refresh while the form is open leaves the form offering no scopes and sends nothing", async () => {
    const { atlas, dialog, user } = await openPicker([COURTV2, CURATE]);
    await user.click(scopeBox(dialog, COURTV2)!);

    atlas.scopes = FAIL;
    await refocusTab(atlas);
    await waitFor(
      () => {
        expect(screen.queryByRole("checkbox", { name: standalone(COURTV2.description) })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: standalone(CURATE.description) })).toBeNull();
      },
      { timeout: 8_000 },
    );

    if (dialog.isConnected) {
      await submit(dialog, user);
      await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    }
    expect(atlas.created).toEqual([]);
  }, 30_000);
});

describe("A2: the key is created only with scopes the current answer offers", () => {
  it("A2: CourtV2 and Curate ticked, a refresh drops CourtV2: the request sends only curate:evidence:create", async () => {
    const { atlas, dialog, user } = await openPicker([COURTV2, CURATE]);
    await user.click(scopeBox(dialog, COURTV2)!);
    await user.click(scopeBox(dialog, CURATE)!);

    atlas.scopes = [CURATE];
    await refocusTab(atlas);
    await waitFor(() => expect(scopeBox(dialog, COURTV2)).toBeNull());
    await submit(dialog, user);

    await waitFor(() => expect(atlas.created).toHaveLength(1));
    expect(atlas.created[0]).toEqual([CURATE.scope]);
  });

  it("A2: every ticked scope dropped by a refresh: the form says Pick at least one scope. and sends nothing", async () => {
    const { atlas, dialog, user } = await openPicker([COURTV2, CURATE]);
    await user.click(scopeBox(dialog, COURTV2)!);

    atlas.scopes = [CURATE];
    await refocusTab(atlas);
    await waitFor(() => expect(scopeBox(dialog, COURTV2)).toBeNull());
    await submit(dialog, user);

    expect(await within(dialog).findByText("Pick at least one scope.")).toBeInTheDocument();
    expect(atlas.created).toEqual([]);
  });

  it("A2: over generated answers, the request carries exactly the ticked scopes the refreshed answer still offers", async () => {
    const CATALOG = [COURTV1, COURTV2, CURATE, ESCROW];
    const cases = fc
      .record({
        first: fc.subarray(CATALOG, { minLength: 1 }),
        second: fc.subarray(CATALOG, { minLength: 1 }),
        tickMask: fc.array(fc.boolean(), { minLength: CATALOG.length, maxLength: CATALOG.length }),
      })
      .map(({ first, second, tickMask }) => ({
        first,
        second,
        ticked: first.filter((_entry, index) => tickMask[index]),
      }))
      .filter(({ ticked }) => ticked.length > 0);

    await fc.assert(
      fc.asyncProperty(cases, async ({ first, second, ticked }) => {
        cleanup();
        vi.unstubAllGlobals();
        try {
          const { atlas, dialog, user } = await openPicker(first);
          for (const entry of ticked) await user.click(scopeBox(dialog, entry)!);

          atlas.scopes = second;
          await refocusTab(atlas);
          await waitFor(() => {
            for (const entry of CATALOG)
              expect(scopeBox(dialog, entry) !== null, entry.scope).toBe(second.includes(entry));
          });
          await submit(dialog, user);

          const kept = ticked.filter((entry) => second.includes(entry)).map((entry) => entry.scope);
          if (kept.length === 0) {
            expect(await within(dialog).findByText("Pick at least one scope.")).toBeInTheDocument();
            expect(atlas.created).toEqual([]);
          } else {
            await waitFor(() => expect(atlas.created).toHaveLength(1));
            expect([...atlas.created[0]!].sort()).toEqual([...kept].sort());
          }
        } finally {
          cleanup();
        }
      }),
      { numRuns: 10, seed: 20261210 },
    );
  }, 180_000);
});

describe("A3: an answer that is not a list of { scope, description } strings is a failed query", () => {
  it.each<[string, unknown]>([
    ["null", null],
    ["an entry without scope", [COURTV2, { description: "Upload files to the Curate bucket" }]],
  ])(
    "A3: selfGrantableScopes %s shows the notice and disables Create key",
    async (_name, answer) => {
      serveAtlas(answer);
      renderPage();
      await waitFor(() => expect(screen.queryByRole("status", { name: "Loading your keys" })).toBeNull());

      await expectFailedQuery();
    },
    30_000,
  );

  it("A3: the nearest valid answer, a list of { scope, description } strings, shows no notice and enables Create key", async () => {
    serveAtlas([COURTV2, CURATE]);
    renderPage();

    await expectGoodQuery();
  });

  it("A3: over generated answers that are not such a list, the notice shows and Create key is disabled", async () => {
    const notString = fc.oneof(fc.constant(null), fc.integer(), fc.boolean(), fc.constant(undefined), fc.object());
    const badEntry = fc.oneof(
      fc.constant(null),
      fc.string(),
      fc.integer(),
      fc.record({ description: fc.string() }),
      fc.record({ scope: fc.string() }),
      fc.record({ scope: notString, description: fc.string() }),
      fc.record({ scope: fc.string(), description: notString }),
    );
    const badAnswers = fc.oneof(
      fc.constant(null),
      fc.integer(),
      fc.string(),
      fc.record({ scope: fc.string(), description: fc.string() }),
      fc
        .tuple(fc.array(fc.constantFrom(COURTV1, COURTV2, CURATE), { maxLength: 2 }), badEntry, fc.nat({ max: 2 }))
        .map(([good, bad, at]) => [...good.slice(0, at), bad, ...good.slice(at)]),
    );

    await fc.assert(
      fc.asyncProperty(badAnswers, async (answer) => {
        cleanup();
        vi.unstubAllGlobals();
        try {
          serveAtlas(answer);
          renderPage();
          await waitFor(() => expect(screen.queryByRole("status", { name: "Loading your keys" })).toBeNull());
          await expectFailedQuery();
        } finally {
          cleanup();
        }
      }),
      { numRuns: 15, seed: 20261210 },
    );
  }, 300_000);
});

describe("A4: each scope pill shows Atlas's description, or the scope id", () => {
  const KEY: ListedKey = {
    id: 7,
    keyPrefix: "sk_kleros_abcdef",
    name: "Indexer",
    scopes: [COURTV2.scope, "pohv2"],
    createdAt: "2026-12-01T10:00:00.000Z",
  };

  it("A4: court-v2:evidence:create shows its description and pohv2, not in the answer, shows pohv2; after a failed refresh both show ids", async () => {
    const atlas = serveAtlas([COURTV2, CURATE], [KEY]);
    renderPage();

    await waitFor(() => expect(pills().map((pill) => pill.textContent?.trim())).toContain(COURTV2.description));
    expect(pills().map((pill) => pill.textContent?.trim())).toContain("pohv2");

    atlas.scopes = FAIL;
    await refocusTab(atlas);
    await waitFor(() => expect(pills().map((pill) => pill.textContent?.trim())).toContain(COURTV2.scope));
    expect(pills().map((pill) => pill.textContent?.trim())).toContain("pohv2");
    expect(screen.queryByText(COURTV2.description)).toBeNull();
  });

  it("A4: a scope the answer lists with an empty description shows its scope id, next to a described scope", async () => {
    const UNDESCRIBED = { scope: CURATE.scope, description: "" };
    serveAtlas([COURTV2, UNDESCRIBED], [{ ...KEY, scopes: [COURTV2.scope, CURATE.scope] }]);
    renderPage();

    await waitFor(() => expect(pills().map((pill) => pill.textContent?.trim())).toContain(COURTV2.description));
    expect(pills().map((pill) => pill.textContent?.trim())).toContain(CURATE.scope);
  });
});
