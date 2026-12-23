"use client";

import { useQuery } from "@tanstack/react-query";
import { gql } from "graphql-request";
import * as v from "valibot";

import { atlasClient } from "@/lib/atlas/client";

import { atlasErrorReference, classifyApiKeyError } from "../utils/errors";

const ScopeSchema = v.object({ scope: v.string(), description: v.string() });

const AnswerSchema = v.object({ selfGrantableScopes: v.array(ScopeSchema) });

/** A scope a user may put on their own key, as Atlas describes it. */
export type Scope = v.InferOutput<typeof ScopeSchema>;

type ScopesState =
  | { status: "loading" }
  | { status: "failed"; problem: "server" | "offline"; reference?: string; retry: () => void }
  | { status: "ready"; scopes: Scope[] };

const SELF_GRANTABLE_SCOPES = gql`
  query SelfGrantableScopes {
    selfGrantableScopes {
      scope
      description
    }
  }
`;

/** The scopes Atlas lets a user grant to their own key; a failed attempt fails the answer until an attempt succeeds. */
export function useSelfGrantableScopes(): ScopesState {
  const query = useQuery({
    queryKey: ["selfGrantableScopes"],
    queryFn: () =>
      atlasClient()
        .request<unknown>(SELF_GRANTABLE_SCOPES)
        .then((data) => v.parse(AnswerSchema, data).selfGrantableScopes),
    retry: false,
  });

  if (query.isError)
    return {
      status: "failed",
      problem: classifyApiKeyError(query.error) === "offline" ? "offline" : "server",
      reference: atlasErrorReference(query.error),
      retry: () => void query.refetch(),
    };
  if (query.data) return { status: "ready", scopes: query.data };
  return { status: "loading" };
}
