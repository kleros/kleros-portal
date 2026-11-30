"use client";

import { useId, useState } from "react";

import { Button, TextField } from "@kleros/ui-components-library";

import { ApiKeyNotice } from "./ApiKeyNotice";
import { ScopePicker } from "./ScopePicker";
import { SecretDialog } from "./SecretDialog";
import { useCreateApiKey } from "../api/create-api-key";
import { SCOPES } from "../scopes";

/** Atlas's limit on a key's name. */
const NAME_MAX = 25;

/** Name and scopes for a new key; the secret shows in a dialog once Atlas creates it. */
export function CreateApiKeyForm() {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [noScope, setNoScope] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const create = useCreateApiKey(setSecret);
  const nameErrorId = useId();
  const scopeErrorId = useId();

  const nameError = create.problem === "name" ? "Use only letters, digits, spaces and . _ - in the name." : null;
  const scopeError = noScope
    ? "Pick at least one scope."
    : create.problem === "scope"
      ? "Your account isn't allowed to grant one of these scopes. Pick others."
      : null;

  const closeSecret = () => {
    setSecret(null);
    setName("");
    setScopes([]);
    create.reset();
  };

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
          if (create.isPending) return;
          if (scopes.length === 0) return setNoScope(true);
          create.mutate({ name, scopes });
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
            aria-describedby={nameError ? nameErrorId : undefined}
            className="w-full [&_input]:w-full"
          />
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
        ) : create.problem === "session" || create.problem === "unknown" ? (
          <p role="alert" className="text-klerosUIComponentsError text-sm">
            {create.problem === "session"
              ? "Your session ended. Reload the page and sign in again."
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

      {secret ? <SecretDialog secret={secret} onClose={closeSecret} /> : null}
    </section>
  );
}
