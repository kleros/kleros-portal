"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { AgentSignIn } from "@/features/oauth-login/components/AgentSignIn";

function OAuthLogin() {
  const externalAuthReqId = useSearchParams()?.get("external_auth_req_id");

  if (!externalAuthReqId) {
    return (
      <p role="status" className="mx-auto max-w-[480px] text-center">
        Start the sign-in from your AI client, such as Claude or ChatGPT. It opens this page with everything it needs.
      </p>
    );
  }
  return <AgentSignIn externalAuthReqId={externalAuthReqId} />;
}

export default function OAuthLoginPage() {
  return (
    <Suspense>
      <OAuthLogin />
    </Suspense>
  );
}
