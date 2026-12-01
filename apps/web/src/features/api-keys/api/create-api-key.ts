"use client";

import { useRef } from "react";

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
 * Creates a key and hands it, secret included, to `onCreated`. The mutation's own result leaves the secret out, so it
 * never enters the query client's mutation cache.
 */
export function useCreateApiKey(onCreated: (key: ApiKey, secret: string) => void) {
  const queryClient = useQueryClient();
  const { address, token } = useAtlasSession();
  // isPending reaches React a tick after mutate, so a second submit in that tick needs its own guard
  const inFlight = useRef(false);

  const mutation = useMutation({
    mutationFn: async (input: CreateApiKeyInput): Promise<ApiKey> => {
      const { apiKey, ...key } = await createApiKey(atlasClient(token), input);
      onCreated(key, apiKey);
      return key;
    },
    // "always": offline, the request still runs and fails, so the user sees why instead of a paused create
    networkMode: "always",
    onSettled: () => {
      inFlight.current = false;
      void queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(address) });
    },
  });

  const create = (input: CreateApiKeyInput) => {
    if (inFlight.current) return;
    inFlight.current = true;
    mutation.mutate(input);
  };

  return { ...mutation, create, problem: mutation.isError ? classifyApiKeyError(mutation.error) : null };
}
