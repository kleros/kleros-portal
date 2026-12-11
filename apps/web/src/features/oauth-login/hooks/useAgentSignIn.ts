"use client";

import { useEffect, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useAccount } from "wagmi";

import { clearAuthToken, readAuthToken } from "@/lib/atlas/session";

import { requestAgentSignIn } from "../api/agentSignIn";

interface Signature {
  address: string;
  atlasToken: string;
}

/** One agent sign-in: clears any stored Atlas session on mount and holds only the token signed for here, out of storage. */
export function useAgentSignIn(externalAuthReqId: string) {
  const { address } = useAccount();
  const [signature, setSignature] = useState<Signature>();

  useEffect(clearAuthToken, []);

  const mutation = useMutation({
    mutationFn: (atlasToken: string) => requestAgentSignIn({ externalAuthReqId, atlasToken }),
    onSuccess: (redirectUrl) => window.location.assign(redirectUrl),
    onError: () => setSignature(undefined),
  });

  const takeSignature = () => {
    const atlasToken = readAuthToken(address);
    clearAuthToken();
    if (address && atlasToken) setSignature({ address, atlasToken });
  };

  return {
    signedAddress: signature?.address,
    takeSignature,
    handOff: () => {
      if (signature) mutation.mutate(signature.atlasToken);
    },
    isHandingOff: mutation.isPending || mutation.isSuccess,
    error: mutation.error?.message,
  };
}
