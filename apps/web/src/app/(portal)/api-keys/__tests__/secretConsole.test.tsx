import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { useAtlasProvider } from "@kleros/kleros-app";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Kind, parse, type OperationDefinitionNode } from "graphql";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { testAtlas } from "@/test/atlas";
import { ADDRESS, SESSION_NOW, storeSession } from "@/test/jwt";
import { renderWithQuery } from "@/test/render";
import { SCOPES } from "@/test/scopes";

import ApiKeysPage from "../page";

vi.mock("wagmi", () => ({ useAccount: () => ({ address: ADDRESS }) }));
vi.mock("@kleros/kleros-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@kleros/kleros-app")>()),
  useAtlasProvider: vi.fn(),
}));

// The shape Atlas's createApiKey returns (CreateApiKeyResult, d7cbe633): sk_kleros_ plus 43 base62 characters.
const SECRET = `sk_kleros_${"Q7v".repeat(14)}x`;
/** Every function on `console` in this runtime, so a method added later is watched too. */
const consoleMethods = () =>
  (Object.keys(console) as (keyof Console)[]).filter((name) => typeof console[name] === "function");

const router = {
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
} satisfies AppRouterInstance;

/** Answers Atlas's GraphQL by root field, whatever the document is called, holding created keys in memory. */
function serveAtlas() {
  const keys: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      const operation = parse(body.query).definitions.find(
        (definition): definition is OperationDefinitionNode => definition.kind === Kind.OPERATION_DEFINITION,
      );
      const root = operation?.selectionSet.selections[0];
      const field = root?.kind === Kind.FIELD ? root.name.value : undefined;
      if (field === "selfGrantableScopes") return Response.json({ data: { selfGrantableScopes: SCOPES } });
      if (field === "apiKeys") return Response.json({ data: { apiKeys: keys } });
      if (field === "user")
        return Response.json({
          data: {
            user: {
              address: ADDRESS,
              email: "builder@example.com",
              isEmailVerified: true,
              emailUpdateableAt: null,
              lastEmailUpdatedAt: null,
              roles: [],
              notificationSubscriptions: [],
            },
          },
        });
      if (field === "createApiKey") {
        const input = (body.variables?.input ?? body.variables ?? {}) as { name?: string; scopes?: string[] };
        const row = {
          id: keys.length + 1,
          keyPrefix: SECRET.slice(0, 16),
          name: input.name ?? "",
          scopes: input.scopes ?? [],
          createdAt: SESSION_NOW.toISOString(),
        };
        keys.push(row);
        return Response.json({ data: { createApiKey: { ...row, apiKey: SECRET } } });
      }
      return Response.json({ errors: [{ message: `test stub: no answer for ${field}` }] });
    }),
  );
}

/** Everything the page has on screen, including form field values, which `textContent` leaves out. */
const screenText = () =>
  `${document.body.textContent} ${[
    ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
  ]
    .map((field) => field.value)
    .join(" ")}`;

/** A console argument as text, through objects, errors and cycles. */
function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return `${value.message} ${value.stack ?? ""} ${asText(value.cause)}`;
  const seen = new WeakSet<object>();
  try {
    return (
      JSON.stringify(value, (_key, entry: unknown) => {
        if (typeof entry === "object" && entry !== null) {
          if (seen.has(entry)) return undefined;
          seen.add(entry);
        }
        return entry;
      }) ?? String(value)
    );
  } catch {
    return String(value);
  }
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SESSION_NOW);
  sessionStorage.clear();
  localStorage.clear();
  await storeSession();
  vi.mocked(useAtlasProvider).mockReturnValue({
    ...testAtlas(),
    userExists: true,
    user: { email: "builder@example.com", isEmailVerified: true, emailUpdateableAt: null },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

it("T3/A6: passes the secret to no console method while creating a key and closing its dialog", async () => {
  serveAtlas();
  const methods = consoleMethods();
  // vi.spyOn's overloads cannot take a union of method names, so each spy is typed loosely here.
  const consoleCalls = methods.map((method) =>
    vi.spyOn(console as unknown as Record<string, (...args: unknown[]) => void>, method).mockImplementation(() => {}),
  );
  const user = userEvent.setup();
  const scope = SCOPES[0]!;
  renderWithQuery(
    <AppRouterContext.Provider value={router}>
      <ApiKeysPage />
    </AppRouterContext.Provider>,
  );

  if (!screen.queryByLabelText(/name/i)) {
    await waitFor(() => expect(screen.getByRole("button", { name: "Create key" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Create key" }));
  }
  await user.type(await screen.findByLabelText(/name/i), "Deploy key");
  await user.click(screen.getAllByLabelText(new RegExp(scope.description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))[0]!);
  await user.click(screen.getAllByRole("button", { name: /create/i }).at(-1)!);
  await waitFor(() => expect(screenText()).toContain(SECRET));
  const dialog = screen.getAllByRole("dialog").at(-1)!;
  await user.click(
    within(dialog).getAllByRole("button", { name: /close|done|i.?(ve| have) (saved|copied)|got it|continue/i })[0]!,
  );
  await waitFor(() => expect(screenText()).not.toContain(SECRET));

  const leaks = consoleCalls.flatMap((spy, index) =>
    spy.mock.calls
      .filter((args) => args.some((arg) => asText(arg).includes(SECRET)))
      .map(() => `console.${methods[index]}`),
  );
  expect(leaks).toEqual([]);
});
