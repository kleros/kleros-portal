"use client";

import Link from "next/link";

import { Button } from "@kleros/ui-components-library";

import { paths } from "@/config/paths";

import type { ApiKeyProblem } from "../utils/errors";

type NoticeProblem = Exclude<ApiKeyProblem, "scope" | "name">;

const COPY: Record<NoticeProblem, { title: string; body: string; link?: string }> = {
  registration: {
    title: "Add an email first",
    body: "API keys belong to a Kleros account, and an account starts with your email.",
    link: "Add your email",
  },
  verification: {
    title: "Confirm your email first",
    body: "Open the link we emailed you. You can send a new one from your email settings.",
    link: "Confirm your email",
  },
  unsupported: {
    title: "API keys are not available yet",
    body: "Check back soon: this page starts working as soon as they are switched on.",
  },
  session: {
    title: "Your session ended",
    body: "Reload the page and sign in again to manage your keys.",
  },
  unknown: {
    title: "Your keys did not load",
    body: "Check your connection. Nothing was changed.",
  },
};

interface ApiKeyNoticeProps {
  problem: NoticeProblem;
  retry?: () => void;
}

/** Why keys cannot be managed right now, and the next step. */
export function ApiKeyNotice({ problem, retry }: ApiKeyNoticeProps) {
  const { title, body, link } = COPY[problem];

  return (
    <div
      role="alert"
      className="border-klerosUIComponentsStroke bg-klerosUIComponentsWhiteBackground rounded-base flex flex-col items-start gap-3 border p-4 sm:p-6"
    >
      <p className="text-base font-semibold">{title}</p>
      <p className="text-klerosUIComponentsSecondaryText text-sm leading-5">{body}</p>
      {link ? (
        <Link
          href={paths.notifications.getHref()}
          className="text-klerosUIComponentsPrimaryBlue text-sm font-semibold underline-offset-4 hover:underline"
        >
          {link}
        </Link>
      ) : null}
      {problem === "unknown" && retry ? <Button small text="Try again" onPress={retry} /> : null}
    </div>
  );
}
