import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ApiKey } from "../../api/get-api-keys";
import { SecretStep } from "../SecretStep";

const SECRET = "sk_kleros_secretstep_test_value";

const key = (overrides: Partial<ApiKey> = {}): ApiKey => ({
  id: 7,
  keyPrefix: SECRET.slice(0, 16),
  name: "Deploy server",
  scopes: ["ipfs:upload:courtv2"],
  createdAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

describe("SecretStep", () => {
  it("copies the secret and says so on the button and to screen readers", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<SecretStep apiKey={key()} secret={SECRET} onClose={() => {}} />);

    await user.click(screen.getByRole("button", { name: "Copy key" }));

    expect(writeText).toHaveBeenCalledWith(SECRET);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(screen.getByText("Copy key: copied")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy command" })).toBeInTheDocument();
  });

  it("labels a key with an empty name as Unnamed key", () => {
    render(<SecretStep apiKey={key({ name: "" })} secret={SECRET} onClose={() => {}} />);

    expect(screen.getByText("Unnamed key")).toBeInTheDocument();
  });

  it("writes placeholders into the command when no scope has upload fields", () => {
    render(<SecretStep apiKey={key({ scopes: ["release:publish:alpha"] })} secret={SECRET} onClose={() => {}} />);

    const command = screen.getByRole("region", { name: "Upload command" }).textContent ?? "";
    expect(command).toContain("-F product=<product> -F role=<role>");
    expect(command).toContain('-F "file=@./<file>;type=<type>"');
    expect(command).not.toContain(SECRET);
  });
});
