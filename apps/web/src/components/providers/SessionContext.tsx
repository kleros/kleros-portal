"use client";

import { createContext, useContext } from "react";

import type { useSessionSignOut } from "@/hooks/useSessionSignOut";

export const SessionContext = createContext<ReturnType<typeof useSessionSignOut> | null>(null);

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession requires Web3Providers");
  return session;
}
