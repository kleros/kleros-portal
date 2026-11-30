"use client";

import { useQuery } from "@tanstack/react-query";
import { gql, type GraphQLClient } from "graphql-request";

import { atlasClient } from "@/lib/atlas/client";
import { atlasQueryKeys } from "@/lib/atlas/queryKeys";

import { useAtlasSession } from "@/hooks/useAtlasSession";

import { atlasErrorReference, classifyApiKeyError, retryUnanswered, type ApiKeyProblem } from "../utils/errors";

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

export const apiKeysQueryKey = atlasQueryKeys.apiKeys;

/** A problem with loading the list; the list sends no input, so the input refusals never apply. */
export type ListProblem = Exclude<ApiKeyProblem, "scope" | "name" | "gone">;

export type ApiKeysState =
  | { status: "loading" }
  | { status: "problem"; problem: ListProblem; reference?: string; retry: () => void }
  | { status: "ready"; keys: ApiKey[]; refreshFailed: boolean; retry: () => void };

/** The signed-in user's active keys; a failed refresh keeps the keys already loaded. */
export function useApiKeys(): ApiKeysState {
  const { address, token } = useAtlasSession();
  const query = useQuery({
    queryKey: apiKeysQueryKey(address),
    queryFn: () => fetchApiKeys(atlasClient(token)),
    enabled: Boolean(token),
    retry: retryUnanswered,
  });
  const retry = () => void query.refetch();

  // inside SignInGate a missing token means the stored one expired before kleros-app noticed
  if (!token) return { status: "problem", problem: "session", retry };
  if (query.data) return { status: "ready", keys: query.data, refreshFailed: query.isError, retry };
  if (query.isError) {
    const problem = classifyApiKeyError(query.error);
    return {
      status: "problem",
      problem: problem === "scope" || problem === "name" || problem === "gone" ? "server" : problem,
      reference: atlasErrorReference(query.error),
      retry,
    };
  }
  return { status: "loading" };
}
