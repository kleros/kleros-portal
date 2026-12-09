import { createElement } from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ApiKey } from "../api/get-api-keys";
import { SecretStep } from "../components/SecretStep";

const SECRET = "sk_kleros_nocommand_test_value";

const stepFor = (scopes: string[]) => {
  const apiKey: ApiKey = {
    id: 1,
    keyPrefix: SECRET.slice(0, 16),
    name: "Deploy server",
    scopes,
    createdAt: "2026-12-01T00:00:00.000Z",
  };
  const view = render(createElement(SecretStep, { apiKey, secret: SECRET, onClose: () => {} }));
  return view.container.textContent ?? "";
};

const expectNoCommand = (scopes: string[]) => {
  const text = stepFor(scopes);

  expect(screen.queryByRole("region", { name: "Upload command" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Copy command" })).toBeNull();
  expect(text).not.toMatch(/curl|KLEROS_API_KEY|-F /);
  expect(screen.getByRole("button", { name: "Copy key" })).toBeInTheDocument();
};

describe("the secret step offers no upload command", () => {
  it("for a key with one upload scope", () => expectNoCommand(["ipfs:upload:courtv2"]));
  it("for a key with a scope no product owns", () => expectNoCommand(["release:publish:alpha"]));
  it("for a key with no scope", () => expectNoCommand([]));
});
