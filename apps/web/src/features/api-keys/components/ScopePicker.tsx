"use client";

import { Checkbox } from "@kleros/ui-components-library";

import { cn } from "@/utils/cn";

import type { Scope } from "../scopes";

// The library draws the unchecked box in the Stroke token, under WCAG 1.4.11's 3:1. The label's ::after covers the
// card, so a press anywhere on it toggles the box.
const CHECKBOX_CLASS = cn(
  "text-sm font-semibold outline-none after:absolute after:inset-0 after:content-['']",
  "[&:not([data-selected])>div]:border-klerosUIComponentsSecondaryText",
);

const CARD_CLASS = cn(
  "border-klerosUIComponentsStroke rounded-base relative flex min-w-0 flex-col gap-1 border p-3",
  "transition-colors duration-150 hover:border-klerosUIComponentsSecondaryText",
  "has-[[data-selected]]:border-klerosUIComponentsPrimaryBlue has-[[data-selected]]:bg-klerosUIComponentsMediumBlue",
  "has-[[data-focus-visible]]:outline-klerosUIComponentsPrimaryBlue has-[[data-focus-visible]]:outline-2",
  "has-[[data-focus-visible]]:outline-offset-2 has-[[data-disabled]]:opacity-60",
);

interface ScopePickerProps {
  scopes: readonly Scope[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  isDisabled?: boolean;
  /** Id of the element that describes a problem with the choice. */
  errorId?: string;
}

/** Offers each self-grantable scope of `scopes` as a checkbox card; the rest are left out. */
export function ScopePicker({ scopes, value, onChange, isDisabled, errorId }: ScopePickerProps) {
  const offered = scopes.filter((scope) => scope.selfGrantable);

  return (
    <fieldset aria-describedby={errorId} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">
        Scopes <span className="text-klerosUIComponentsSecondaryText font-normal">· what the key may upload to</span>
      </legend>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-2">
        {offered.map((scope) => (
          <li key={scope.id} className={CARD_CLASS}>
            <Checkbox
              small
              className={CHECKBOX_CLASS}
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
