"use client";

import { useEffect, useRef, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useAccount } from "wagmi";

import { useSession } from "@/components/providers/SessionContext";

import { clearAuthToken, isAuthTokenStored, readAuthToken } from "@/lib/atlas/session";

import { requestAgentSignIn } from "../api/agentSignIn";

type Step =
  | { kind: "sign"; notice?: string }
  | { kind: "continue"; address: string; atlasToken: string }
  | { kind: "handingOff"; address: string };

const NO_TOKEN_NOTICE = "The sign-in did not finish for the connected wallet. Sign in again.";

/** One agent sign-in: signs the tab out of Atlas on arrival, so only a signature made here reaches the route. */
export function useAgentSignIn(externalAuthReqId: string) {
  const { address } = useAccount();
  const { signOutOfAtlas } = useSession();
  const [step, setStep] = useState<Step>({ kind: "sign" });
  const visit = useRef(new AbortController());

  useEffect(() => {
    if (isAuthTokenStored()) signOutOfAtlas();
  }, [signOutOfAtlas]);

  useEffect(() => {
    const thisVisit = new AbortController();
    visit.current = thisVisit;
    return () => thisVisit.abort();
  }, []);

  const mutation = useMutation({
    mutationFn: ({ atlasToken, signal }: { atlasToken: string; signal: AbortSignal }) =>
      requestAgentSignIn({ externalAuthReqId, atlasToken, signal }),
    onSuccess: (redirectUrl, { signal }) => {
      if (signal.aborted) return;
      clearAuthToken();
      window.location.assign(redirectUrl);
    },
    onError: (error) => setStep({ kind: "sign", notice: error.message }),
  });

  const takeSignature = () => {
    const atlasToken = readAuthToken(address);
    setStep(
      address && atlasToken ? { kind: "continue", address, atlasToken } : { kind: "sign", notice: NO_TOKEN_NOTICE },
    );
  };

  return {
    signedAddress: step.kind === "sign" ? undefined : step.address,
    takeSignature,
    handOff: () => {
      if (step.kind !== "continue") return;
      setStep({ kind: "handingOff", address: step.address });
      mutation.mutate({ atlasToken: step.atlasToken, signal: visit.current.signal });
    },
    isHandingOff: step.kind === "handingOff",
    error: step.kind === "sign" ? step.notice : undefined,
  };
}
