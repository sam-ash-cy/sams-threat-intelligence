import {
  type AdminAuditList,
  type AdminMatchDecisionList,
  type AdminMatchDecisionRequest,
  type AdminMatchDecisionUndoRequest,
  type AdminMergeConflictList,
  type AdminPossibleMatchList,
  type AdminSourceList,
  type AdminSourceSkip,
  type AdminSourceSkipList,
  type AdminSuggestionDecisionRequest,
  type AdminSuggestionList,
  type AdminSyncStart,
  type AdminZeroDayLabelList,
  type AdminZeroDayLabelRequest,
  adminAuditListSchema,
  adminAuditQuerySchema,
  adminMatchDecisionListSchema,
  adminMergeConflictListSchema,
  adminPossibleMatchListSchema,
  adminSourceListSchema,
  adminSourceSkipListSchema,
  adminSuggestionBulkRejectResponseSchema,
  adminSuggestionListSchema,
  adminSyncStartSchema,
  adminZeroDayLabelListSchema,
} from "@sti/core";
import { sendAdminRequest } from "./admin-session-requests.ts";

/** The review queue, Sources and audit log under `/api/admin`. */

export async function readPossibleMatches(): Promise<AdminPossibleMatchList> {
  const response = await sendAdminRequest("/api/admin/review/matches");
  return adminPossibleMatchListSchema.parse(await response.json());
}

export async function decidePossibleMatch(
  csrfToken: string,
  body: AdminMatchDecisionRequest,
): Promise<void> {
  await sendAdminRequest("/api/admin/review/matches", { method: "POST", csrfToken, body });
}

export async function readMatchDecisions(): Promise<AdminMatchDecisionList> {
  const response = await sendAdminRequest("/api/admin/review/decisions");
  return adminMatchDecisionListSchema.parse(await response.json());
}

export async function undoMatchDecision(
  csrfToken: string,
  body: AdminMatchDecisionUndoRequest,
): Promise<void> {
  await sendAdminRequest("/api/admin/review/decisions/undo", { method: "POST", csrfToken, body });
}

export async function readMergeConflicts(): Promise<AdminMergeConflictList> {
  const response = await sendAdminRequest("/api/admin/review/merge-conflicts");
  return adminMergeConflictListSchema.parse(await response.json());
}

export async function readSourceSkips(): Promise<AdminSourceSkipList> {
  const response = await sendAdminRequest("/api/admin/review/source-skips");
  return adminSourceSkipListSchema.parse(await response.json());
}

export async function readZeroDayLabels(): Promise<AdminZeroDayLabelList> {
  const response = await sendAdminRequest("/api/admin/review/zero-days");
  return adminZeroDayLabelListSchema.parse(await response.json());
}

export async function setZeroDayLabel(
  csrfToken: string,
  body: AdminZeroDayLabelRequest,
): Promise<void> {
  await sendAdminRequest("/api/admin/review/zero-days", { method: "POST", csrfToken, body });
}

export async function removeZeroDayLabel(
  csrfToken: string,
  advisoryDisplayId: string,
): Promise<void> {
  await sendAdminRequest("/api/admin/review/zero-days/remove", {
    method: "POST",
    csrfToken,
    body: { advisoryDisplayId },
  });
}

export async function readAdminSources(): Promise<AdminSourceList> {
  const response = await sendAdminRequest("/api/admin/sources");
  return adminSourceListSchema.parse(await response.json());
}

export async function startSourceSync(
  csrfToken: string,
  sourceId: string,
): Promise<AdminSyncStart> {
  const response = await sendAdminRequest(
    `/api/admin/sources/${encodeURIComponent(sourceId)}/sync`,
    { method: "POST", csrfToken },
  );
  return adminSyncStartSchema.parse(await response.json());
}

/** The server's query schema, to check each value against before it is sent. */
interface QuerySchema {
  readonly shape: Record<string, { safeParse(value: unknown): { success: boolean } }>;
}

/** Whether a filter's text is set and one the server accepts, so `listQuery` sends it. */
export function isSentFilter(schema: QuerySchema, key: string, value: string): boolean {
  const field = schema.shape[key];
  return value.trim() !== "" && (field === undefined || field.safeParse(value).success);
}

/**
 * A list's query string: the page and the filters that are set. With `schema`, a value the
 * server would refuse, such as half a country code being typed, is left out, not sent.
 */
export function listQuery(query: Record<string, string | number>, schema?: QuerySchema): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === "" || value === 0) continue;
    const field = schema?.shape[key];
    if (field !== undefined && !field.safeParse(String(value)).success) continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/** One page of the audit log, by action, target text (`q`) and day range. */
export async function readAdminAudit(
  query: Record<string, string | number> = {},
): Promise<AdminAuditList> {
  const response = await sendAdminRequest(
    `/api/admin/audit${listQuery(query, adminAuditQuerySchema)}`,
  );
  return adminAuditListSchema.parse(await response.json());
}

export async function readWaitingSuggestions(): Promise<AdminSuggestionList> {
  const response = await sendAdminRequest("/api/admin/review/suggestions");
  return adminSuggestionListSchema.parse(await response.json());
}

export async function decideSuggestion(
  csrfToken: string,
  body: AdminSuggestionDecisionRequest,
): Promise<void> {
  await sendAdminRequest("/api/admin/review/suggestions", { method: "POST", csrfToken, body });
}

/** Rejects several Suggestions at once; answers how many were still waiting. */
export async function rejectSuggestions(csrfToken: string, ids: number[]): Promise<number> {
  const response = await sendAdminRequest("/api/admin/review/suggestions/reject", {
    method: "POST",
    csrfToken,
    body: { ids },
  });
  return adminSuggestionBulkRejectResponseSchema.parse(await response.json()).rejected;
}

/** Resolve re-checks a merge conflict on the next rebuild; dismiss hides it until it changes. */
export async function actOnMergeConflict(
  csrfToken: string,
  action: "resolve" | "dismiss",
  key: string,
): Promise<void> {
  await sendAdminRequest(`/api/admin/review/merge-conflicts/${action}`, {
    method: "POST",
    csrfToken,
    body: { key },
  });
}

/** Resolve forgets a skip; dismiss hides it until its reason changes. */
export async function actOnSourceSkip(
  csrfToken: string,
  action: "resolve" | "dismiss",
  skip: Pick<AdminSourceSkip, "sourceId" | "kind" | "key">,
): Promise<void> {
  await sendAdminRequest(`/api/admin/review/source-skips/${action}`, {
    method: "POST",
    csrfToken,
    body: { sourceId: skip.sourceId, kind: skip.kind, key: skip.key },
  });
}
