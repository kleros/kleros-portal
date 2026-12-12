"use client";

import { useEffect, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useAccount } from "wagmi";

import { clearAuthToken, readAuthToken } from "@/lib/atlas/session";

import { requestAgentSignIn } from "../api/agentSignIn";

type Step = { kind: "sign"; notice?: string } | { kind: "continue"; address: string; atlasToken: string };

const NO_TOKEN_NOTICE = "The sign-in did not finish for the connected wallet. Sign in again.";

/** One agent sign-in: clears any stored Atlas session on mount and holds only the token signed for here, out of storage. */
export function useAgentSignIn(externalAuthReqId: string) {
  const { address } = useAccount();
  const [step, setStep] = useState<Step>({ kind: "sign" });

  useEffect(clearAuthToken, []);

  const mutation = useMutation({
    mutationFn: (atlasToken: string) => requestAgentSignIn({ externalAuthReqId, atlasToken }),
    onSuccess: (redirectUrl) => window.location.assign(redirectUrl),
    onError: (error) => setStep({ kind: "sign", notice: error.message }),
  });

  const takeSignature = () => {
    const atlasToken = readAuthToken(address);
    clearAuthToken();
    setStep(
      address && atlasToken ? { kind: "continue", address, atlasToken } : { kind: "sign", notice: NO_TOKEN_NOTICE },
    );
  };

  return {
    signedAddress: step.kind === "continue" ? step.address : undefined,
    takeSignature,
    handOff: () => {
      if (step.kind === "continue") mutation.mutate(step.atlasToken);
    },
    isHandingOff: mutation.isPending || mutation.isSuccess,
    error: step.kind === "sign" ? step.notice : undefined,
  };
}
