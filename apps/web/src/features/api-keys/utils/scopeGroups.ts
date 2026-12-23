import type { Scope } from "../api/get-scopes";

const productOf = (scope: string) => scope.split(":")[0]!;

/** `court-v2` becomes "Court V2". */
export const headingOf = (product: string) =>
  product
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

/** Splits `scopes` by the product that starts their ids, in the order each product first appears. */
export function groupScopes(scopes: readonly Scope[]): Map<string, Scope[]> {
  const groups = new Map<string, Scope[]>();
  for (const scope of scopes) {
    const product = productOf(scope.scope);
    groups.set(product, [...(groups.get(product) ?? []), scope]);
  }
  return groups;
}
