"use client";

import { useEffect, useState } from "react";

import { useAtlasProvider } from "@kleros/kleros-app";
import { Button } from "@kleros/ui-components-library";
import { Skeleton } from "@kleros/ui-components-library/kit";

import { useApiKeys } from "@/features/api-keys/api/get-api-keys";
import { ApiKeyDialog, type ApiKeyDialogState } from "@/features/api-keys/components/ApiKeyDialog";
import { ApiKeyList, KEYS_HEADING_ID } from "@/features/api-keys/components/ApiKeyList";
import { ApiKeyNotice } from "@/features/api-keys/components/ApiKeyNotice";

import { SignInGate } from "@/components/auth/SignInGate";

import ShieldIcon from "@/assets/svgs/shield.svg";

interface ApiKeysProps {
  onCreate: () => void;
  newKeyId?: number;
}

function ApiKeys({ onCreate, newKeyId }: ApiKeysProps) {
  const state = useApiKeys();
  const { user, isFetchingUser } = useAtlasProvider();
  const userKnown = !(isFetchingUser && !user);
  const unconfirmed = Boolean(user?.email) && user?.isEmailVerified === false;
  const canCreate = state.status !== "problem" && userKnown && !unconfirmed;

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 motion-safe:animate-rise-in">
        <div className="flex max-w-xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">API keys</h1>
          <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
            A key lets your scripts and servers upload files for Kleros products without signing in with a wallet.
          </p>
        </div>
        {canCreate ? <Button small text="Create key" onPress={onCreate} /> : null}
      </div>

      {state.status === "problem" ? (
        <ApiKeyNotice problem={state.problem} retry={state.retry} reference={state.reference} />
      ) : (
        <>
          {userKnown && unconfirmed ? <ApiKeyNotice problem="verification" /> : null}
          {state.status === "ready" ? (
            <div className="motion-safe:animate-rise-in">
              <ApiKeyList
                keys={state.keys}
                refreshFailed={state.refreshFailed}
                retry={state.retry}
                newKeyId={newKeyId}
              />
            </div>
          ) : (
            <div
              role="status"
              aria-label="Loading your keys"
              className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col gap-4 border p-6"
            >
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-14 w-full" count={2} />
            </div>
          )}
        </>
      )}

      <p className="text-klerosUIComponentsSecondaryText flex gap-2 text-xs leading-5">
        <ShieldIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          A key uploads as you. Keep it on servers and out of browser code and public repositories. If one leaks, revoke
          it here and create a new one.
        </span>
      </p>
    </div>
  );
}

export default function ApiKeysPage() {
  // Held above the gate, so a session end or a failed refresh cannot unmount the only copy of the secret.
  const [dialog, setDialog] = useState<ApiKeyDialogState>({ step: "closed" });
  const [newKeyId, setNewKeyId] = useState<number>();
  const { isVerified } = useAtlasProvider();

  useEffect(() => {
    if (!isVerified) setDialog((current) => (current.step === "create" ? { step: "closed" } : current));
  }, [isVerified]);

  const close = () => {
    const wasSecret = dialog.step === "secret";
    setDialog({ step: "closed" });
    // after the dialog's focus scope has unmounted and restored focus
    if (wasSecret) requestAnimationFrame(() => document.getElementById(KEYS_HEADING_ID)?.focus());
  };

  return (
    <>
      <SignInGate title="Your Kleros API keys">
        <ApiKeys onCreate={() => setDialog({ step: "create" })} newKeyId={newKeyId} />
      </SignInGate>
      <ApiKeyDialog
        state={dialog}
        onCreated={(apiKey, secret) => {
          setNewKeyId(apiKey.id);
          setDialog({ step: "secret", apiKey, secret });
        }}
        onClose={close}
      />
    </>
  );
}
