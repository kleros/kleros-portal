"use client";

import { useQuery } from "@tanstack/react-query";
import { gql, type GraphQLClient } from "graphql-request";

import { atlasClient } from "@/lib/atlas/client";

import { useAtlasSession } from "@/hooks/useAtlasSession";

import { classifyApiKeyError, retryUnanswered, type ApiKeyProblem } from "../utils/errors";

/** A key as Atlas lists it; the secret is never part of it. */
export interface ApiKey {
  id: number;
  /** The secret's first 16 characters. */
  keyPrefix: string;
  name: string;
  scopes: string[];
  createdAt: string;
}

const API_KEYS = gql`
  query ApiKeys {
    apiKeys {
      id
      keyPrefix
      name
      scopes
      createdAt
    }
  }
`;

export const fetchApiKeys = (client: GraphQLClient) =>
  client.request<{ apiKeys: ApiKey[] }>(API_KEYS).then((data) => data.apiKeys);

export const apiKeysQueryKey = (address: string | undefined) => ["apiKeys", address?.toLowerCase()] as const;

export type ApiKeysState =
  | { status: "loading" }
  | { status: "problem"; problem: Exclude<ApiKeyProblem, "scope" | "name">; retry: () => void }
  | { status: "ready"; keys: ApiKey[] };

/** The signed-in user's active keys. */
export function useApiKeys(): ApiKeysState {
  const { address, token } = useAtlasSession();
  const query = useQuery({
    queryKey: apiKeysQueryKey(address),
    queryFn: () => fetchApiKeys(atlasClient(token)),
    enabled: Boolean(token),
    retry: retryUnanswered,
  });

  if (query.isError) {
    const problem = classifyApiKeyError(query.error);
    return {
      status: "problem",
      // the list sends no input, so an input refusal is not one the user can act on
      problem: problem === "scope" || problem === "name" ? "unknown" : problem,
      retry: () => void query.refetch(),
    };
  }
  if (!query.data) return { status: "loading" };
  return { status: "ready", keys: query.data };
}
