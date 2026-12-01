"use client";

import { useEffect, useReducer } from "react";

import { useAtlasProvider } from "@kleros/kleros-app";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { atlasErrorMessage } from "@/lib/atlas/client";
import { atlasQueryKeys } from "@/lib/atlas/queryKeys";

import { cooldownUntil, normaliseEmail } from "../model/email";

/** kleros-app resolves false, rather than throwing, when the session is gone. */
const orThrow = (ok: boolean) => {
  if (!ok) throw new Error("Your session ended. Sign in again.");
  return ok;
};

/** The signed-in address's email and the writes that change it. */
export function useEmail() {
  const queryClient = useQueryClient();
  const atlas = useAtlasProvider();
  const email = atlas.user?.email || null;
  const [tick, refresh] = useReducer((value: number) => value + 1, 0);
  const until = cooldownUntil(atlas.user?.emailUpdateableAt)?.getTime();

  useEffect(() => {
    if (until === undefined) return;
    const timer = setTimeout(refresh, Math.min(Math.max(0, until - Date.now()), 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [until, tick]);

  const invalidateUserOwnedQueries = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: atlasQueryKeys.allSubscriptions }),
      queryClient.invalidateQueries({ queryKey: atlasQueryKeys.allApiKeys }),
    ]);

  const forgetDeletedUser = () => {
    queryClient.removeQueries({ queryKey: atlasQueryKeys.allApiKeys });
    return queryClient.invalidateQueries({ queryKey: atlasQueryKeys.allSubscriptions });
  };

  const add = useMutation({
    mutationFn: async (value: string) => orThrow(await atlas.addUser({ email: normaliseEmail(value) })),
    onSuccess: invalidateUserOwnedQueries,
  });

  const change = useMutation({
    mutationFn: async (value: string) => orThrow(await atlas.updateEmail({ newEmail: normaliseEmail(value) })),
  });

  /** Atlas re-sends the confirmation when the same address is submitted again. */
  const resend = useMutation({
    mutationFn: async () => {
      if (!email) throw new Error("There is no email to confirm.");
      return orThrow(await atlas.updateEmail({ newEmail: email }));
    },
  });

  const remove = useMutation({
    mutationFn: async () => orThrow(await atlas.deleteUser()),
    onSuccess: forgetDeletedUser,
  });

  return {
    email,
    isVerified: Boolean(atlas.user?.isEmailVerified),
    isLoading: atlas.isFetchingUser,
    cooldownUntil: cooldownUntil(atlas.user?.emailUpdateableAt),
    add,
    change,
    resend,
    remove,
    errorMessage: atlasErrorMessage,
  };
}
