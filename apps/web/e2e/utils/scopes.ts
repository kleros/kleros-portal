import { SCOPE_CATALOG } from "@kleros-portal/mock-atlas";

export const GRANTABLE = SCOPE_CATALOG.filter((entry) => entry.selfGrantable);
