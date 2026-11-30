import { GraphQLError } from "graphql";
import { ClientError } from "graphql-request";
import { describe, expect, it } from "vitest";

import { classifyApiKeyError, retryUnanswered } from "../errors";

const refusal = (message: string, extensions: Record<string, unknown>, status = 200) =>
  new ClientError(
    { status, headers: new Headers(), body: "", errors: [new GraphQLError(message, { extensions })] },
    { query: "" },
  );

describe("classifyApiKeyError", () => {
  it.each([
    ["Registration is required before managing API keys", "RegistrationRequiredError", 403, "registration"],
    ["A verified email is required before creating API keys", "EmailVerificationRequiredError", 403, "verification"],
    ["Scopes cannot be self-granted: x", "ScopeNotSelfGrantableError", 403, "scope"],
    ["Scopes not held by the account's roles: x", "ScopeAboveOwnerRolesError", 403, "scope"],
    ["Expired Token", "ExpiredTokenError", 401, "session"],
    ["Bad Request Exception", "HttpClientError", 400, "name"],
    ["Internal Server Error", "InternalServerError", 500, "unknown"],
  ])("reads %s as %s's next step", (message, code, equivalentHTTPStatusCode, expected) => {
    expect(classifyApiKeyError(refusal(message, { code, equivalentHTTPStatusCode }))).toBe(expected);
  });

  it("reads a schema without API keys as unsupported", () => {
    const error = refusal('Cannot query field "apiKeys" on type "Query".', { code: "GRAPHQL_VALIDATION_FAILED" }, 400);

    expect(classifyApiKeyError(error)).toBe("unsupported");
  });

  it("reads a failure with no answer as unknown, and retries it", () => {
    const error = new TypeError("Failed to fetch");

    expect(classifyApiKeyError(error)).toBe("unknown");
    expect(retryUnanswered(0, error)).toBe(true);
  });

  it("does not retry a refusal", () => {
    expect(retryUnanswered(0, refusal("Expired Token", { code: "ExpiredTokenError" }))).toBe(false);
  });
});
