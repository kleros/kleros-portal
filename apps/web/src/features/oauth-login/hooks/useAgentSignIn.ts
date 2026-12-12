"use client";

import { useEffect, useRef, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useAccount } from "wagmi";

import { useSession } from "@/components/providers/SessionContext";

import { clearAuthToken, isAuthTokenStored, readAuthToken } from "@/lib/atlas/session";

import { requestAgentSignIn } from "../api/agentSignIn";

type Step = { kind: "sign"; notice?: string } | { kind: "continue"; address: string; atlasToken: string };

const NO_TOKEN_NOTICE = "The sign-in did not finish for the connected wallet. Sign in again.";

/** One agent sign-in: signs the tab out of Atlas on arrival, so only a signature made here reaches the route. */
export function useAgentSignIn(externalAuthReqId: string) {
  const { address } = useAccount();
  const { signOutOfAtlas } = useSession();
  const [step, setStep] = useState<Step>({ kind: "sign" });
  const handedOff = useRef(false);

  useEffect(() => {
    if (isAuthTokenStored()) signOutOfAtlas();
  }, [signOutOfAtlas]);

  const mutation = useMutation({
    mutationFn: (atlasToken: string) => requestAgentSignIn({ externalAuthReqId, atlasToken }),
    onSuccess: (redirectUrl) => {
      clearAuthToken();
      window.location.assign(redirectUrl);
    },
    onError: (error) => setStep({ kind: "sign", notice: error.message }),
  });

  const takeSignature = () => {
    const atlasToken = readAuthToken(address);
    handedOff.current = false;
    setStep(
      address && atlasToken ? { kind: "continue", address, atlasToken } : { kind: "sign", notice: NO_TOKEN_NOTICE },
    );
  };

  return {
    signedAddress: step.kind === "continue" ? step.address : undefined,
    takeSignature,
    handOff: () => {
      if (step.kind !== "continue" || handedOff.current) return;
      handedOff.current = true;
      mutation.mutate(step.atlasToken);
    },
    isHandingOff: mutation.isPending || mutation.isSuccess,
    error: step.kind === "sign" ? step.notice : undefined,
  };
}
