"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { gql, type GraphQLClient } from "graphql-request";

import { atlasClient } from "@/lib/atlas/client";

import { useAtlasSession } from "@/hooks/useAtlasSession";

import { apiKeysQueryKey } from "./get-api-keys";
import { classifyApiKeyError } from "../utils/errors";

const REVOKE_API_KEY = gql`
  mutation RevokeApiKey($id: Int!) {
    revokeApiKey(id: $id)
  }
`;

export const revokeApiKey = (client: GraphQLClient, id: number) =>
  client.request<{ revokeApiKey: boolean }>(REVOKE_API_KEY, { id }).then((data) => data.revokeApiKey);

/**
 * Revokes one of the signed-in user's keys; Atlas refuses it from then on. A key Atlas no longer finds was revoked
 * already, elsewhere or by a request whose answer was lost, so that refusal counts as done.
 */
export function useRevokeApiKey(onRevoked?: () => void) {
  const queryClient = useQueryClient();
  const { address, token } = useAtlasSession();

  const mutation = useMutation({
    mutationFn: async (id: number) => {
      try {
        return await revokeApiKey(atlasClient(token), id);
      } catch (error) {
        if (classifyApiKeyError(error) === "gone") return true;
        throw error;
      }
    },
    networkMode: "always",
    onSuccess: () => onRevoked?.(),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(address) }),
  });

  return { ...mutation, problem: mutation.isError ? classifyApiKeyError(mutation.error) : null };
}
