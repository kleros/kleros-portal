"use client";

import { useEffect, useState } from "react";

import { useAtlasProvider } from "@kleros/kleros-app";
import { Button } from "@kleros/ui-components-library";
import { Skeleton } from "@kleros/ui-components-library/kit";

import { useApiKeys, type ApiKey } from "@/features/api-keys/api/get-api-keys";
import { useSelfGrantableScopes } from "@/features/api-keys/api/get-scopes";
import { ApiKeyDialog, type ApiKeyDialogState } from "@/features/api-keys/components/ApiKeyDialog";
import { ApiKeyList, KEYS_HEADING_ID } from "@/features/api-keys/components/ApiKeyList";
import { ApiKeyNotice } from "@/features/api-keys/components/ApiKeyNotice";
import { atlasErrorReference, classifyApiKeyError } from "@/features/api-keys/utils/errors";
import { focusAfterDialogCloses } from "@/features/api-keys/utils/focus";

import { SignInGate } from "@/components/auth/SignInGate";

import ShieldIcon from "@/assets/svgs/shield.svg";

interface ApiKeysProps {
  onCreate: () => void;
  newKeyId?: number;
}

function ApiKeys({ onCreate, newKeyId }: ApiKeysProps) {
  const state = useApiKeys();
  const scopes = useSelfGrantableScopes();
  const { user, isFetchingUser } = useAtlasProvider();
  const userKnown = !(isFetchingUser && !user);
  const unconfirmed = Boolean(user?.email) && user?.isEmailVerified === false;
  const canCreate = state.status !== "problem" && userKnown && !unconfirmed;
  const scopesFailed = !scopes.data && scopes.isError;

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">API keys</h1>
          <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
            A key lets your scripts and servers upload files for Kleros products without signing in with a wallet.
          </p>
        </div>
        {canCreate ? <Button small text="Create key" onPress={onCreate} isDisabled={!scopes.data} /> : null}
      </div>

      {state.status === "problem" ? (
        <ApiKeyNotice problem={state.problem} retry={state.retry} reference={state.reference} />
      ) : (
        <>
          {scopesFailed ? (
            <ApiKeyNotice
              problem={classifyApiKeyError(scopes.error) === "offline" ? "offline" : "server"}
              retry={() => void scopes.refetch()}
              reference={atlasErrorReference(scopes.error)}
            />
          ) : null}
          {userKnown && unconfirmed ? <ApiKeyNotice problem="verification" /> : null}
          {state.status === "ready" ? (
            <ApiKeyList keys={state.keys} refreshFailed={state.refreshFailed} retry={state.retry} newKeyId={newKeyId} />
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

type CreatedKey = { apiKey: ApiKey; secret: string };

export default function ApiKeysPage() {
  const [creating, setCreating] = useState(false);
  const [unsaved, setUnsaved] = useState<CreatedKey[]>([]);
  const [newKeyId, setNewKeyId] = useState<number>();
  const { isVerified } = useAtlasProvider();

  useEffect(() => {
    if (!isVerified) setCreating(false);
  }, [isVerified]);

  const shown = unsaved[0];
  const dialog: ApiKeyDialogState = shown
    ? { step: "secret", ...shown }
    : creating
      ? { step: "create" }
      : { step: "closed" };

  const close = () => {
    if (!shown) return setCreating(false);
    setUnsaved((queue) => queue.slice(1));
    if (unsaved.length === 1) focusAfterDialogCloses(() => document.getElementById(KEYS_HEADING_ID));
  };

  return (
    <>
      <SignInGate title="Your Kleros API keys">
        <ApiKeys onCreate={() => setCreating(true)} newKeyId={newKeyId} />
      </SignInGate>
      <ApiKeyDialog
        state={dialog}
        onCreated={(apiKey, secret) => {
          setNewKeyId(apiKey.id);
          setCreating(false);
          setUnsaved((queue) => [...queue, { apiKey, secret }]);
        }}
        onClose={close}
      />
    </>
  );
}
