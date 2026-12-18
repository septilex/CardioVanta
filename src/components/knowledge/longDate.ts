const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-12-18" as "18 December 2026". */
export const longDate = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));
