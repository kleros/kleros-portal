import type { Scope } from "../api/get-scopes";

const groupOf = (scope: string) => scope.split(":").slice(0, 2).join(":");

/** The action word of a `resource:action` group, capitalised. */
export const headingOf = (group: string) => {
  const action = group.split(":").at(-1)!;
  return action.charAt(0).toUpperCase() + action.slice(1);
};

/** Splits `scopes` by the `resource:action` of their ids, in the order each group first appears. */
export function groupScopes(scopes: readonly Scope[]): Map<string, Scope[]> {
  const groups = new Map<string, Scope[]>();
  for (const scope of scopes) {
    const group = groupOf(scope.scope);
    groups.set(group, [...(groups.get(group) ?? []), scope]);
  }
  return groups;
}
