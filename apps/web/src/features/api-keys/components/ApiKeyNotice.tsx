"use client";

import Link from "next/link";
import { useContext } from "react";

import { Button } from "@kleros/ui-components-library";

import { SessionContext } from "@/components/providers/SessionContext";

import { paths } from "@/config/paths";

import type { ListProblem } from "../api/get-api-keys";

const COPY: Record<ListProblem, { title: string; body: string; link?: string }> = {
  registration: {
    title: "Add an email first",
    body: "API keys belong to a Kleros account, and an account starts with your email.",
    link: "Add your email",
  },
  verification: {
    title: "Confirm your email first",
    body: "Keys can't be created, and existing keys don't work, until you open the link we emailed you. You can send a new one from your email settings.",
    link: "Confirm your email",
  },
  unsupported: {
    title: "API keys are not available yet",
    body: "Check back soon: this page starts working as soon as they are switched on.",
  },
  session: {
    title: "Your session ended",
    body: "Sign in again to manage your keys. Nothing was changed.",
  },
  server: {
    title: "Your keys did not load",
    body: "Atlas could not answer. Nothing was changed. Try again in a minute.",
  },
  offline: {
    title: "Your keys did not load",
    body: "Check your connection. Nothing was changed.",
  },
};

interface ApiKeyNoticeProps {
  problem: ListProblem;
  retry?: () => void;
  /** Atlas's error code and timestamp, for support. */
  reference?: string;
}

/** Why keys cannot be managed right now, and the next step. */
export function ApiKeyNotice({ problem, retry, reference }: ApiKeyNoticeProps) {
  const { title, body, link } = COPY[problem];
  const signOut = useContext(SessionContext)?.signOut;

  return (
    <div
      role="alert"
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col items-start gap-3 border p-4 sm:p-6"
    >
      <p className="text-base font-semibold">{title}</p>
      <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">{body}</p>
      {reference ? (
        <p className="text-klerosUIComponentsSecondaryText font-mono text-xs break-all">
          If it keeps happening, send support: {reference}
        </p>
      ) : null}
      {link ? (
        <Link
          href={paths.notifications.getHref()}
          className="text-klerosUIComponentsPrimaryBlue text-sm font-semibold underline-offset-4 hover:underline"
        >
          {link}
        </Link>
      ) : null}
      {(problem === "server" || problem === "offline") && retry ? (
        <Button small text="Try again" onPress={retry} />
      ) : null}
      {problem === "session" && signOut ? <Button small text="Sign in again" onPress={signOut} /> : null}
    </div>
  );
}
