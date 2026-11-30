/** What went wrong with an API key request, by the next step it asks of the user. */
export type ApiKeyProblem = "registration" | "verification" | "scope" | "name" | "unsupported" | "session" | "unknown";

type AtlasError = { message?: string; extensions?: { code?: string; equivalentHTTPStatusCode?: number } };

const BY_CODE: Record<string, ApiKeyProblem> = {
  RegistrationRequiredError: "registration",
  EmailVerificationRequiredError: "verification",
  ScopeNotSelfGrantableError: "scope",
  ScopeAboveOwnerRolesError: "scope",
  NoTokenProvidedError: "session",
  InvalidTokenError: "session",
  ExpiredTokenError: "session",
};

const firstError = (error: unknown): AtlasError | undefined =>
  (error as { response?: { errors?: AtlasError[] } } | null)?.response?.errors?.[0];

/**
 * Atlas answers create with a bare 400 for any input its validator refuses; the picker only sends catalog
 * scopes, so the name is what it refused. An Atlas without API keys fails the document itself.
 */
export function classifyApiKeyError(error: unknown): ApiKeyProblem {
  const first = firstError(error);
  const code = first?.extensions?.code;
  if (code && BY_CODE[code]) return BY_CODE[code];
  if (code === "GRAPHQL_VALIDATION_FAILED" && /api ?keys?/i.test(first?.message ?? "")) return "unsupported";
  if (first?.extensions?.equivalentHTTPStatusCode === 400) return "name";
  return "unknown";
}

/** Retries only failures that carried no answer from Atlas, such as a dropped connection. */
export const retryUnanswered = (failureCount: number, error: unknown) => !firstError(error) && failureCount < 2;
