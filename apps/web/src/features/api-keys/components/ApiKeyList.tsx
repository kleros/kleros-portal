"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import { Button } from "@kleros/ui-components-library";

import type { ApiKey } from "../api/get-api-keys";
import { useRevokeApiKey } from "../api/revoke-api-key";
import { scopeLabel } from "../scopes";
import { formatCreatedAt } from "../utils/format";

/** Id of the list's heading, which takes focus when a key leaves or the secret dialog closes. */
export const KEYS_HEADING_ID = "keys-title";

interface ApiKeyListProps {
  keys: ApiKey[];
  /** Set when the last refresh failed and `keys` may be out of date. */
  refreshFailed?: boolean;
  retry?: () => void;
}

/** The user's active keys, each with what it may do and a revoke that asks first. */
export function ApiKeyList({ keys, refreshFailed, retry }: ApiKeyListProps) {
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  const onRevoked = (key: ApiKey) => {
    setAnnouncement(`${key.name || "Unnamed key"} was revoked.`);
    heading.current?.focus();
  };

  return (
    <section
      aria-labelledby={KEYS_HEADING_ID}
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col gap-4 border p-4 sm:p-6"
    >
      <h2 id={KEYS_HEADING_ID} ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        Your keys
      </h2>
      <p role="status" className="text-klerosUIComponentsSecondaryText text-sm empty:hidden">
        {announcement}
      </p>
      {refreshFailed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-klerosUIComponentsSecondaryText">This list may be out of date.</span>
          {retry ? <Button small variant="secondary" text="Refresh" onPress={retry} /> : null}
        </div>
      ) : null}
      {keys.length === 0 ? (
        <p className="text-klerosUIComponentsSecondaryText text-sm">No keys yet.</p>
      ) : (
        <ul className="divide-klerosUIComponentsStroke flex flex-col divide-y">
          {keys.map((key) => (
            <ApiKeyRow key={key.id} apiKey={key} onRevoked={() => onRevoked(key)} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Focuses the first button inside `container` once `when` turns true. */
function useFocusFirstButton(container: RefObject<HTMLElement | null>, when: boolean) {
  useEffect(() => {
    if (when) container.current?.querySelector("button")?.focus();
  }, [container, when]);
}

// Name, prefix, scopes, date and actions are direct children of the row, so the row is the smallest element holding them all.
function ApiKeyRow({ apiKey, onRevoked }: { apiKey: ApiKey; onRevoked: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const revoke = useRevokeApiKey(onRevoked);
  const confirm = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLDivElement>(null);
  const [returnFocus, setReturnFocus] = useState(false);
  useFocusFirstButton(confirm, confirming);
  useFocusFirstButton(opener, !confirming && returnFocus);

  const cancel = () => {
    revoke.reset();
    setConfirming(false);
    setReturnFocus(true);
  };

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
        <div ref={confirm} role="group" aria-label="Confirm revoke" className="flex flex-col gap-2">
          <p className="text-sm">Revoke this key? Anything using it stops working at once.</p>
          {revoke.isError ? (
            <p role="alert" className="text-klerosUIComponentsError text-sm">
              {revoke.problem === "session"
                ? "Your session ended. Sign in again; the key was not revoked."
                : "The key was not revoked. Try again."}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button small variant="secondary" text="Cancel" isDisabled={revoke.isPending} onPress={cancel} />
            <Button
              small
              text={revoke.isPending ? "Revoking…" : "Revoke key"}
              isDisabled={revoke.isPending}
              onPress={() => revoke.mutate(apiKey.id)}
            />
          </div>
        </div>
      ) : (
        <div ref={opener} className="self-start">
          <Button
            small
            variant="secondary"
            text="Revoke"
            aria-label={`Revoke ${apiKey.name || "unnamed key"}`}
            onPress={() => {
              setReturnFocus(false);
              setConfirming(true);
            }}
          />
        </div>
      )}
    </li>
  );
}
