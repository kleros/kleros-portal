import * as v from "valibot";

/** What went wrong with an API key request, by the next step it asks of the user. */
export type ApiKeyProblem =
  | "registration"
  | "verification"
  | "scope"
  | "invalid-input"
  | "gone"
  | "unsupported"
  | "session"
  | "server"
  | "offline";

type AtlasError = {
  message?: string;
  extensions?: { code?: string; equivalentHTTPStatusCode?: number; timestamp?: string };
};

const BY_CODE: Record<string, ApiKeyProblem> = {
  RegistrationRequiredError: "registration",
  EmailVerificationRequiredError: "verification",
  ScopeNotSelfGrantableError: "scope",
  ScopeAboveOwnerRolesError: "scope",
  ApiKeyNotFoundError: "gone",
  NoTokenProvidedError: "session",
  InvalidTokenError: "session",
  ExpiredTokenError: "session",
};

/** Atlas's own name rule for keys (Atlas d7cbe633, create-api-key.input.ts). */
export const NAME_RULE = /^[\p{L}\p{N} ._-]*$/u;

/** The API key fields and types this page sends; an Atlas without API keys refuses the document over one of them. */
const API_KEY_SCHEMA = /"(apiKeys|createApiKey|revokeApiKey|CreateApiKeyInput)"/;

type Answered = { response?: { status?: number; errors?: AtlasError[] } } | null;

const firstError = (error: unknown): AtlasError | undefined => (error as Answered)?.response?.errors?.[0];

/** graphql-request attaches the HTTP response to every failure that got one, GraphQL body or not. */
const gotAnswer = (error: unknown) => typeof (error as Answered)?.response?.status === "number";

/** Atlas answers create with a bare 400 for any input its validator refuses, name and scopes alike. */
export function classifyApiKeyError(error: unknown): ApiKeyProblem {
  const first = firstError(error);
  if (!first) return gotAnswer(error) || v.isValiError(error) ? "server" : "offline";
  const code = first.extensions?.code;
  if (code && BY_CODE[code]) return BY_CODE[code];
  if (code === "GRAPHQL_VALIDATION_FAILED" && API_KEY_SCHEMA.test(first.message ?? "")) return "unsupported";
  if (first.extensions?.equivalentHTTPStatusCode === 400) return "invalid-input";
  return "server";
}

/** Atlas's error code and timestamp, which its 500 message asks the user to give support. */
export function atlasErrorReference(error: unknown): string | undefined {
  const { code, timestamp } = firstError(error)?.extensions ?? {};
  return [code, timestamp].filter(Boolean).join(" · ") || undefined;
}

/** Retries only failures that carried no answer from Atlas, such as a dropped connection. */
export const retryUnanswered = (failureCount: number, error: unknown) =>
  !firstError(error) && !v.isValiError(error) && failureCount < 2;
