"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { gql, type GraphQLClient } from "graphql-request";

import { atlasClient } from "@/lib/atlas/client";

import { useAtlasSession } from "@/hooks/useAtlasSession";

import { apiKeysQueryKey, type ApiKey } from "./get-api-keys";
import { classifyApiKeyError } from "../utils/errors";

export interface CreateApiKeyInput {
  name: string;
  scopes: string[];
}

const CREATE_API_KEY = gql`
  mutation CreateApiKey($input: CreateApiKeyInput!) {
    createApiKey(input: $input) {
      apiKey
      id
      keyPrefix
      name
      scopes
      createdAt
    }
  }
`;

/** Atlas returns the secret here once and never again. */
export const createApiKey = (client: GraphQLClient, input: CreateApiKeyInput) =>
  client
    .request<{ createApiKey: ApiKey & { apiKey: string } }>(CREATE_API_KEY, { input })
    .then((data) => data.createApiKey);

/**
 * Creates a key and hands its secret to `onSecret`. The mutation's own result leaves the secret out,
 * so it never enters the query client's mutation cache.
 */
export function useCreateApiKey(onSecret: (secret: string) => void) {
  const queryClient = useQueryClient();
  const { address, token } = useAtlasSession();

  const mutation = useMutation({
    mutationFn: async (input: CreateApiKeyInput): Promise<ApiKey> => {
      const { apiKey, ...key } = await createApiKey(atlasClient(token), input);
      onSecret(apiKey);
      return key;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(address) }),
  });

  return { ...mutation, problem: mutation.isError ? classifyApiKeyError(mutation.error) : null };
}
