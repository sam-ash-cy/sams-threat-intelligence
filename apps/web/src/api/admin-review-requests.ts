import {
  type AdminAuditList,
  type AdminMatchDecisionList,
  type AdminMatchDecisionRequest,
  type AdminMatchDecisionUndoRequest,
  type AdminPossibleMatchList,
  type AdminSourceList,
  type AdminSyncStart,
  adminAuditListSchema,
  adminMatchDecisionListSchema,
  adminPossibleMatchListSchema,
  adminSourceListSchema,
  adminSyncStartSchema,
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
