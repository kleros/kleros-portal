"use client";

import { useCallback } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { useDisconnect } from "wagmi";

import { atlasQueryKeys } from "@/lib/atlas/queryKeys";
import { clearAuthToken } from "@/lib/atlas/session";
import { wagmiConfig } from "@/lib/web3/wagmi";

export function useSessionSignOut(resetProvider: () => void) {
  const queryClient = useQueryClient();
  const { disconnect } = useDisconnect({ config: wagmiConfig });
  const signOutOfAtlas = useCallback(() => {
    clearAuthToken();
    queryClient.removeQueries({ queryKey: atlasQueryKeys.user });
    queryClient.removeQueries({ queryKey: atlasQueryKeys.allSubscriptions });
    queryClient.removeQueries({ queryKey: atlasQueryKeys.allApiKeys });
    resetProvider();
  }, [queryClient, resetProvider]);

  return {
    signOutOfAtlas,
    signOut: () => {
      signOutOfAtlas();
      disconnect();
    },
  };
}
