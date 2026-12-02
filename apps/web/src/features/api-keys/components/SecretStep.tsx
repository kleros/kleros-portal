"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@kleros/ui-components-library";

import CheckIcon from "@/assets/svgs/check.svg";
import CopyIcon from "@/assets/svgs/copy.svg";

import { cn } from "@/utils/cn";

import { env } from "@/config/env";

import type { ApiKey } from "../api/get-api-keys";
import { uploadFields } from "../scopes";

/** A working upload under the key's first scope, reading the key from an environment variable. */
function uploadCommand(apiKey: ApiKey) {
  const fields = apiKey.scopes.map(uploadFields).find(Boolean) ?? {
    product: "<product>",
    role: "<role>",
    file: "<file>",
    type: "<type>",
  };
  return [
    `curl -X POST ${env.ATLAS_URI.replace(/\/$/, "")}/ipfs/file \\`,
    `  -H "Authorization: Bearer $KLEROS_API_KEY" \\`,
    `  -F "file=@./${fields.file};type=${fields.type}" -F name=${fields.file} \\`,
    `  -F product=${fields.product} -F role=${fields.role}`,
  ].join("\n");
}

type CopyState = "idle" | "copied" | "failed";

/** Copies `text`, and says for two seconds whether it worked. */
function useCopy(text: string) {
  const [state, setState] = useState<CopyState>("idle");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      // undefined outside a secure context, such as a page served over plain http
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return { state, copy };
}

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const { state, copy } = useCopy(text);
  return (
    <>
      <Button
        small
        variant={primary ? undefined : "secondary"}
        text={state === "copied" ? "Copied" : label}
        onPress={() => void copy()}
      >
        <span className="flex items-center gap-2">
          {state === "copied" ? (
            <CheckIcon aria-hidden className="size-4 motion-safe:animate-pop-in" />
          ) : (
            <CopyIcon aria-hidden className="size-4" />
          )}
          {state === "copied" ? "Copied" : label}
        </span>
      </Button>
      <span role="status" className="sr-only">
        {state === "copied" ? `${label}: copied` : ""}
      </span>
      {state === "failed" ? (
        <p role="alert" className="text-klerosUIComponentsError basis-full text-right text-sm">
          Your browser blocked copying. Select the text and copy it yourself.
        </p>
      ) : null}
    </>
  );
}

interface SecretStepProps {
  apiKey: ApiKey;
  secret: string;
  onClose: () => void;
}

/** The body of the key dialog once Atlas has created a key: the secret, shown this once, and how to use it. */
export function SecretStep({ apiKey, secret, onClose }: SecretStepProps) {
  const command = uploadCommand(apiKey);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const dialog = root.current?.closest("[role=dialog]");
    if (dialog) dialog.scrollTop = 0;
  }, []);

  return (
    <div ref={root} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Save your new API key</h2>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          You won&apos;t see this key again. Store it in a password manager or your server&apos;s secrets, then close
          this window. If you lose it, revoke it and create a new one.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-klerosUIComponentsSecondaryText text-xs font-semibold">{apiKey.name || "Unnamed key"}</p>
        <code
          className={cn(
            "border-klerosUIComponentsStroke bg-klerosUIComponentsLightBackground rounded-base border p-3",
            "font-mono text-sm leading-6 break-all select-all",
          )}
        >
          {secret}
        </code>
        <div className="flex flex-wrap justify-end gap-3">
          <CopyButton text={secret} label="Copy key" primary />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-klerosUIComponentsSecondaryText text-xs font-semibold">Use it</p>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          Send it in the <code className="font-mono text-xs">Authorization: Bearer</code> header when you upload to
          Atlas&apos;s <code className="font-mono text-xs">/ipfs/file</code>:
        </p>
        <pre
          tabIndex={0}
          role="region"
          aria-label="Upload command"
          className="border-klerosUIComponentsStroke bg-klerosUIComponentsLightBackground rounded-base overflow-x-auto border p-3 font-mono text-xs leading-5 focus-visible:outline-klerosUIComponentsPrimaryBlue focus-visible:outline-2"
        >
          {command}
        </pre>
        <div className="flex flex-wrap justify-end gap-3">
          <CopyButton text={command} label="Copy command" />
        </div>
      </div>

      <div className="border-klerosUIComponentsStroke flex justify-start border-t pt-4">
        <Button small variant="secondary" text="Done" onPress={onClose} />
      </div>
    </div>
  );
}
