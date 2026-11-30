"use client";

import { useState } from "react";

import { useAtlasProvider } from "@kleros/kleros-app";

import { useApiKeys } from "@/features/api-keys/api/get-api-keys";
import { ApiKeyList, KEYS_HEADING_ID } from "@/features/api-keys/components/ApiKeyList";
import { ApiKeyNotice } from "@/features/api-keys/components/ApiKeyNotice";
import { CreateApiKeyForm } from "@/features/api-keys/components/CreateApiKeyForm";
import { SecretDialog } from "@/features/api-keys/components/SecretDialog";

import { SignInGate } from "@/components/auth/SignInGate";

function ApiKeys({ onCreated }: { onCreated: (secret: string) => void }) {
  const state = useApiKeys();
  const { user, isFetchingUser } = useAtlasProvider();
  const unconfirmed = Boolean(user?.email) && user?.isEmailVerified === false;

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">API keys</h1>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          A key lets your scripts and servers upload files for Kleros products without signing in with a wallet.
        </p>
      </div>

      {state.status === "problem" ? (
        <ApiKeyNotice problem={state.problem} retry={state.retry} reference={state.reference} />
      ) : (
        <>
          {isFetchingUser && !user ? null : unconfirmed ? (
            <ApiKeyNotice problem="verification" />
          ) : (
            <CreateApiKeyForm onCreated={(_key, secret) => onCreated(secret)} />
          )}
          {state.status === "ready" ? (
            <ApiKeyList keys={state.keys} refreshFailed={state.refreshFailed} retry={state.retry} />
          ) : (
            <p role="status" className="text-klerosUIComponentsSecondaryText py-8 text-center text-sm">
              Loading your keys…
            </p>
          )}
        </>
      )}
    </div>
  );
}

export default function ApiKeysPage() {
  // Held above the gate, so a session end or a failed refresh cannot unmount the only copy of the secret.
  const [secret, setSecret] = useState<string | null>(null);

  const closeSecret = () => {
    setSecret(null);
    // after the dialog's focus scope has unmounted and restored focus
    requestAnimationFrame(() => document.getElementById(KEYS_HEADING_ID)?.focus());
  };

  return (
    <>
      <SignInGate title="Your Kleros API keys">
        <ApiKeys onCreated={setSecret} />
      </SignInGate>
      {secret ? <SecretDialog secret={secret} onClose={closeSecret} /> : null}
    </>
  );
}
