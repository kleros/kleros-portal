"use client";

import { useState } from "react";

import { Button, Modal } from "@kleros/ui-components-library";

interface SecretDialogProps {
  secret: string;
  onClose: () => void;
}

/** Shows a new key's secret once. Only its button closes it, so a stray click or Escape cannot lose the secret. */
export function SecretDialog({ secret, onClose }: SecretDialogProps) {
  const [copied, setCopied] = useState(false);

  const copy = () =>
    navigator.clipboard.writeText(secret).then(
      () => setCopied(true),
      () => setCopied(false),
    );

  return (
    <Modal
      isOpen
      isDismissable={false}
      isKeyboardDismissDisabled
      ariaLabel="Your new API key"
      className="flex h-auto w-[min(560px,calc(100vw-32px))] flex-col gap-5 p-6"
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Copy your new API key</h2>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          You won&apos;t see this key again. Store it somewhere safe before closing this window.
        </p>
      </div>
      <code className="border-klerosUIComponentsStroke bg-klerosUIComponentsLightBackground rounded-base border p-3 font-mono text-sm break-all">
        {secret}
      </code>
      <div className="flex flex-wrap justify-end gap-3">
        <Button small variant="secondary" text={copied ? "Copied" : "Copy key"} onPress={() => void copy()} />
        <Button small text="Done" onPress={onClose} />
      </div>
    </Modal>
  );
}
