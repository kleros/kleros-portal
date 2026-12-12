import { ClientError, gql } from "graphql-request";
import * as v from "valibot";

import { atlasClient } from "@/lib/atlas/client";

import { isHttpsUrl } from "../model/redirect";

const STATUS = {
  invalid_request: 400,
  unauthenticated: 401,
  misconfigured: 500,
  internal: 500,
  atlas_failed: 502,
  descope_failed: 502,
} as const;

class SignInError extends Error {
  constructor(
    readonly code: keyof typeof STATUS,
    message: string,
  ) {
    super(message);
  }
}

const NO_STORE = { "cache-control": "no-store" };

const SignInRequest = v.object({ externalAuthReqId: v.pipe(v.string(), v.nonEmpty()) });

const AtlasAnswer = v.object({ user: v.object({ address: v.pipe(v.string(), v.regex(/^0x[0-9a-fA-F]{40}$/)) }) });

const DescopeAnswer = v.object({ redirectUrl: v.custom<string>(isHttpsUrl) });

const USER_QUERY = gql`
  query AgentSignInUser {
    user {
      address
    }
  }
`;

function descopeSettings() {
  const projectId = process.env.DESCOPE_PROJECT_ID;
  const managementKey = process.env.DESCOPE_MANAGEMENT_KEY;
  if (!projectId || !managementKey) {
    console.error("Agent sign-in: DESCOPE_PROJECT_ID and DESCOPE_MANAGEMENT_KEY must both be set.");
    throw new SignInError("misconfigured", "Agent sign-in is not set up on this portal.");
  }
  return {
    authorization: `Bearer ${projectId}:${managementKey}`,
    baseUrl: process.env.DESCOPE_BASE_URL || "https://api.descope.com",
  };
}

const isUnauthenticated = (error: unknown) =>
  error instanceof ClientError &&
  Boolean(error.response.errors?.some((entry) => entry.extensions?.equivalentHTTPStatusCode === 401));

async function atlasAddress(atlasToken: string): Promise<string> {
  const failed = new SignInError("atlas_failed", "Kleros could not confirm your wallet sign-in. Try again.");
  let answer: unknown;
  try {
    answer = await atlasClient(atlasToken).request(USER_QUERY);
  } catch (error) {
    if (!isUnauthenticated(error)) throw failed;
    throw new SignInError("unauthenticated", "Your wallet sign-in has expired or is not valid. Sign in again.");
  }
  const parsed = v.safeParse(AtlasAnswer, answer);
  if (!parsed.success) throw failed;
  return parsed.output.user.address.toLowerCase();
}

async function completeExternalAuth(
  descope: ReturnType<typeof descopeSettings>,
  externalAuthReqId: string,
  address: string,
): Promise<string> {
  const refused = new SignInError(
    "descope_failed",
    "Your AI client's sign-in did not go through. Start again from your AI client.",
  );
  let response: Response;
  try {
    response = await fetch(`${descope.baseUrl}/v1/mgmt/flow/externalauth/complete`, {
      method: "POST",
      headers: { authorization: descope.authorization, "content-type": "application/json" },
      body: JSON.stringify({ externalAuthReqId, loginId: address, customClaims: { kleros_address: address } }),
    });
  } catch {
    throw refused;
  }
  if (!response.ok) {
    console.error("Agent sign-in: Descope answered", response.status);
    throw refused;
  }
  const parsed = v.safeParse(DescopeAnswer, await response.json().catch(() => undefined));
  if (!parsed.success) throw refused;
  return parsed.output.redirectUrl;
}

/**
 * `POST /api/oauth/login`, the server half of Descope's External Authentication step. Takes
 * `Authorization: Bearer <Atlas token>` and `{ externalAuthReqId }`, asks Atlas whose token it is, tells
 * Descope that address signed in, and answers `{ redirectUrl }` or `{ error: { code, message } }`.
 */
export async function handleAgentSignIn(request: Request): Promise<Response> {
  try {
    const descope = descopeSettings();
    const atlasToken = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!atlasToken) throw new SignInError("unauthenticated", "Sign in with your wallet first.");
    const body = v.safeParse(SignInRequest, await request.json().catch(() => undefined));
    if (!body.success) {
      throw new SignInError("invalid_request", "This sign-in link is not valid. Start again from your AI client.");
    }
    const address = await atlasAddress(atlasToken);
    const redirectUrl = await completeExternalAuth(descope, body.output.externalAuthReqId, address);
    return Response.json({ redirectUrl }, { headers: NO_STORE });
  } catch (error) {
    const failure = error instanceof SignInError ? error : unexpected(error);
    return Response.json(
      { error: { code: failure.code, message: failure.message } },
      { status: STATUS[failure.code], headers: NO_STORE },
    );
  }
}

function unexpected(error: unknown) {
  console.error("Agent sign-in failed:", error instanceof Error ? error.name : typeof error);
  return new SignInError("internal", "Something went wrong. Start again from your AI client.");
}
