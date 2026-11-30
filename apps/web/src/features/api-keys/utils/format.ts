const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

/** A key's creation date as "Nov 30, 2026". */
export const formatCreatedAt = (iso: string) => DATE.format(new Date(iso));
