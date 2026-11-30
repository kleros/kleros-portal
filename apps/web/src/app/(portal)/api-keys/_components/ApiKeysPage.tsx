"use client";

import { useAtlasProvider } from "@kleros/kleros-app";

import { useApiKeys } from "@/features/api-keys/api/get-api-keys";
import { ApiKeyList } from "@/features/api-keys/components/ApiKeyList";
import { ApiKeyNotice } from "@/features/api-keys/components/ApiKeyNotice";
import { CreateApiKeyForm } from "@/features/api-keys/components/CreateApiKeyForm";

import { SignInGate } from "@/components/auth/SignInGate";

function ApiKeys() {
  const state = useApiKeys();
  const { user } = useAtlasProvider();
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
        <ApiKeyNotice problem={state.problem} retry={state.retry} />
      ) : (
        <>
          {unconfirmed ? <ApiKeyNotice problem="verification" /> : <CreateApiKeyForm />}
          {state.status === "ready" ? (
            <ApiKeyList keys={state.keys} />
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
  return (
    <SignInGate title="Your Kleros API keys">
      <ApiKeys />
    </SignInGate>
  );
}
