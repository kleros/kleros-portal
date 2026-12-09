"use client";

import { useId, useState } from "react";

import { Checkbox } from "@kleros/ui-components-library";

import { cn } from "@/utils/cn";

import type { Scope } from "../api/get-scopes";

// The library draws the unchecked box in the Stroke token, under WCAG 1.4.11's 3:1, and styles no focus.
const BOX_CLASS = "[&:not([data-selected])>div]:border-klerosUIComponentsSecondaryText";

const STRETCHED_HIT_AREA = "after:absolute after:inset-0 after:content-['']";

const CHECKBOX_CLASS = cn("text-sm outline-none", STRETCHED_HIT_AREA, BOX_CLASS);

const CARD_CLASS = cn(
  "border-klerosUIComponentsStroke rounded-base relative flex min-w-0 items-center border px-3 py-2",
  "transition-colors duration-150 hover:border-klerosUIComponentsSecondaryText",
  "has-[[data-selected]]:border-klerosUIComponentsPrimaryBlue has-[[data-selected]]:bg-klerosUIComponentsMediumBlue",
  "has-[[data-focus-visible]]:outline-klerosUIComponentsPrimaryBlue has-[[data-focus-visible]]:outline-2",
  "has-[[data-focus-visible]]:outline-offset-2 has-[[data-disabled]]:opacity-60",
);

const FOCUS_RING = cn(
  "data-focus-visible:outline-klerosUIComponentsPrimaryBlue rounded-base data-focus-visible:outline-2",
  "data-focus-visible:outline-offset-2",
);

interface ScopePickerProps {
  scopes: readonly Scope[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  isDisabled?: boolean;
  /** Id of the element that describes a problem with the choice. */
  errorId?: string;
}

const groupOf = (scope: string) => scope.split(":").slice(0, 2).join(":");

const headingOf = (group: string) => {
  const action = group.split(":").at(-1)!;
  return action.charAt(0).toUpperCase() + action.slice(1);
};

/** Offers each of `scopes` as a checkbox, grouped by `resource:action`. */
export function ScopePicker({ scopes, value, onChange, isDisabled, errorId }: ScopePickerProps) {
  const groups = new Map<string, Scope[]>();
  for (const scope of scopes) {
    const group = groupOf(scope.scope);
    groups.set(group, [...(groups.get(group) ?? []), scope]);
  }

  return (
    <fieldset aria-describedby={errorId} className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-semibold">
        Scopes <span className="text-klerosUIComponentsSecondaryText font-normal">· what the key may do</span>
      </legend>
      {[...groups].map(([group, members]) => (
        <ScopeGroup
          key={group}
          label={headingOf(group)}
          scopes={members}
          value={value}
          onChange={onChange}
          isDisabled={isDisabled}
        />
      ))}
    </fieldset>
  );
}

interface ScopeGroupProps extends Omit<ScopePickerProps, "scopes" | "errorId"> {
  label: string;
  scopes: Scope[];
}

/** One group's scopes under a checkbox that selects or clears them all, and a toggle that hides them. */
function ScopeGroup({ label, scopes, value, onChange, isDisabled }: ScopeGroupProps) {
  const [open, setOpen] = useState(true);
  const listId = useId();
  const ids = scopes.map((scope) => scope.scope);
  const picked = ids.filter((id) => value.includes(id)).length;
  const toggle = (id: string, selected: boolean) =>
    onChange(selected ? [...value, id] : value.filter((entry) => entry !== id));

  return (
    <div className="border-klerosUIComponentsStroke rounded-base flex flex-col border">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
        {scopes.length > 1 ? (
          <Checkbox
            small
            className={cn("text-sm font-semibold", BOX_CLASS, FOCUS_RING)}
            label={label}
            isSelected={picked === ids.length}
            isIndeterminate={picked > 0 && picked < ids.length}
            isDisabled={isDisabled}
            onChange={(selected) =>
              onChange(selected ? [...new Set([...value, ...ids])] : value.filter((entry) => !ids.includes(entry)))
            }
          />
        ) : (
          <span className="text-sm font-semibold">{label}</span>
        )}
        <span className="text-klerosUIComponentsSecondaryText text-xs tabular-nums">
          {picked} of {ids.length}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
          className="text-klerosUIComponentsPrimaryBlue focus-visible:outline-klerosUIComponentsPrimaryBlue rounded-base ml-auto text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {open ? "Hide" : "Show"} {label.toLowerCase()}
        </button>
      </div>
      <ul
        id={listId}
        hidden={!open}
        className="border-klerosUIComponentsStroke grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-2 border-t p-3"
      >
        {scopes.map((scope) => (
          <li key={scope.scope} className={CARD_CLASS}>
            <Checkbox
              small
              className={CHECKBOX_CLASS}
              label={scope.description || scope.scope}
              isSelected={value.includes(scope.scope)}
              isDisabled={isDisabled}
              onChange={(selected) => toggle(scope.scope, selected)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
