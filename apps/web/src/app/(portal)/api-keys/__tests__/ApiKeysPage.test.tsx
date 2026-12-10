import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { useAtlasProvider } from "@kleros/kleros-app";
import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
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

const SECRET = `sk_kleros_${"Z9k".repeat(14)}q`;
const SCOPE = SCOPES[0]!;
const VERIFIED = { email: "builder@example.com", isEmailVerified: true, emailUpdateableAt: null };

const router = {
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
} satisfies AppRouterInstance;

type Answer = (variables: Record<string, unknown>) => Response | undefined;

const refusal = (code: string, status: number, message = code) =>
  Response.json({ data: null, errors: [{ message, extensions: { code, equivalentHTTPStatusCode: status } }] });

/**
 * Atlas by root field, holding created keys in memory. `answers` replaces a field's answer while it returns a
 * response, and records every request it sees.
 */
function serveAtlas(answers: Partial<Record<string, Answer>> = {}) {
  const keys: Record<string, unknown>[] = [];
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      const operation = parse(body.query).definitions.find(
        (definition): definition is OperationDefinitionNode => definition.kind === Kind.OPERATION_DEFINITION,
      );
      const root = operation?.selectionSet.selections[0];
      const field = root?.kind === Kind.FIELD ? root.name.value : "";
      calls.push(field);
      const override = answers[field]?.(body.variables ?? {});
      if (override) return override;
      if (field === "selfGrantableScopes") return Response.json({ data: { selfGrantableScopes: SCOPES } });
      if (field === "apiKeys") return Response.json({ data: { apiKeys: keys } });
      if (field === "createApiKey") {
        const input = body.variables.input as { name: string; scopes: string[] };
        const row = {
          id: keys.length + 1,
          keyPrefix: SECRET.slice(0, 16),
          name: input.name,
          scopes: input.scopes,
          createdAt: SESSION_NOW.toISOString(),
        };
        keys.push(row);
        return Response.json({ data: { createApiKey: { ...row, apiKey: SECRET } } });
      }
      if (field === "revokeApiKey") {
        keys.splice(
          keys.findIndex((key) => key.id === body.variables.id),
          1,
        );
        return Response.json({ data: { revokeApiKey: true } });
      }
      return Response.json({ errors: [{ message: `test stub: no answer for ${field}` }] });
    }),
  );
  return { keys, calls };
}

function renderPage() {
  return renderWithQuery(
    <AppRouterContext.Provider value={router}>
      <ApiKeysPage />
    </AppRouterContext.Provider>,
  );
}

async function fillForm(user: ReturnType<typeof userEvent.setup>, name: string, scopes = [SCOPE]) {
  await user.click(await screen.findByRole("button", { name: "Create key" }));
  await user.type(await screen.findByRole("textbox", { name: /key name/i }), name);
  for (const scope of scopes) await user.click(screen.getByLabelText(scope.description));
}

const submit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Create key" }));

/** Every string held in React state or props anywhere in the rendered tree. */
function reactStrings() {
  type Fiber = { memoizedState?: unknown; memoizedProps?: unknown; return?: Fiber | null };
  const fibers = new Set<Fiber>();
  for (const element of document.querySelectorAll("*")) {
    const key = Object.keys(element).find((name) => name.startsWith("__reactFiber$"));
    for (let fiber = key ? (element as unknown as Record<string, Fiber>)[key] : undefined; fiber; fiber = fiber.return!)
      fibers.add(fiber);
  }
  const strings: string[] = [];
  const walk = (value: unknown, depth: number) => {
    if (typeof value === "string") strings.push(value);
    if (depth === 0 || typeof value !== "object" || value === null || value instanceof Node) return;
    for (const [name, child] of Object.entries(value))
      if (name !== "return" && name !== "_owner") walk(child, depth - 1);
  };
  for (const fiber of fibers) {
    walk(fiber.memoizedProps, 3);
    for (let hook = fiber.memoizedState as { memoizedState?: unknown; next?: unknown } | null; hook;) {
      walk(hook.memoizedState, 3);
      hook = hook.next as typeof hook;
    }
  }
  return strings;
}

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

it("keeps the secret dialog open when the list refresh after a create fails, and says the list may be stale", async () => {
  let creates = 0;
  serveAtlas({
    createApiKey: () => void creates++ as undefined,
    apiKeys: () => (creates > 0 ? refusal("InternalServerError", 500) : undefined),
  });
  const user = userEvent.setup();
  renderPage();

  await fillForm(user, "Deploy key");
  await submit(user);

  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(SECRET);
  expect(await screen.findByText(/This list may be out of date/)).toBeVisible();
  expect(screen.getByRole("dialog")).toHaveTextContent(SECRET);
});

it("keeps the secret dialog open when the session ends while it shows", async () => {
  serveAtlas();
  const user = userEvent.setup();
  const view = renderPage();
  await fillForm(user, "Deploy key");
  await submit(user);
  await screen.findByRole("dialog");

  vi.mocked(useAtlasProvider).mockReturnValue({ ...testAtlas(), isVerified: false, userExists: true, user: VERIFIED });
  view.rerender(
    <AppRouterContext.Provider value={router}>
      <ApiKeysPage />
    </AppRouterContext.Provider>,
  );

  expect(await screen.findByText("Your Kleros API keys")).toBeInTheDocument();
  expect(screen.getByRole("dialog")).toHaveTextContent(SECRET);
});

it("holds the secret in no React state or props once the dialog closes", async () => {
  serveAtlas();
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");
  await submit(user);
  expect(reactStrings().some((text) => text.includes(SECRET))).toBe(true);

  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Done" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(reactStrings().filter((text) => text.includes(SECRET.slice(0, 20)))).toEqual([]);
});

it("blames the scopes, not the name, when Atlas refuses a create with a 400 and the name follows Atlas's rule", async () => {
  serveAtlas({ createApiKey: () => refusal("HttpClientError", 400, "Bad Request Exception") });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");

  await submit(user);

  expect(await screen.findByText(/did not accept one of these scopes/)).toBeVisible();
  expect(screen.queryByText(/in the name/)).toBeNull();
  expect(screen.getByRole("textbox", { name: /key name/i })).not.toHaveAttribute("aria-invalid", "true");
});

it("shows the confirm-email step when Atlas refuses a create for an unconfirmed email", async () => {
  serveAtlas({ createApiKey: () => refusal("EmailVerificationRequiredError", 403) });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");

  await submit(user);

  expect(await screen.findByRole("link", { name: "Confirm your email" })).toBeVisible();
});

it("asks for a scope and sends nothing when none is picked", async () => {
  const { calls } = serveAtlas();
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key", []);

  await submit(user);

  expect(await screen.findByText("Pick at least one scope.")).toBeVisible();
  expect(calls).not.toContain("createApiKey");
});

it("sends one create for a double submit", async () => {
  const { calls } = serveAtlas();
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");
  const form = screen.getByRole("button", { name: "Create key" }).closest("form")!;

  act(() => {
    form.requestSubmit();
    form.requestSubmit();
  });

  await screen.findByRole("dialog");
  expect(calls.filter((field) => field === "createApiKey")).toHaveLength(1);
});

it("says so when the browser refuses to copy, and leaves the key on screen", async () => {
  serveAtlas();
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new DOMException("denied", "NotAllowedError"));
  renderPage();
  await fillForm(user, "Deploy key");
  await submit(user);
  const dialog = await screen.findByRole("dialog");

  await user.click(within(dialog).getByRole("button", { name: "Copy key" }));

  expect(await within(dialog).findByText(/blocked copying/)).toBeVisible();
  expect(dialog).toHaveTextContent(SECRET);
});

it("removes a key Atlas no longer finds, and announces it, instead of asking to try again", async () => {
  const { keys } = serveAtlas({ revokeApiKey: () => refusal("ApiKeyNotFoundError", 403, "API key 1 not found") });
  keys.push({
    id: 1,
    keyPrefix: "sk_kleros_AbCdEf",
    name: "Old key",
    scopes: [SCOPE.scope],
    createdAt: SESSION_NOW.toISOString(),
  });
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Revoke Old key" }));
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  keys.splice(0, 1);

  await user.click(screen.getByRole("button", { name: "Revoke key" }));

  expect(await screen.findByText("Old key was revoked.")).toBeVisible();
  await waitFor(() => expect(screen.queryByText("sk_kleros_AbCdEf…")).toBeNull());
  expect(screen.queryByText(/not revoked/)).toBeNull();
});

it("returns focus to Revoke when the confirmation is cancelled", async () => {
  const { keys } = serveAtlas();
  keys.push({
    id: 1,
    keyPrefix: "sk_kleros_AbCdEf",
    name: "Old key",
    scopes: [SCOPE.scope],
    createdAt: SESSION_NOW.toISOString(),
  });
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Revoke Old key" }));

  await user.click(screen.getByRole("button", { name: "Cancel" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "Revoke Old key" })).toHaveFocus());
});

it("offers Try again when the scope list fails, and enables Create key once it loads", async () => {
  let refused = true;
  serveAtlas({ selfGrantableScopes: () => (refused ? refusal("InternalServerError", 500) : undefined) });
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText(/Atlas could not answer/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Create key" })).toBeDisabled();
  refused = false;
  await user.click(screen.getByRole("button", { name: "Try again" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "Create key" })).toBeEnabled());
  expect(screen.queryByText(/Atlas could not answer/)).toBeNull();
});

it("shows the scope notice with Try again inside an open dialog when a refresh fails, and offers the scopes again after it", async () => {
  let refused = false;
  const { calls } = serveAtlas({
    selfGrantableScopes: () => (refused ? refusal("InternalServerError", 500) : undefined),
  });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");
  const dialog = screen.getByRole("dialog");

  refused = true;
  await act(async () => {
    window.dispatchEvent(new Event("visibilitychange"));
  });

  const notice = await within(dialog).findByRole("alert");
  expect(notice).toHaveTextContent(/Atlas could not answer/);
  expect(within(dialog).queryByRole("group", { name: /Scopes/ })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Create key" })).toBeDisabled();
  await submit(user);
  expect(within(dialog).queryByText("Pick at least one scope.")).toBeNull();
  expect(calls).not.toContain("createApiKey");

  refused = false;
  await user.click(within(notice).getByRole("button", { name: "Try again" }));
  expect(await within(dialog).findByLabelText(SCOPE.description)).toBeVisible();
  expect(within(dialog).queryByText(/Atlas could not answer/)).toBeNull();
  expect(within(dialog).queryByText("Pick at least one scope.")).toBeNull();
});

it("offers a scope Atlas adds, and a created key's dialog shows no upload command", async () => {
  const added = { scope: "disputes:create:newproduct", description: "Open disputes for a new product" };
  serveAtlas({ selfGrantableScopes: () => Response.json({ data: { selfGrantableScopes: [...SCOPES, added] } }) });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key", [added]);
  await submit(user);

  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText(SECRET)).toBeVisible();
  expect(within(dialog).queryByRole("region", { name: "Upload command" })).toBeNull();
  expect(dialog).not.toHaveTextContent(/curl/);
});

it("shows Atlas's reference for support when the list fails on Atlas's side", async () => {
  serveAtlas({
    apiKeys: () =>
      Response.json({
        data: null,
        errors: [
          {
            message: "Something unexpected happened",
            extensions: { code: "InternalServerError", timestamp: "2026-11-30T12:00:00.000Z" },
          },
        ],
      }),
  });
  renderPage();

  expect(await screen.findByText(/Atlas could not answer/)).toBeVisible();
  expect(screen.getByText(/InternalServerError · 2026-11-30T12:00:00.000Z/)).toBeVisible();
});

it("moves focus to the name and sends nothing when the name breaks Atlas's rule", async () => {
  const { calls } = serveAtlas();
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key!");

  await submit(user);

  expect(await screen.findByText(/Use only letters, digits/)).toBeVisible();
  expect(screen.getByRole("textbox", { name: /key name/i })).toHaveFocus();
  expect(calls).not.toContain("createApiKey");
});

it("shows Atlas's refusal instead of cached keys when a refresh is refused outright", async () => {
  let refused = false;
  const { keys } = serveAtlas({
    apiKeys: () => (refused ? refusal("RegistrationRequiredError", 403) : undefined),
  });
  keys.push({
    id: 1,
    keyPrefix: "sk_kleros_AbCdEf",
    name: "Old key",
    scopes: [SCOPE.scope],
    createdAt: SESSION_NOW.toISOString(),
  });
  const { client } = renderPage();
  expect(await screen.findByText("Old key")).toBeVisible();

  refused = true;
  await act(() => client.invalidateQueries({ queryKey: ["apiKeys"] }));

  expect(await screen.findByText("Add an email first")).toBeVisible();
  expect(screen.queryByText("Old key")).toBeNull();
});

it("says the create is unconfirmed and reloads the list when the request gets no answer", async () => {
  const { calls } = serveAtlas({
    createApiKey: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");
  const listLoadsBefore = calls.filter((field) => field === "apiKeys").length;

  await submit(user);

  expect(await screen.findByText(/could not confirm the key was created/)).toBeVisible();
  await waitFor(() => expect(calls.filter((field) => field === "apiKeys").length).toBeGreaterThan(listLoadsBefore));
});

it("closes the create step when the session ends", async () => {
  serveAtlas();
  const user = userEvent.setup();
  const view = renderPage();
  await user.click(await screen.findByRole("button", { name: "Create key" }));
  expect(screen.getByRole("dialog", { name: "Create an API key" })).toBeInTheDocument();

  vi.mocked(useAtlasProvider).mockReturnValue({ ...testAtlas(), isVerified: false, userExists: true, user: VERIFIED });
  view.rerender(
    <AppRouterContext.Provider value={router}>
      <ApiKeysPage />
    </AppRouterContext.Provider>,
  );

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create an API key" })).toBeNull());
});

const OLD_KEY = {
  id: 1,
  keyPrefix: "sk_kleros_AbCdEf",
  name: "Old key",
  scopes: [SCOPE.scope],
  createdAt: SESSION_NOW.toISOString(),
};

it("reports a refused create at once, without waiting for the list reload", async () => {
  let creates = 0;
  serveAtlas({
    createApiKey: () => {
      creates++;
      return refusal("InternalServerError", 500);
    },
    apiKeys: () => (creates > 0 ? (new Promise<Response>(() => {}) as unknown as Response) : undefined),
  });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");

  await submit(user);

  expect(await screen.findByText(/could not confirm the key was created/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Create key" })).toBeEnabled();
});

it("keeps cached keys, marked out of date, when a refresh gets no answer", async () => {
  let offline = false;
  const { keys } = serveAtlas({
    apiKeys: () => {
      if (offline) throw new TypeError("Failed to fetch");
      return undefined;
    },
  });
  keys.push(OLD_KEY);
  const { client } = renderPage();
  expect(await screen.findByText("Old key")).toBeVisible();

  offline = true;
  await act(() => client.invalidateQueries({ queryKey: ["apiKeys"] }));

  expect(await screen.findByText(/This list may be out of date/, {}, { timeout: 8000 })).toBeVisible();
  expect(screen.getByText("Old key")).toBeVisible();
}, 15_000);

it("calls a create answered by a gateway 502 unconfirmed", async () => {
  serveAtlas({ createApiKey: () => new Response("<html>Bad Gateway</html>", { status: 502 }) });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");

  await submit(user);

  expect(await screen.findByText(/could not confirm the key was created/)).toBeVisible();
});

it("sends a create while the browser reports offline, and says the outcome is unconfirmed", async () => {
  serveAtlas({
    createApiKey: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");
  onlineManager.setOnline(false);

  try {
    await submit(user);
    expect(await screen.findByText(/could not confirm the key was created/)).toBeVisible();
  } finally {
    onlineManager.setOnline(true);
  }
});

it("calls a revoke without an answer unconfirmed", async () => {
  const { keys } = serveAtlas({
    revokeApiKey: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  keys.push(OLD_KEY);
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Revoke Old key" }));

  await user.click(screen.getByRole("button", { name: "Revoke key" }));

  expect(await screen.findByText(/could not confirm the key was revoked/)).toBeVisible();
});

it("reports a refused revoke at once, without waiting for the list reload", async () => {
  let revokes = 0;
  const { keys } = serveAtlas({
    revokeApiKey: () => {
      revokes++;
      return refusal("InternalServerError", 500);
    },
    apiKeys: () => (revokes > 0 ? (new Promise<Response>(() => {}) as unknown as Response) : undefined),
  });
  keys.push(OLD_KEY);
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Revoke Old key" }));

  await user.click(screen.getByRole("button", { name: "Revoke key" }));

  expect(await screen.findByText(/could not confirm the key was revoked/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Revoke key" })).toBeEnabled();
});

it("sends a revoke while the browser reports offline, and says the outcome is unconfirmed", async () => {
  const { keys } = serveAtlas({
    revokeApiKey: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  keys.push(OLD_KEY);
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Revoke Old key" }));
  onlineManager.setOnline(false);

  try {
    await user.click(screen.getByRole("button", { name: "Revoke key" }));
    expect(await screen.findByText(/could not confirm the key was revoked/)).toBeVisible();
  } finally {
    onlineManager.setOnline(true);
  }
});

it("sends a second create after the first is refused", async () => {
  let creates = 0;
  const { calls } = serveAtlas({
    createApiKey: () => (++creates === 1 ? refusal("InternalServerError", 500) : undefined),
  });
  const user = userEvent.setup();
  renderPage();
  await fillForm(user, "Deploy key");
  await submit(user);
  await screen.findByText(/could not confirm the key was created/);

  await submit(user);

  expect(await screen.findByRole("dialog", { name: "Your new API key" })).toHaveTextContent(SECRET);
  expect(calls.filter((field) => field === "createApiKey")).toHaveLength(2);
});

it("shows both secrets, one after the other, when a create lands while another secret is showing", async () => {
  const FIRST = `sk_kleros_${"F1r".repeat(14)}x`;
  let releaseFirst: (response: Response) => void = () => {};
  let creates = 0;
  serveAtlas({
    createApiKey: () => {
      if (++creates > 1) return undefined;
      return new Promise<Response>((resolve) => (releaseFirst = resolve)) as unknown as Response;
    },
  });
  const user = userEvent.setup();
  const view = renderPage();
  const rerenderWith = (isVerified: boolean) => {
    vi.mocked(useAtlasProvider).mockReturnValue({ ...testAtlas(), isVerified, userExists: true, user: VERIFIED });
    view.rerender(
      <AppRouterContext.Provider value={router}>
        <ApiKeysPage />
      </AppRouterContext.Provider>,
    );
  };
  await fillForm(user, "First key");
  await submit(user);
  rerenderWith(false);
  rerenderWith(true);
  await fillForm(user, "Second key");
  await submit(user);
  const dialog = await screen.findByRole("dialog", { name: "Your new API key" });
  expect(dialog).toHaveTextContent(SECRET);

  const row = {
    id: 99,
    keyPrefix: FIRST.slice(0, 16),
    name: "First key",
    scopes: [SCOPE.scope],
    createdAt: SESSION_NOW.toISOString(),
  };
  await act(async () => releaseFirst(Response.json({ data: { createApiKey: { ...row, apiKey: FIRST } } })));
  expect(screen.getByRole("dialog", { name: "Your new API key" })).toHaveTextContent(SECRET);

  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }));

  expect(await screen.findByRole("dialog", { name: "Your new API key" })).toHaveTextContent(FIRST);
});
