"use client";

import { useQuery } from "@tanstack/react-query";
import { gql } from "graphql-request";

import { atlasClient } from "@/lib/atlas/client";

import { retryUnanswered } from "../utils/errors";

/** A scope a user may put on their own key, as Atlas describes it. */
export interface Scope {
  scope: string;
  description: string;
}

const SELF_GRANTABLE_SCOPES = gql`
  query SelfGrantableScopes {
    selfGrantableScopes {
      scope
      description
    }
  }
`;

/** The scopes Atlas lets a user grant to their own key. */
export const useSelfGrantableScopes = () =>
  useQuery({
    queryKey: ["selfGrantableScopes"],
    queryFn: () =>
      atlasClient()
        .request<{ selfGrantableScopes: Scope[] }>(SELF_GRANTABLE_SCOPES)
        .then((data) => data.selfGrantableScopes),
    retry: retryUnanswered,
  });
