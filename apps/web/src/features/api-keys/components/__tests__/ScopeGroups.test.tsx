import { useState } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SCOPES } from "@/test/scopes";

import { ScopePicker } from "../ScopePicker";

const offered = SCOPES.filter((scope) => scope.scope.startsWith("court-v2:"));

function Picker({ initial = [] as string[], onValue = (_: string[]) => {} }) {
  const [value, setValue] = useState(initial);
  return (
    <ScopePicker
      scopes={offered}
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue(next);
      }}
    />
  );
}

describe("ScopePicker groups", () => {
  it("selects every scope of the group at once, and clears them all", async () => {
    const user = userEvent.setup();
    let latest: string[] = [];
    render(<Picker onValue={(next) => (latest = next)} />);

    await user.click(screen.getByLabelText("Court V2"));

    expect([...latest].sort()).toEqual(offered.map((scope) => scope.scope).sort());
    for (const scope of offered) expect(screen.getByLabelText(scope.description)).toBeChecked();
    expect(screen.getByText(`${offered.length} of ${offered.length}`)).toBeInTheDocument();

    await user.click(screen.getByLabelText("Court V2"));

    expect(latest).toEqual([]);
  });

  it("marks the group as partly selected when some of its scopes are", () => {
    render(<Picker initial={[offered[0]!.scope]} />);

    expect(screen.getByLabelText("Court V2")).toBePartiallyChecked();
    expect(screen.getByText(`1 of ${offered.length}`)).toBeInTheDocument();
  });

  it("selecting the group keeps scopes chosen in other groups", async () => {
    const user = userEvent.setup();
    let latest: string[] = [];
    render(<Picker initial={["other:scope:x"]} onValue={(next) => (latest = next)} />);

    await user.click(screen.getByLabelText("Court V2"));

    expect(latest).toContain("other:scope:x");
  });

  it("clearing the group keeps scopes chosen in other groups", async () => {
    const user = userEvent.setup();
    let latest: string[] = [];
    render(
      <Picker
        initial={["other:scope:x", ...offered.map((scope) => scope.scope)]}
        onValue={(next) => (latest = next)}
      />,
    );

    await user.click(screen.getByLabelText("Court V2"));

    expect(latest).toEqual(["other:scope:x"]);
  });

  it("hides and shows the group's scopes", async () => {
    const user = userEvent.setup();
    render(<Picker />);

    await user.click(screen.getByRole("button", { name: "Hide Court V2" }));

    expect(screen.getByLabelText(offered[0]!.description)).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Show Court V2" })).toHaveAttribute("aria-expanded", "false");
  });
});

describe("ScopePicker group toggle", () => {
  it("names the group as its heading reads, with no select-all box for a one-scope group", async () => {
    const user = userEvent.setup();
    const single = SCOPES.filter((scope) => scope.scope.startsWith("reality:")).slice(0, 1);
    render(<ScopePicker scopes={single} value={[]} onChange={() => {}} />);

    expect(screen.queryByRole("checkbox", { name: "Reality" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide Reality" }));

    expect(screen.getByRole("button", { name: "Show Reality" })).toBeInTheDocument();
  });
});
