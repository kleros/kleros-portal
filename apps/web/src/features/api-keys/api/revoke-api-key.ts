"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { gql, type GraphQLClient } from "graphql-request";

import { atlasClient } from "@/lib/atlas/client";

import { useAtlasSession } from "@/hooks/useAtlasSession";

import { apiKeysQueryKey } from "./get-api-keys";

const REVOKE_API_KEY = gql`
  mutation RevokeApiKey($id: Int!) {
    revokeApiKey(id: $id)
  }
`;

export const revokeApiKey = (client: GraphQLClient, id: number) =>
  client.request<{ revokeApiKey: boolean }>(REVOKE_API_KEY, { id }).then((data) => data.revokeApiKey);

/** Revokes one of the signed-in user's keys; Atlas refuses it from then on. */
export function useRevokeApiKey() {
  const queryClient = useQueryClient();
  const { address, token } = useAtlasSession();

  return useMutation({
    mutationFn: (id: number) => revokeApiKey(atlasClient(token), id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(address) }),
  });
}
