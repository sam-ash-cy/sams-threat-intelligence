import {
  type AdminAssessedRelationList,
  type AdminAssessedRelationRemove,
  type AdminAssessedRelationRequest,
  type AdminThreatLinkCandidateList,
  type AdminThreatLinkDecisionRequest,
  adminAssessedRelationListSchema,
  adminThreatLinkCandidateListSchema,
} from "@sti/core";
import { sendAdminRequest } from "./admin-session-requests.ts";

/** The Admin's assessed threat relations and threat link review under `/api/admin` (ADR-0052). */

export async function readAssessedRelations(): Promise<AdminAssessedRelationList> {
  const response = await sendAdminRequest("/api/admin/threat-relations");
  return adminAssessedRelationListSchema.parse(await response.json());
}

export async function saveAssessedRelation(
  csrfToken: string,
  body: AdminAssessedRelationRequest,
): Promise<void> {
  await sendAdminRequest("/api/admin/threat-relations", { method: "POST", csrfToken, body });
}

export async function removeAssessedRelation(
  csrfToken: string,
  body: AdminAssessedRelationRemove,
): Promise<void> {
  await sendAdminRequest("/api/admin/threat-relations/remove", {
    method: "POST",
    csrfToken,
    body,
  });
}

export async function readThreatLinkCandidates(): Promise<AdminThreatLinkCandidateList> {
  const response = await sendAdminRequest("/api/admin/review/threat-links");
  return adminThreatLinkCandidateListSchema.parse(await response.json());
}

export async function decideThreatLink(
  csrfToken: string,
  body: AdminThreatLinkDecisionRequest,
): Promise<void> {
  await sendAdminRequest("/api/admin/review/threat-links", { method: "POST", csrfToken, body });
}
