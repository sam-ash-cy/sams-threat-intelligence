export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** The time `days` whole days before `now`. */
export const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

/** A time's UTC day as `YYYY-MM-DD`, as the site, its CSV files and its feeds write dates. */
export const utcDay = (time: Date) => time.toISOString().slice(0, 10);
