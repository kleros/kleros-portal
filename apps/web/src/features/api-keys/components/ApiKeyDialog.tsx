"use client";

import { useState } from "react";

import { Modal } from "@kleros/ui-components-library";

import { CreateApiKeyForm } from "./CreateApiKeyForm";
import { SecretStep } from "./SecretStep";
import type { ApiKey } from "../api/get-api-keys";

export type ApiKeyDialogState =
  { step: "closed" } | { step: "create" } | { step: "secret"; apiKey: ApiKey; secret: string };

interface ApiKeyDialogProps {
  state: ApiKeyDialogState;
  onCreated: (apiKey: ApiKey, secret: string) => void;
  onClose: () => void;
}

/**
 * Creating a key, then showing its secret, in one dialog. The create step closes like any dialog; the secret step only
 * through Done, so a stray click or Escape cannot lose the secret.
 */
export function ApiKeyDialog({ state, onCreated, onClose }: ApiKeyDialogProps) {
  const [pending, setPending] = useState(false);
  if (state.step === "closed") return null;
  const dismissable = state.step === "create" && !pending;

  return (
    <Modal
      isOpen
      fluid
      isDismissable={dismissable}
      isKeyboardDismissDisabled={!dismissable}
      onOpenChange={(open) => {
        if (!open && dismissable) onClose();
      }}
      ariaLabel={state.step === "create" ? "Create an API key" : "Your new API key"}
      className="w-[min(600px,calc(100vw-32px))] p-6 motion-safe:animate-dialog-in"
    >
      {state.step === "create" ? (
        <CreateApiKeyForm onCreated={onCreated} onCancel={onClose} onPendingChange={setPending} />
      ) : (
        <SecretStep key={state.apiKey.id} apiKey={state.apiKey} secret={state.secret} onClose={onClose} />
      )}
    </Modal>
  );
}
