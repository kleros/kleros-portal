import type { Metadata } from "next";

import OAuthLoginPage from "./_components/OAuthLoginPage";

export const metadata: Metadata = {
  title: "Sign in for your AI client",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <OAuthLoginPage />;
}
