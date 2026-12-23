import { useAtlasProvider } from "@kleros/kleros-app";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SessionContext } from "@/components/providers/SessionContext";

import { testAtlas } from "@/test/atlas";
import { ADDRESS, signToken } from "@/test/jwt";
import { renderWithQuery } from "@/test/render";

import { AgentSignIn } from "../AgentSignIn";

const wallet = vi.hoisted(() => ({ address: undefined as string | undefined }));
vi.mock("wagmi", () => ({ useAccount: () => ({ address: wallet.address }) }));
vi.mock("@reown/appkit/react", () => ({ useAppKit: () => ({ open: vi.fn() }) }));
vi.mock("@kleros/kleros-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@kleros/kleros-app")>()),
  useAtlasProvider: vi.fn(),
}));

const REDIRECT_URL = "https://descope.test/flow/resume";
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
const stored = () => window.sessionStorage.getItem("authToken");
const store = (token: string) => window.sessionStorage.setItem("authToken", JSON.stringify(token));

let atlas: ReturnType<typeof testAtlas>;
let signed: string;
let assign: ReturnType<typeof vi.fn>;
let signOutOfAtlas: ReturnType<typeof vi.fn<() => void>>;

beforeEach(async () => {
  window.sessionStorage.clear();
  wallet.address = ADDRESS;
  signed = await signToken({ sub: ADDRESS, exp: inOneHour(), fresh: true });
  atlas = testAtlas();
  atlas.authoriseUser.mockImplementation(async () => store(signed));
  vi.mocked(useAtlasProvider).mockReturnValue(atlas);
  assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  signOutOfAtlas = vi.fn(() => window.sessionStorage.removeItem("authToken"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderAgentSignIn = () =>
  renderWithQuery(
    <SessionContext.Provider value={{ signOut: vi.fn(), signOutOfAtlas }}>
      <AgentSignIn externalAuthReqId="req123" />
    </SessionContext.Provider>,
  );

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { status })),
  );

it("signs the tab out of Atlas on arrival and asks for a new signature even though Atlas still says verified", async () => {
  store(await signToken({ sub: ADDRESS, exp: inOneHour() }));
  atlas.isVerified = true;

  renderAgentSignIn();

  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
  expect(signOutOfAtlas).toHaveBeenCalledOnce();
  expect(stored()).toBeNull();
});

it("leaves the tab's Atlas session alone on arrival when none is stored", () => {
  renderAgentSignIn();

  expect(signOutOfAtlas).not.toHaveBeenCalled();
});

it("hands only the new token and the request id to the route and drops the token from storage as the tab leaves", async () => {
  answer(200, { redirectUrl: REDIRECT_URL });
  renderAgentSignIn();

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("heading", { name: "Continue to your AI client" })).toBeVisible();
  expect(screen.getByText(ADDRESS)).toBeVisible();
  expect(stored()).toBe(JSON.stringify(signed));

  let storedAsTheTabLeaves: string | null | undefined;
  assign.mockImplementation(() => (storedAsTheTabLeaves = stored()));
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));

  await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith(REDIRECT_URL));
  expect(storedAsTheTabLeaves).toBeNull();
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe("/api/oauth/login");
  expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${signed}`);
  expect(JSON.parse(String(init?.body))).toEqual({ externalAuthReqId: "req123" });
  expect(screen.getByRole("button", { name: "Handing over…" })).toBeDisabled();
});

it("returns to the sign step with the route's message and does not navigate when the route refuses", async () => {
  answer(502, { error: { code: "descope_failed", message: "Start again from your AI client." } });
  renderAgentSignIn();

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await userEvent.click(await screen.findByRole("button", { name: "Continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Start again from your AI client.");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(assign).not.toHaveBeenCalled();
  expect(signOutOfAtlas).not.toHaveBeenCalled();
});

it("says so and stays on the sign step when signing leaves no token for the connected wallet", async () => {
  atlas.authoriseUser.mockImplementation(async () => store(await signToken({ sub: "0x1", exp: inOneHour() })));
  renderAgentSignIn();

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The sign-in did not finish for the connected wallet. Sign in again.",
  );
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
});

it("says so when the wallet sign-in resolves without storing a token", async () => {
  atlas.authoriseUser.mockResolvedValue(undefined);
  renderAgentSignIn();

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The sign-in did not finish for the connected wallet. Sign in again.",
  );
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
});

const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace"] as const;

const spyOnConsole = () => CONSOLE_METHODS.map((method) => vi.spyOn(console, method).mockImplementation(() => {}));

const printed = (spies: ReturnType<typeof spyOnConsole>) =>
  spies
    .flatMap((spy) => spy.mock.calls.flat())
    .map((arg) => (arg instanceof Error ? `${arg.message} ${arg.stack}` : `${String(arg)} ${safeJson(arg)}`))
    .join("\n");

const safeJson = (value: unknown) => {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
};

const fetchThatHangsUntilAborted = () =>
  vi.fn<typeof globalThis.fetch>(
    (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
  );

it("A3 leaving the page while the route call is pending aborts that call without printing the token", async () => {
  const pending = fetchThatHangsUntilAborted();
  vi.stubGlobal("fetch", pending);
  const consoleSpies = spyOnConsole();
  const { unmount } = renderAgentSignIn();

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
  await waitFor(() => expect(pending).toHaveBeenCalledOnce());
  const signal = pending.mock.calls[0]![1]?.signal;
  expect(signal).toBeInstanceOf(AbortSignal);
  expect(signal?.aborted).toBe(false);

  unmount();

  expect(signal?.aborted).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(printed(consoleSpies)).not.toContain(signed);
});
