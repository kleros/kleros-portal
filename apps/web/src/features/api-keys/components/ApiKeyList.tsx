"use client";

import { useRef, useState } from "react";

import { Button, Modal } from "@kleros/ui-components-library";

import KeyIcon from "@/assets/svgs/key.svg";

import { cn } from "@/utils/cn";

import type { ApiKey } from "../api/get-api-keys";
import type { Scope } from "../api/get-scopes";
import { useRevokeApiKey } from "../api/revoke-api-key";
import { focusAfterDialogCloses } from "../utils/focus";
import { formatCreatedAt } from "../utils/format";

/** Id of the list's heading, which takes focus when a key leaves or the secret dialog closes. */
export const KEYS_HEADING_ID = "keys-title";

interface ApiKeyListProps {
  keys: ApiKey[];
  /** What each scope lets a key do, as Atlas describes it; a scope missing here shows its id. */
  descriptions: readonly Scope[];
  /** Set when the last refresh failed and `keys` may be out of date. */
  refreshFailed?: boolean;
  retry?: () => void;
  /** The key created last, which the list brings to the eye once. */
  newKeyId?: number;
}

const byNewest = (a: ApiKey, b: ApiKey) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id;

/** The user's active keys, newest first, each with what it may do and a revoke that asks first. */
export function ApiKeyList({ keys, descriptions, refreshFailed, retry, newKeyId }: ApiKeyListProps) {
  const [announcement, setAnnouncement] = useState("");
  const [revoking, setRevoking] = useState<{ key: ApiKey; opener: HTMLElement | null } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const onRevoked = (key: ApiKey) => {
    setRevoking(null);
    setAnnouncement(`${key.name || "Unnamed key"} was revoked.`);
    focusAfterDialogCloses(() => heading.current);
  };

  return (
    <section
      aria-labelledby={KEYS_HEADING_ID}
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col border"
    >
      <div className="border-klerosUIComponentsStroke flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-6">
        <h2 id={KEYS_HEADING_ID} ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          Your keys
        </h2>
        {keys.length > 0 ? (
          <span className="bg-klerosUIComponentsLightBackground text-klerosUIComponentsSecondaryText rounded-full px-2 py-0.5 text-xs tabular-nums">
            {keys.length}
          </span>
        ) : null}
        <p role="status" className="text-klerosUIComponentsSecondaryText ml-auto text-sm empty:hidden">
          {announcement}
        </p>
      </div>

      {refreshFailed ? (
        <div
          role="alert"
          className="bg-klerosUIComponentsWarningLight flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-6"
        >
          <span>This list may be out of date: the last refresh failed.</span>
          {retry ? <Button small variant="secondary" text="Refresh" onPress={retry} /> : null}
        </div>
      ) : null}

      {keys.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="bg-klerosUIComponentsLightBackground text-klerosUIComponentsSecondaryText grid size-12 place-items-center rounded-full">
            <KeyIcon aria-hidden className="size-6" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="font-semibold">No keys yet</p>
            <p className="text-klerosUIComponentsSecondaryText max-w-sm text-sm leading-5">
              Create a key for each script or server that uploads files, so you can revoke one without touching the
              others.
            </p>
          </div>
        </div>
      ) : (
        <ul className="divide-klerosUIComponentsStroke flex flex-col divide-y">
          {[...keys].sort(byNewest).map((key) => (
            <ApiKeyRow
              key={key.id}
              apiKey={key}
              descriptions={descriptions}
              isNew={key.id === newKeyId}
              onRevoke={() => setRevoking({ key, opener: document.activeElement as HTMLElement | null })}
            />
          ))}
        </ul>
      )}

      {revoking ? (
        <RevokeDialog
          apiKey={revoking.key}
          onRevoked={() => onRevoked(revoking.key)}
          onCancel={() => {
            setRevoking(null);
            focusAfterDialogCloses(() => revoking.opener);
          }}
        />
      ) : null}
    </section>
  );
}

// Name, prefix, scopes, date and actions are direct children of the row, so the row is the smallest element holding them all.
function ApiKeyRow({
  apiKey,
  descriptions,
  isNew,
  onRevoke,
}: {
  apiKey: ApiKey;
  descriptions: readonly Scope[];
  isNew: boolean;
  onRevoke: () => void;
}) {
  return (
    <li
      className={cn(
        "grid min-w-0 gap-x-6 gap-y-2 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6",
        "hover:bg-klerosUIComponentsLightBackground transition-colors duration-150",
        isNew && "motion-safe:animate-highlight",
      )}
    >
      <p className="min-w-0 font-semibold break-words sm:col-start-1">
        {apiKey.name || <span className="text-klerosUIComponentsSecondaryText font-normal italic">Unnamed key</span>}
      </p>
      <code className="text-klerosUIComponentsSecondaryText font-mono text-xs break-all sm:col-start-1">
        {apiKey.keyPrefix}…
      </code>
      <ul aria-label="Scopes" className="flex flex-wrap gap-1.5 sm:col-start-1">
        {apiKey.scopes.map((scope) => (
          <li
            key={scope}
            className="bg-klerosUIComponentsLightBackground border-klerosUIComponentsStroke rounded-full border px-2.5 py-0.5 text-xs break-words"
          >
            {descriptions.find((entry) => entry.scope === scope)?.description || scope}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-4 pt-1 sm:col-start-2 sm:row-span-3 sm:row-start-1 sm:flex-col sm:items-end sm:justify-start sm:gap-2 sm:pt-0">
        <p className="text-klerosUIComponentsSecondaryText text-xs" title={new Date(apiKey.createdAt).toLocaleString()}>
          Created {formatCreatedAt(apiKey.createdAt)}
        </p>
        <Button
          small
          variant="secondary"
          text="Revoke"
          aria-label={`Revoke ${apiKey.name || "unnamed key"}`}
          onPress={onRevoke}
        />
      </div>
    </li>
  );
}

function RevokeDialog({
  apiKey,
  onRevoked,
  onCancel,
}: {
  apiKey: ApiKey;
  onRevoked: () => void;
  onCancel: () => void;
}) {
  const revoke = useRevokeApiKey(onRevoked);
  const name = apiKey.name || "unnamed key";

  return (
    <Modal
      isOpen
      fluid
      isDismissable={!revoke.isPending}
      onOpenChange={(open) => {
        if (!open && !revoke.isPending) onCancel();
      }}
      ariaLabel={`Revoke ${name}`}
      className="flex w-[min(440px,calc(100vw-32px))] flex-col gap-5 p-6 motion-safe:animate-dialog-in"
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold break-words">Revoke {name}?</h2>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          Anything using <code className="font-mono text-xs break-all">{apiKey.keyPrefix}…</code> stops working at once,
          and Atlas refuses its uploads. You can&apos;t undo this.
        </p>
      </div>
      {revoke.isError ? (
        <p role="alert" className="text-klerosUIComponentsError text-sm">
          {revoke.problem === "session"
            ? "Your session ended. Sign in again; the key was not revoked."
            : revoke.problem === "server" || revoke.problem === "offline"
              ? "We could not confirm the key was revoked. If it is still listed, try again."
              : "The key was not revoked. Try again."}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-3">
        <Button small variant="secondary" text="Cancel" autoFocus isDisabled={revoke.isPending} onPress={onCancel} />
        <Button
          small
          text={revoke.isPending ? "Revoking…" : "Revoke key"}
          isDisabled={revoke.isPending}
          className="bg-klerosUIComponentsError hover:bg-klerosUIComponentsError border-klerosUIComponentsError hover:opacity-90"
          onPress={() => revoke.mutate(apiKey.id)}
        />
      </div>
    </Modal>
  );
}
