import { useAtlasProvider } from "@kleros/kleros-app";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

beforeEach(async () => {
  window.sessionStorage.clear();
  wallet.address = ADDRESS;
  signed = await signToken({ sub: ADDRESS, exp: inOneHour(), fresh: true });
  atlas = testAtlas();
  atlas.authoriseUser.mockImplementation(async () => store(signed));
  vi.mocked(useAtlasProvider).mockReturnValue(atlas);
  assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { status })),
  );

it("clears a stored session on arrival and asks for a new signature even though Atlas still says verified", async () => {
  store(await signToken({ sub: ADDRESS, exp: inOneHour() }));
  atlas.isVerified = true;

  renderWithQuery(<AgentSignIn externalAuthReqId="req123" />);

  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
  expect(stored()).toBeNull();
});

it("takes the new token out of storage once signed and hands only it and the request id to the route", async () => {
  answer(200, { redirectUrl: REDIRECT_URL });
  renderWithQuery(<AgentSignIn externalAuthReqId="req123" />);

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("heading", { name: "Continue to your AI client" })).toBeVisible();
  expect(screen.getByText(ADDRESS)).toBeVisible();
  expect(stored()).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Continue" }));

  await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith(REDIRECT_URL));
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe("/api/oauth/login");
  expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${signed}`);
  expect(JSON.parse(String(init?.body))).toEqual({ externalAuthReqId: "req123" });
  expect(screen.getByRole("button", { name: "Handing over…" })).toBeDisabled();
});

it("returns to the sign step with the route's message and does not navigate when the route refuses", async () => {
  answer(502, { error: { code: "descope_failed", message: "Start again from your AI client." } });
  renderWithQuery(<AgentSignIn externalAuthReqId="req123" />);

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await userEvent.click(await screen.findByRole("button", { name: "Continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Start again from your AI client.");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(assign).not.toHaveBeenCalled();
});

it("says so and stays on the sign step when signing leaves no token for the connected wallet", async () => {
  atlas.authoriseUser.mockImplementation(async () => store(await signToken({ sub: "0x1", exp: inOneHour() })));
  renderWithQuery(<AgentSignIn externalAuthReqId="req123" />);

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The sign-in did not finish for the connected wallet. Sign in again.",
  );
  expect(stored()).toBeNull();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
});

it("says so when the wallet sign-in resolves without storing a token", async () => {
  atlas.authoriseUser.mockResolvedValue(undefined);
  renderWithQuery(<AgentSignIn externalAuthReqId="req123" />);

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The sign-in did not finish for the connected wallet. Sign in again.",
  );
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
});
