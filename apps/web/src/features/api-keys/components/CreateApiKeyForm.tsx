"use client";

import { useId, useState } from "react";

import { Button, TextField } from "@kleros/ui-components-library";

import { ApiKeyNotice } from "./ApiKeyNotice";
import { ScopePicker } from "./ScopePicker";
import { useCreateApiKey } from "../api/create-api-key";
import type { ApiKey } from "../api/get-api-keys";
import { SCOPES } from "../scopes";
import { NAME_RULE } from "../utils/errors";

/** Atlas's limit on a key's name. */
const NAME_MAX = 25;

const NAME_ERROR = "Use only letters, digits, spaces and . _ - in the name.";

interface CreateApiKeyFormProps {
  /** Receives each created key with its secret, which Atlas returns only this once. */
  onCreated: (key: ApiKey, secret: string) => void;
  onCancel: () => void;
}

/** Name and scopes for a new key, as the body of the key dialog. */
export function CreateApiKeyForm({ onCreated, onCancel }: CreateApiKeyFormProps) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [noScope, setNoScope] = useState(false);
  const [badName, setBadName] = useState(false);
  const create = useCreateApiKey(onCreated);
  const counterId = useId();
  const nameErrorId = useId();
  const scopeErrorId = useId();

  // Atlas gives the name and the scopes the same 400; the name is checked before sending, so its 400 is about a scope
  const nameError = badName ? NAME_ERROR : null;
  const scopeError = noScope
    ? "Pick at least one scope."
    : create.problem === "scope"
      ? "Your account isn't allowed to grant one of these scopes. Pick others."
      : create.problem === "name"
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

      <div className="flex flex-col gap-2">
        <ScopePicker
          scopes={SCOPES}
          value={scopes}
          onChange={(next) => {
            setScopes(next);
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

      {create.problem === "registration" || create.problem === "verification" || create.problem === "unsupported" ? (
        <ApiKeyNotice problem={create.problem} />
      ) : create.problem === "session" || create.problem === "server" || create.problem === "offline" ? (
        <p role="alert" className="text-klerosUIComponentsError text-sm">
          {create.problem === "session"
            ? "Your session ended. Sign in again; no key was created."
            : create.problem === "server"
              ? "Atlas could not create the key. Try again in a minute."
              : "The key was not created. Check your connection and try again."}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-3">
        <Button small variant="secondary" text="Cancel" isDisabled={create.isPending} onPress={onCancel} />
        <Button
          type="submit"
          small
          text={create.isPending ? "Creating…" : "Create key"}
          isLoading={create.isPending}
          isDisabled={create.isPending}
        />
      </div>
    </form>
  );
}
