import type { Metadata } from "next";

import ApiKeysPage from "./_components/ApiKeysPage";

export const metadata: Metadata = { title: "API keys" };

export default function Page() {
  return <ApiKeysPage />;
}
