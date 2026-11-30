"use client";

import { useState } from "react";

import { Button, Modal } from "@kleros/ui-components-library";

interface SecretDialogProps {
  secret: string;
  onClose: () => void;
}

type CopyState = "idle" | "copied" | "failed";

/** Shows a new key's secret once. Only its button closes it, so a stray click or Escape cannot lose the secret. */
export function SecretDialog({ secret, onClose }: SecretDialogProps) {
  const [copy, setCopy] = useState<CopyState>("idle");

  const copySecret = async () => {
    try {
      // undefined outside a secure context, such as a page served over plain http
      await navigator.clipboard.writeText(secret);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  return (
    <Modal
      isOpen
      isDismissable={false}
      isKeyboardDismissDisabled
      ariaLabel="Your new API key"
      className="flex h-auto max-h-[calc(100dvh-32px)] w-[min(560px,calc(100vw-32px))] flex-col gap-5 overflow-y-auto p-6"
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Copy your new API key</h2>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          You won&apos;t see this key again. Store it somewhere safe before closing this window.
        </p>
      </div>
      <code className="border-klerosUIComponentsStroke bg-klerosUIComponentsLightBackground rounded-base border p-3 font-mono text-sm break-all select-all">
        {secret}
      </code>
      <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
        Send it as <code className="font-mono text-xs">Authorization: Bearer &lt;key&gt;</code> when you upload to
        Atlas&apos;s <code className="font-mono text-xs">/ipfs/file</code>.
      </p>
      <p role="status" className="text-sm empty:hidden">
        {copy === "failed" ? "Your browser blocked copying. Select the key above and copy it yourself." : ""}
      </p>
      <div className="flex flex-wrap justify-end gap-3">
        <Button small variant="secondary" text="Done" onPress={onClose} />
        <Button small text={copy === "copied" ? "Copied" : "Copy key"} onPress={() => void copySecret()} />
      </div>
    </Modal>
  );
}
