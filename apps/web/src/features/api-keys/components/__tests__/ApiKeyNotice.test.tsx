import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SessionContext } from "@/components/providers/SessionContext";

import type { ListProblem } from "../../api/get-api-keys";
import { ApiKeyNotice } from "../ApiKeyNotice";

const COPY: Array<[ListProblem, string, string]> = [
  ["registration", "Add an email first", "API keys belong to a Kleros account, and an account starts with your email."],
  [
    "verification",
    "Confirm your email first",
    "Keys can't be created, and existing keys don't work, until you open the link we emailed you. You can send a new one from your email settings.",
  ],
  [
    "unsupported",
    "API keys are not available yet",
    "Check back soon: this page starts working as soon as they are switched on.",
  ],
  ["session", "Your session ended", "Sign in again to manage your keys. Nothing was changed."],
  ["server", "Your keys did not load", "Atlas could not answer. Nothing was changed. Try again in a minute."],
  ["offline", "Your keys did not load", "Check your connection. Nothing was changed."],
];

const renderNotice = (problem: ListProblem, retry?: () => void, signOut?: () => void) =>
  render(
    <SessionContext.Provider value={signOut ? { signOut, signOutOfAtlas: vi.fn() } : null}>
      <ApiKeyNotice problem={problem} retry={retry} />
    </SessionContext.Provider>,
  );

describe("ApiKeyNotice", () => {
  it.each(COPY)("says why for %s", (problem, title, body) => {
    renderNotice(problem);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent(body);
  });

  it.each([
    ["registration", "Add your email"],
    ["verification", "Confirm your email"],
  ] as const)("links %s to the email settings", (problem, link) => {
    renderNotice(problem);

    expect(screen.getByRole("link", { name: link })).toBeInTheDocument();
  });

  it.each(["server", "offline"] as const)("offers Try again for %s and calls retry", async (problem) => {
    const user = userEvent.setup();
    const retry = vi.fn();
    renderNotice(problem, retry);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(retry).toHaveBeenCalledOnce();
  });

  it.each(["registration", "verification", "unsupported", "session"] as const)(
    "offers no Try again for %s, even with a retry",
    (problem) => {
      renderNotice(problem, vi.fn());

      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    },
  );

  it("offers Try again only when there is a retry", () => {
    renderNotice("server");

    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("offers Sign in again for an ended session and signs out", async () => {
    const user = userEvent.setup();
    const signOut = vi.fn();
    renderNotice("session", undefined, signOut);

    await user.click(screen.getByRole("button", { name: "Sign in again" }));

    expect(signOut).toHaveBeenCalledOnce();
  });

  it("offers Sign in again only for an ended session, and only with a sign-out", () => {
    const { unmount } = renderNotice("server", vi.fn(), vi.fn());
    expect(screen.queryByRole("button", { name: "Sign in again" })).not.toBeInTheDocument();
    unmount();

    renderNotice("session");
    expect(screen.queryByRole("button", { name: "Sign in again" })).not.toBeInTheDocument();
  });
});
