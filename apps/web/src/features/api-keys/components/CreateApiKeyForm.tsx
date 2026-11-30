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

interface CreateApiKeyFormProps {
  /** Receives each created key with its secret, which Atlas returns only this once. */
  onCreated: (key: ApiKey, secret: string) => void;
}

/** Name and scopes for a new key; the form clears once Atlas creates it. */
export function CreateApiKeyForm({ onCreated }: CreateApiKeyFormProps) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [noScope, setNoScope] = useState(false);
  const create = useCreateApiKey((key, secret) => {
    setName("");
    setScopes([]);
    onCreated(key, secret);
  });
  const hintId = useId();
  const nameErrorId = useId();
  const scopeErrorId = useId();

  // Atlas gives the name and the scopes the same 400, so a name its rule accepts means a scope was refused
  const inputRefused = create.problem === "name";
  const nameRefused = inputRefused && !NAME_RULE.test(create.variables?.name ?? "");
  const nameError = nameRefused ? "Use only letters, digits, spaces and . _ - in the name." : null;
  const scopeError = noScope
    ? "Pick at least one scope."
    : create.problem === "scope"
      ? "Your account isn't allowed to grant one of these scopes. Pick others."
      : inputRefused && !nameRefused
        ? "Atlas did not accept one of these scopes. Reload the page for the current list."
        : null;

  return (
    <section
      aria-labelledby="create-key-title"
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col gap-5 border p-4 sm:p-6"
    >
      <h2 id="create-key-title" className="text-lg font-semibold">
        Create a key
      </h2>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (scopes.length === 0) return setNoScope(true);
          create.create({ name, scopes });
        }}
      >
        <div className="flex flex-col gap-2">
          <TextField
            label="Key name"
            placeholder="Production server"
            value={name}
            maxLength={NAME_MAX}
            onChange={(value) => setName(value.slice(0, NAME_MAX))}
            isDisabled={create.isPending}
            variant={nameError ? "error" : undefined}
            isInvalid={Boolean(nameError)}
            aria-describedby={nameError ? `${hintId} ${nameErrorId}` : hintId}
            className="w-full [&_input]:w-full"
          />
          <p id={hintId} className="text-klerosUIComponentsSecondaryText text-xs">
            Optional. Up to {NAME_MAX} letters, digits, spaces or . _ -
          </p>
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

        <Button
          type="submit"
          small
          className="self-start"
          text={create.isPending ? "Creating…" : "Create key"}
          isDisabled={create.isPending}
        />
      </form>
    </section>
  );
}
