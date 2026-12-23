"use client";

import { Button } from "@kleros/ui-components-library";

import { SignInStep } from "@/components/auth/SignInGate";

import { useAgentSignIn } from "../hooks/useAgentSignIn";

export function AgentSignIn({ externalAuthReqId }: { externalAuthReqId: string }) {
  const { signedAddress, takeSignature, handOff, isHandingOff, error } = useAgentSignIn(externalAuthReqId);

  if (!signedAddress) return <SignInStep title="Sign in for your AI client" onSigned={takeSignature} notice={error} />;

  return (
    <section
      aria-labelledby="hand-off-title"
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base mx-auto flex max-w-[480px] flex-col gap-5 border p-6 sm:p-8"
    >
      <div className="flex flex-col gap-2">
        <h1 id="hand-off-title" className="text-2xl font-semibold tracking-tight">
          Continue to your AI client
        </h1>
        <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">
          You signed in as <code className="break-all">{signedAddress}</code>. Next you will see which client is asking
          and what it may do.
        </p>
      </div>

      <Button text={isHandingOff ? "Handing over…" : "Continue"} isDisabled={isHandingOff} onPress={handOff} />
    </section>
  );
}
