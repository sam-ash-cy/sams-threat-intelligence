import {
  type AdminAuditList,
  type AdminMatchDecisionList,
  type AdminMatchDecisionRequest,
  type AdminMatchDecisionUndoRequest,
  type AdminMergeConflictList,
  type AdminPossibleMatchList,
  type AdminSourceList,
  type AdminSourceSkipList,
  type AdminSuggestionDecisionRequest,
  type AdminSuggestionList,
  type AdminSyncStart,
  type AdminZeroDayLabelList,
  type AdminZeroDayLabelRequest,
  adminAuditListSchema,
  adminMatchDecisionListSchema,
  adminMergeConflictListSchema,
  adminPossibleMatchListSchema,
  adminSourceListSchema,
  adminSourceSkipListSchema,
  adminSuggestionListSchema,
  adminSyncStartSchema,
  adminZeroDayLabelListSchema,
} from "@sti/core";
import { sendAdminRequest } from "./admin-session-requests.ts";

/** The review queue, Sources and audit log under `/api/admin` (ADR-0051, ADR-0063). */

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

export async function readAdminAudit(): Promise<AdminAuditList> {
  const response = await sendAdminRequest("/api/admin/audit");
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
