import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SCOPES } from "@/features/api-keys/scopes";

import { ScopePicker } from "../ScopePicker";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const labelled = (label: string) => new RegExp(escape(label));

/** The enabled controls labelled with `label`; a disabled control is not on offer. */
const offered = (label: string) =>
  screen.queryAllByLabelText(labelled(label)).filter((control) => !control.hasAttribute("disabled"));

// Two lists that share no scope with each other or with Atlas's catalog, so only the list given can explain what renders.
const releaseScopes = [
  { id: "release:publish:alpha", label: "Publish alpha builds", description: "Ship to testers", selfGrantable: true },
  { id: "release:publish:beta", label: "Publish beta builds", description: "Ship to early users", selfGrantable: true },
  {
    id: "release:publish:stable",
    label: "Publish stable builds",
    description: "Ship to everyone",
    selfGrantable: false,
  },
];
const archiveScopes = [
  { id: "archive:read:logs", label: "Read archived logs", description: "Download old logs", selfGrantable: true },
];

describe("ScopePicker, given a list (A4)", () => {
  it.each([
    ["the release list", releaseScopes, archiveScopes],
    ["the archive list", archiveScopes, releaseScopes],
  ])("A4: offers each self-grantable scope of %s and nothing from the other", (_name, given, other) => {
    render(<ScopePicker scopes={given} value={[]} onChange={() => {}} />);

    for (const scope of given.filter((entry) => entry.selfGrantable)) {
      expect(offered(scope.label), scope.label).not.toEqual([]);
    }
    for (const scope of other) {
      expect(screen.queryByText(labelled(scope.label)), scope.label).toBeNull();
    }
  });

  it("A4: does not offer a scope that is not self-grantable", () => {
    render(<ScopePicker scopes={releaseScopes} value={[]} onChange={() => {}} />);

    expect(offered("Publish stable builds")).toEqual([]);
  });

  it("A4: offers a scope the list marks self-grantable, whatever its id", () => {
    const flipped = [
      { id: "ipfs:upload:pohv2", label: "Upload humanity files", description: "Granted here", selfGrantable: true },
    ];

    render(<ScopePicker scopes={flipped} value={[]} onChange={() => {}} />);

    expect(offered("Upload humanity files")).not.toEqual([]);
  });
});

describe("ScopePicker, given the scope module's list (A4)", () => {
  it.each(["ipfs:upload:pohv2", "ipfs:upload:test", "throttle:bypass:ipfs"])("A4: does not offer %s", (id) => {
    const scope = SCOPES.find((entry) => entry.id === id);
    expect(scope, `${id} is in the list copied from Atlas`).toBeDefined();

    render(<ScopePicker scopes={SCOPES} value={[]} onChange={() => {}} />);

    expect(offered(scope!.label)).toEqual([]);
  });

  it("A4: offers every self-grantable scope", () => {
    render(<ScopePicker scopes={SCOPES} value={[]} onChange={() => {}} />);

    const grantable = SCOPES.filter((entry) => entry.selfGrantable);
    expect(grantable).not.toEqual([]);
    for (const scope of grantable) {
      expect(offered(scope.label), scope.id).not.toEqual([]);
    }
  });
});
