import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithQuery } from "@/test/render";

import type { ApiKey } from "../../api/get-api-keys";
import { ApiKeyList } from "../ApiKeyList";

vi.mock("@/hooks/useAtlasSession", () => ({
  useAtlasSession: () => ({ address: "0x0000000000000000000000000000000000000001", token: "jwt", isSignedIn: true }),
}));

const key = (overrides: Partial<ApiKey>): ApiKey => ({
  id: 1,
  keyPrefix: "sk_kleros_abcdef",
  name: "Indexer",
  scopes: ["court-v2:evidence:create"],
  createdAt: "2026-12-01T10:00:00.000Z",
  ...overrides,
});

const refusal = (code: string, status: number) =>
  Response.json({ data: null, errors: [{ message: code, extensions: { code, equivalentHTTPStatusCode: status } }] });

/** Answers revokeApiKey with `answer`, and records the ids it was asked to revoke. */
function serveRevoke(answer: () => Response | Promise<Response>) {
  const revoked: number[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      revoked.push(JSON.parse(String(init?.body)).variables.id);
      return answer();
    }),
  );
  return revoked;
}

const revokeButtons = () => screen.getAllByRole("button", { name: /^Revoke / });

describe("ApiKeyList", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists keys newest first, and the higher id first when two share a time", () => {
    renderWithQuery(
      <ApiKeyList
        keys={[
          key({ id: 1, name: "Oldest", createdAt: "2026-11-01T10:00:00.000Z" }),
          key({ id: 2, name: "Same time low id", createdAt: "2026-12-01T10:00:00.000Z" }),
          key({ id: 3, name: "Same time high id", createdAt: "2026-12-01T10:00:00.000Z" }),
          key({ id: 4, name: "Newest", createdAt: "2026-12-02T10:00:00.000Z" }),
        ]}
        descriptions={[]}
      />,
    );

    expect(revokeButtons().map((button) => button.getAttribute("aria-label"))).toEqual([
      "Revoke Newest",
      "Revoke Same time high id",
      "Revoke Same time low id",
      "Revoke Oldest",
    ]);
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("names a key without a name as Unnamed key, through the revoke", async () => {
    const user = userEvent.setup();
    const revoked = serveRevoke(() => Response.json({ data: { revokeApiKey: true } }));
    renderWithQuery(<ApiKeyList keys={[key({ id: 9, name: "" })]} descriptions={[]} />);

    expect(screen.getByText("Unnamed key")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revoke unnamed key" }));
    const dialog = await screen.findByRole("dialog", { name: "Revoke unnamed key" });
    expect(within(dialog).getByRole("heading", { name: "Revoke unnamed key?" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Revoke key" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Unnamed key was revoked.");
    expect(revoked).toEqual([9]);
  });

  it("closes on Cancel and on Escape without revoking", async () => {
    const user = userEvent.setup();
    const revoked = serveRevoke(() => Response.json({ data: { revokeApiKey: true } }));
    renderWithQuery(<ApiKeyList keys={[key({})]} descriptions={[]} />);

    await user.click(screen.getByRole("button", { name: "Revoke Indexer" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Revoke Indexer" }));
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(revoked).toEqual([]);
  });

  it("stays open and disabled while the revoke is pending", async () => {
    const user = userEvent.setup();
    serveRevoke(() => new Promise<Response>(() => {}));
    renderWithQuery(<ApiKeyList keys={[key({})]} descriptions={[]} />);

    await user.click(screen.getByRole("button", { name: "Revoke Indexer" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Revoke key" }));

    expect(await within(dialog).findByRole("button", { name: "Revoking…" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it.each([
    ["ExpiredTokenError", 401, "Your session ended. Sign in again; the key was not revoked."],
    ["InternalServerError", 500, "We could not confirm the key was revoked. If it is still listed, try again."],
    ["RegistrationRequiredError", 403, "The key was not revoked. Try again."],
  ])("says why a %s refusal left the key in place", async (code, status, message) => {
    const user = userEvent.setup();
    serveRevoke(() => refusal(code, status));
    renderWithQuery(<ApiKeyList keys={[key({})]} descriptions={[]} />);

    await user.click(screen.getByRole("button", { name: "Revoke Indexer" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Revoke key" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
  });

  it("A4: a pill shows Atlas's description for a known scope and the id for one the answer lacks", () => {
    renderWithQuery(
      <ApiKeyList
        keys={[key({ scopes: ["court-v2:evidence:create", "pohv2"] })]}
        descriptions={[
          { scope: "court-v2:evidence:create", description: "Upload files to the CourtV2 bucket" },
          { scope: "curate:evidence:create", description: "Upload files to the Curate bucket" },
        ]}
      />,
    );

    const pills = within(screen.getByRole("list", { name: "Scopes" })).getAllByRole("listitem");
    expect(pills.map((pill) => pill.textContent)).toEqual(["Upload files to the CourtV2 bucket", "pohv2"]);
  });
});
