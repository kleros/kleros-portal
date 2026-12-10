import { GraphQLError } from "graphql";
import { ClientError } from "graphql-request";
import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { atlasErrorReference, classifyApiKeyError, NAME_RULE, retryUnanswered } from "../errors";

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
    ["No token provided", "NoTokenProvidedError", 401, "session"],
    ["Invalid token", "InvalidTokenError", 401, "session"],
    ["Bad Request Exception", "HttpClientError", 400, "invalid-input"],
    ["API key 1 not found", "ApiKeyNotFoundError", 403, "gone"],
    [
      "Something unexpected happened. Please note the timestamp and contact support",
      "InternalServerError",
      500,
      "server",
    ],
  ])("reads %s as %s's next step", (message, code, equivalentHTTPStatusCode, expected) => {
    expect(classifyApiKeyError(refusal(message, { code, equivalentHTTPStatusCode }))).toBe(expected);
  });

  it("reads a schema without API keys as unsupported", () => {
    const error = refusal('Cannot query field "apiKeys" on type "Query".', { code: "GRAPHQL_VALIDATION_FAILED" }, 400);

    expect(classifyApiKeyError(error)).toBe("unsupported");
  });

  it("reads a schema without the create input type as unsupported", () => {
    const error = refusal('Unknown type "CreateApiKeyInput".', { code: "GRAPHQL_VALIDATION_FAILED" }, 400);

    expect(classifyApiKeyError(error)).toBe("unsupported");
  });

  it("reads a renamed field on an Atlas that has API keys as a server problem, not unsupported", () => {
    const error = refusal(
      'Cannot query field "keyPrefix" on type "ApiKeyDto".',
      { code: "GRAPHQL_VALIDATION_FAILED" },
      400,
    );

    expect(classifyApiKeyError(error)).toBe("server");
  });

  it("reads a non-GraphQL answer, such as a gateway 502, as a problem on Atlas's side", () => {
    const error = new ClientError(
      { status: 502, headers: new Headers(), body: "<html>Bad Gateway</html>" },
      { query: "" },
    );

    expect(classifyApiKeyError(error)).toBe("server");
  });

  it("reads a failure with no answer as offline, and retries it", () => {
    const error = new TypeError("Failed to fetch");

    expect(classifyApiKeyError(error)).toBe("offline");
    expect(retryUnanswered(0, error)).toBe(true);
    expect(retryUnanswered(1, error)).toBe(true);
    expect(retryUnanswered(2, error)).toBe(false);
  });

  it("reads an answer that fails the parse as a problem on Atlas's side, and does not retry it", () => {
    let thrown: unknown;
    try {
      v.parse(v.object({ scope: v.string() }), null);
    } catch (error) {
      thrown = error;
    }

    expect(v.isValiError(thrown)).toBe(true);
    expect(classifyApiKeyError(thrown)).toBe("server");
    expect(retryUnanswered(0, thrown)).toBe(false);
  });

  it("does not retry a refusal", () => {
    expect(retryUnanswered(0, refusal("Expired Token", { code: "ExpiredTokenError" }))).toBe(false);
  });
});

describe("atlasErrorReference", () => {
  it("gives Atlas's code and timestamp", () => {
    const error = refusal("Something unexpected happened", {
      code: "InternalServerError",
      timestamp: "2026-11-30T12:00:00.000Z",
    });

    expect(atlasErrorReference(error)).toBe("InternalServerError · 2026-11-30T12:00:00.000Z");
  });

  it("gives nothing for a failure with no answer", () => {
    expect(atlasErrorReference(new TypeError("Failed to fetch"))).toBeUndefined();
  });
});

describe("NAME_RULE", () => {
  it.each(["Deploy key_1.0-b", "Clé ünïcode 42", ""])("accepts %j", (name) => {
    expect(NAME_RULE.test(name)).toBe(true);
  });

  it.each(["Deploy key!", "a/b", "tab\there"])("refuses %j", (name) => {
    expect(NAME_RULE.test(name)).toBe(false);
  });
});
