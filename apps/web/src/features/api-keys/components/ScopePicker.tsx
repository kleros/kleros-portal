"use client";

import { Checkbox } from "@kleros/ui-components-library";

import type { Scope } from "../scopes";

interface ScopePickerProps {
  scopes: readonly Scope[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  isDisabled?: boolean;
  /** Id of the element that describes a problem with the choice. */
  errorId?: string;
}

/** Offers each self-grantable scope of `scopes` as a checkbox; the rest are left out. */
export function ScopePicker({ scopes, value, onChange, isDisabled, errorId }: ScopePickerProps) {
  const offered = scopes.filter((scope) => scope.selfGrantable);

  return (
    <fieldset aria-describedby={errorId} className="flex min-w-0 flex-col gap-3">
      <legend className="mb-3 text-sm font-semibold">Scopes</legend>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3">
        {offered.map((scope) => (
          <li key={scope.id} className="flex min-w-0 flex-col gap-1">
            <Checkbox
              small
              label={scope.label}
              isSelected={value.includes(scope.id)}
              isDisabled={isDisabled}
              onChange={(selected) =>
                onChange(selected ? [...value, scope.id] : value.filter((entry) => entry !== scope.id))
              }
            />
            <p className="text-klerosUIComponentsSecondaryText pl-7 text-xs leading-4 break-words">
              {scope.description}
            </p>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
