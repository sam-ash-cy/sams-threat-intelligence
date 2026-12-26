/** The Admin area's React Query keys, shared by its pages and the "Needs attention" block. */
export const ADMIN_KEYS = {
  session: ["admin-session"],
  matches: ["admin", "review", "matches"],
  decisions: ["admin", "review", "decisions"],
  threatLinks: ["admin", "review", "threat-links"],
  mergeConflicts: ["admin", "review", "merge-conflicts"],
  sourceSkips: ["admin", "review", "source-skips"],
  zeroDays: ["admin", "review", "zero-days"],
  suggestions: ["admin", "review", "suggestions"],
  relations: ["admin", "threat-relations"],
  sources: ["admin", "sources"],
  audit: ["admin", "audit"],
  signIns: ["admin", "sign-ins"],
  signInSummary: ["admin", "sign-in-summary"],
  siteSettings: ["admin", "site-settings"],
} as const;
