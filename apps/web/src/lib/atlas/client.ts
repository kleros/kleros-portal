import { GraphQLClient } from "graphql-request";
import * as v from "valibot";

import { env } from "@/config/env";

/** A client for Atlas's GraphQL endpoint, authenticated when `token` is given. */
export const atlasClient = (token?: string) =>
  new GraphQLClient(`${env.ATLAS_URI}/graphql`, {
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
  });

const AtlasFailure = v.object({
  response: v.object({ errors: v.looseTuple([v.object({ message: v.string() })]) }),
});

/** The first GraphQL error message of a graphql-request failure, else the error's own message. */
export function atlasErrorMessage(error: unknown): string {
  const failure = v.safeParse(AtlasFailure, error);
  if (failure.success) return failure.output.response.errors[0].message;
  return error instanceof Error ? error.message : "Unknown error";
}
