import { useState } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SCOPES } from "@/features/api-keys/scopes";

import { ScopePicker } from "../ScopePicker";

const offered = SCOPES.filter((scope) => scope.selfGrantable);

function Picker({ initial = [] as string[], onValue = (_: string[]) => {} }) {
  const [value, setValue] = useState(initial);
  return (
    <ScopePicker
      scopes={SCOPES}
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

    await user.click(screen.getByLabelText("All uploads"));

    expect([...latest].sort()).toEqual(offered.map((scope) => scope.id).sort());
    for (const scope of offered) expect(screen.getByLabelText(scope.label)).toBeChecked();
    expect(screen.getByText(`${offered.length} of ${offered.length}`)).toBeInTheDocument();

    await user.click(screen.getByLabelText("All uploads"));

    expect(latest).toEqual([]);
  });

  it("marks the group as partly selected when some of its scopes are", () => {
    render(<Picker initial={[offered[0]!.id]} />);

    expect(screen.getByLabelText("All uploads")).toBePartiallyChecked();
    expect(screen.getByText(`1 of ${offered.length}`)).toBeInTheDocument();
  });

  it("selecting the group keeps scopes chosen in other groups", async () => {
    const user = userEvent.setup();
    let latest: string[] = [];
    render(<Picker initial={["other:scope:x"]} onValue={(next) => (latest = next)} />);

    await user.click(screen.getByLabelText("All uploads"));

    expect(latest).toContain("other:scope:x");
  });

  it("clearing the group keeps scopes chosen in other groups", async () => {
    const user = userEvent.setup();
    let latest: string[] = [];
    render(
      <Picker initial={["other:scope:x", ...offered.map((scope) => scope.id)]} onValue={(next) => (latest = next)} />,
    );

    await user.click(screen.getByLabelText("All uploads"));

    expect(latest).toEqual(["other:scope:x"]);
  });

  it("hides and shows the group's scopes", async () => {
    const user = userEvent.setup();
    render(<Picker />);

    await user.click(screen.getByRole("button", { name: "Hide uploads" }));

    expect(screen.getByLabelText(offered[0]!.label)).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Show uploads" })).toHaveAttribute("aria-expanded", "false");
  });
});
