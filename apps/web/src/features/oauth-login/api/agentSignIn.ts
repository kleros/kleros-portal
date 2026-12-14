import * as v from "valibot";

import { isHttpsUrl } from "../model/redirect";

const Handed = v.object({ redirectUrl: v.custom<string>(isHttpsUrl) });

const Refused = v.object({ error: v.object({ message: v.string() }) });

/** Hands a fresh Atlas token to `POST /api/oauth/login`; resolves to the https URL the tab goes to next. */
export async function requestAgentSignIn({
  externalAuthReqId,
  atlasToken,
  signal,
}: {
  externalAuthReqId: string;
  atlasToken: string;
  signal: AbortSignal;
}): Promise<string> {
  const response = await fetch("/api/oauth/login", {
    method: "POST",
    signal,
    headers: { authorization: `Bearer ${atlasToken}`, "content-type": "application/json" },
    body: JSON.stringify({ externalAuthReqId }),
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (response.ok && v.is(Handed, body)) return body.redirectUrl;
  throw new Error(
    v.is(Refused, body) ? body.error.message : "The sign-in did not go through. Start again from your AI client.",
  );
}
