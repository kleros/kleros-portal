"use client";

import { useEffect, useId, useState } from "react";

import { Button, TextField } from "@kleros/ui-components-library";

import { ApiKeyNotice } from "./ApiKeyNotice";
import { ScopePicker } from "./ScopePicker";
import { useCreateApiKey } from "../api/create-api-key";
import type { ApiKey } from "../api/get-api-keys";
import { useSelfGrantableScopes } from "../api/get-scopes";
import { NAME_RULE } from "../utils/errors";

/** Atlas's limit on a key's name. */
const NAME_MAX = 25;

const NAME_ERROR = "Use only letters, digits, spaces and . _ - in the name.";

interface CreateApiKeyFormProps {
  /** Receives each created key with its secret, which Atlas returns only this once. */
  onCreated: (key: ApiKey, secret: string) => void;
  onCancel: () => void;
  /** Told when a create starts and ends, so the dialog stays open while one is in flight. */
  onPendingChange?: (pending: boolean) => void;
}

/** Name and scopes for a new key, as the body of the key dialog. */
export function CreateApiKeyForm({ onCreated, onCancel, onPendingChange }: CreateApiKeyFormProps) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [noScope, setNoScope] = useState(false);
  const [badName, setBadName] = useState(false);
  const create = useCreateApiKey(onCreated);
  const answer = useSelfGrantableScopes();
  const offered = answer.status === "ready" ? answer.scopes : [];
  const scopes = picked.filter((id) => offered.some((entry) => entry.scope === id));
  useEffect(() => onPendingChange?.(create.isPending), [create.isPending, onPendingChange]);
  const counterId = useId();
  const nameErrorId = useId();
  const scopeErrorId = useId();

  const nameError = badName ? NAME_ERROR : null;
  const scopeError = noScope
    ? "Pick at least one scope."
    : create.problem === "scope"
      ? "Your account isn't allowed to grant one of these scopes. Pick others."
      : create.problem === "invalid-input"
        ? "Atlas did not accept one of these scopes. Reload the page for the current list."
        : null;

  return (
    <form
      noValidate
      aria-labelledby="create-key-title"
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!NAME_RULE.test(name)) {
          setBadName(true);
          return event.currentTarget.querySelector("input")?.focus();
        }
        if (answer.status === "failed") return;
        if (scopes.length === 0) return setNoScope(true);
        create.create({ name, scopes });
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 id="create-key-title" className="text-lg font-semibold">
          Create an API key
        </h2>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          The key can upload files to the products you pick. It works until you revoke it.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <TextField
          label="Key name"
          placeholder="Production server"
          value={name}
          maxLength={NAME_MAX}
          onChange={(value) => {
            setName(value.slice(0, NAME_MAX));
            setBadName(false);
          }}
          isDisabled={create.isPending}
          variant={nameError ? "error" : undefined}
          isInvalid={Boolean(nameError)}
          aria-describedby={nameError ? `${counterId} ${nameErrorId}` : counterId}
          className="w-full [&_input]:w-full"
        />
        <div className="text-klerosUIComponentsSecondaryText flex justify-between gap-3 text-xs">
          <span id={counterId}>Optional. Letters, digits, spaces and . _ -. You can&apos;t rename it later.</span>
          <span aria-hidden className="shrink-0 tabular-nums">
            {Array.from(name).length}/{NAME_MAX}
          </span>
        </div>
        {nameError ? (
          <p id={nameErrorId} role="alert" className="text-klerosUIComponentsError text-sm">
            {nameError}
          </p>
        ) : null}
      </div>

      {answer.status === "failed" ? (
        <ApiKeyNotice problem={answer.problem} retry={answer.retry} reference={answer.reference} />
      ) : (
        <div className="flex flex-col gap-2">
          <ScopePicker
            scopes={offered}
            value={scopes}
            onChange={(next) => {
              setPicked(next);
              setNoScope(false);
            }}
            isDisabled={create.isPending}
            errorId={scopeError ? scopeErrorId : undefined}
          />
          {scopeError ? (
            <p id={scopeErrorId} role="alert" className="text-klerosUIComponentsError text-sm">
              {scopeError}
            </p>
          ) : null}
        </div>
      )}

      {create.problem === "registration" || create.problem === "verification" || create.problem === "unsupported" ? (
        <ApiKeyNotice problem={create.problem} />
      ) : create.problem === "session" || create.problem === "server" || create.problem === "offline" ? (
        <p role="alert" className="text-klerosUIComponentsError text-sm">
          {create.problem === "session"
            ? "Your session ended. Sign in again; no key was created."
            : "We could not confirm the key was created. If a new key appears in your list, revoke it: its secret cannot be shown again."}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-3">
        <Button small variant="secondary" text="Cancel" isDisabled={create.isPending} onPress={onCancel} />
        <Button
          type="submit"
          small
          text={create.isPending ? "Creating…" : "Create key"}
          isDisabled={create.isPending}
        />
      </div>
    </form>
  );
}
