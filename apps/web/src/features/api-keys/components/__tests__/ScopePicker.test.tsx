import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ScopePicker } from "../ScopePicker";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const labelled = (label: string) => new RegExp(escape(label));

const releaseScopes = [
  { scope: "release:publish:alpha", description: "Ship to testers" },
  { scope: "release:publish:beta", description: "Ship to early users" },
];
const archiveScopes = [{ scope: "archive:read:logs", description: "Download old logs" }];

describe("ScopePicker, given a list", () => {
  it.each([
    ["the release list", releaseScopes, archiveScopes],
    ["the archive list", archiveScopes, releaseScopes],
  ])("offers each scope of %s and nothing from the other", (_name, given, other) => {
    render(<ScopePicker scopes={given} value={[]} onChange={() => {}} />);

    for (const entry of given) expect(screen.getByLabelText(labelled(entry.description)), entry.scope).toBeEnabled();
    for (const entry of other) expect(screen.queryByText(labelled(entry.description)), entry.scope).toBeNull();
  });

  it("labels a scope with its description, and with its id when the description is empty", () => {
    render(
      <ScopePicker scopes={[{ scope: "release:publish:alpha", description: "" }]} value={[]} onChange={() => {}} />,
    );

    expect(screen.getByLabelText("release:publish:alpha")).toBeEnabled();
  });

  it("groups scopes by product, headed by the product name", () => {
    render(
      <ScopePicker
        scopes={[
          { scope: "court-v2:evidence:create", description: "One" },
          { scope: "court-v2:policy:create", description: "Two" },
          { scope: "token-list:token-logo:create", description: "Three" },
        ]}
        value={[]}
        onChange={() => {}}
      />,
    );

    expect(screen.getByLabelText("Court V2")).toBeInTheDocument();
    expect(screen.getByText("0 of 2")).toBeInTheDocument();
    expect(screen.getByText("Token List")).toBeInTheDocument();
    expect(screen.getByText("0 of 1")).toBeInTheDocument();
  });

  it("offers nothing for an empty list", () => {
    render(<ScopePicker scopes={[]} value={[]} onChange={() => {}} />);

    expect(screen.queryAllByRole("checkbox")).toEqual([]);
  });

  it("adds a scope to the value when its box is ticked", async () => {
    const onChange = vi.fn();
    render(<ScopePicker scopes={releaseScopes} value={["archive:read:logs"]} onChange={onChange} />);

    await userEvent.setup().click(screen.getByLabelText("Ship to testers"));

    expect(onChange).toHaveBeenCalledWith(["archive:read:logs", "release:publish:alpha"]);
  });

  it("selects every scope of a group from its heading, and keeps the rest of the value", async () => {
    const onChange = vi.fn();
    render(<ScopePicker scopes={releaseScopes} value={["archive:read:logs"]} onChange={onChange} />);

    await userEvent.setup().click(screen.getByLabelText("Release"));

    expect(onChange).toHaveBeenCalledWith(["archive:read:logs", "release:publish:alpha", "release:publish:beta"]);
  });
});
