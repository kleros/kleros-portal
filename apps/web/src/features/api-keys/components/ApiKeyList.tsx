"use client";

import { useState } from "react";

import { Button } from "@kleros/ui-components-library";

import type { ApiKey } from "../api/get-api-keys";
import { useRevokeApiKey } from "../api/revoke-api-key";
import { scopeLabel } from "../scopes";
import { formatCreatedAt } from "../utils/format";

/** The user's active keys, each with what it may do and a revoke that asks first. */
export function ApiKeyList({ keys }: { keys: ApiKey[] }) {
  return (
    <section
      aria-labelledby="keys-title"
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col gap-4 border p-4 sm:p-6"
    >
      <h2 id="keys-title" className="text-lg font-semibold">
        Your keys
      </h2>
      {keys.length === 0 ? (
        <p className="text-klerosUIComponentsSecondaryText text-sm">No keys yet.</p>
      ) : (
        <ul className="divide-klerosUIComponentsStroke flex flex-col divide-y">
          {keys.map((key) => (
            <ApiKeyRow key={key.id} apiKey={key} />
          ))}
        </ul>
      )}
    </section>
  );
}

// Name, prefix, scopes, date and actions are direct children of the row, so the row is the smallest element holding them all.
function ApiKeyRow({ apiKey }: { apiKey: ApiKey }) {
  const [confirming, setConfirming] = useState(false);
  const revoke = useRevokeApiKey();

  return (
    <li className="flex min-w-0 flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <p className="min-w-0 font-semibold break-words">
        {apiKey.name || <span className="text-klerosUIComponentsSecondaryText italic">Unnamed key</span>}
      </p>
      <code className="text-klerosUIComponentsSecondaryText font-mono text-sm break-all">{apiKey.keyPrefix}…</code>
      <ul aria-label="Scopes" className="flex flex-wrap gap-2">
        {apiKey.scopes.map((scope) => (
          <li
            key={scope}
            className="border-klerosUIComponentsStroke rounded-base border px-2 py-0.5 text-xs break-words"
          >
            {scopeLabel(scope)}
          </li>
        ))}
      </ul>
      <p className="text-klerosUIComponentsSecondaryText text-xs">Created {formatCreatedAt(apiKey.createdAt)}</p>
      {confirming ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm">Revoke this key? Anything using it stops working at once.</p>
          {revoke.isError ? (
            <p role="alert" className="text-klerosUIComponentsError text-sm">
              The key was not revoked. Try again.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              small
              variant="secondary"
              text="Cancel"
              isDisabled={revoke.isPending}
              onPress={() => setConfirming(false)}
            />
            <Button
              small
              text={revoke.isPending ? "Revoking…" : "Revoke key"}
              isDisabled={revoke.isPending}
              onPress={() => revoke.mutate(apiKey.id)}
            />
          </div>
        </div>
      ) : (
        <Button
          small
          variant="secondary"
          className="self-start"
          text="Revoke"
          aria-label={`Revoke ${apiKey.name || "unnamed key"}`}
          onPress={() => setConfirming(true)}
        />
      )}
    </li>
  );
}
