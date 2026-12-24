import { z } from "zod";
import { MATCH_DECISIONS } from "../domain/identifier.ts";
import { THREAT_RELATION_TYPE_PATTERN } from "../domain/threat-profile.ts";
import { advisoryIdSchema, isoDateTime, sourceIdSchema } from "./api-fields.ts";
import { threatProfileExternalIdSchema, threatProfileLinkSchema } from "./threat-profile-api.ts";

/**
 * The Admin's threat profile work (ADR-0052), under `/api/admin`, behind the
 * session and CSRF token (ADR-0022):
 *
 *   GET  /threat-relations          the Admin's `assessed` relations
 *   POST /threat-relations          { from, to, type, reason } adds or rewords one
 *   POST /threat-relations/remove   { from, to, type } removes one
 *   GET  /review/threat-links       Advisories and Bulletins that mention a profile's ATT&CK ID
 *   POST /review/threat-links       { profile, target, decision } confirms or rejects one
 */

export const MAX_ASSESSED_REASON_CHARACTERS = 1000;

export const threatProfileRefSchema = z.strictObject({
  sourceId: sourceIdSchema,
  externalId: threatProfileExternalIdSchema,
});
export type ThreatProfileRef = z.output<typeof threatProfileRefSchema>;

const relationKey = {
  from: threatProfileRefSchema,
  to: threatProfileRefSchema,
  type: z.string().regex(THREAT_RELATION_TYPE_PATTERN, "must be lower-case words with hyphens"),
};
const notToItself = (r: { from: ThreatProfileRef; to: ThreatProfileRef }) =>
  r.from.sourceId !== r.to.sourceId || r.from.externalId !== r.to.externalId;

/** `POST /api/admin/threat-relations`. */
export const adminAssessedRelationRequestSchema = z
  .strictObject({
    ...relationKey,
    /** Why the Admin states it; plain text, shown escaped. */
    reason: z.string().trim().min(1).max(MAX_ASSESSED_REASON_CHARACTERS),
  })
  .refine(notToItself, { message: "a profile cannot relate to itself", path: ["to"] });
export type AdminAssessedRelationRequest = z.output<typeof adminAssessedRelationRequestSchema>;

/** `POST /api/admin/threat-relations/remove`. */
export const adminAssessedRelationRemoveSchema = z.strictObject(relationKey);
export type AdminAssessedRelationRemove = z.output<typeof adminAssessedRelationRemoveSchema>;

/** `GET /api/admin/threat-relations`. */
export const adminAssessedRelationListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      from: threatProfileLinkSchema,
      to: threatProfileLinkSchema,
      type: z.string(),
      reason: z.string(),
    }),
  ),
});
export type AdminAssessedRelationList = z.output<typeof adminAssessedRelationListSchema>;

/** An Advisory by display ID, or a Bulletin by its row ID. */
export const threatLinkTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("advisory"), displayId: advisoryIdSchema }),
  z.strictObject({ kind: z.literal("bulletin"), id: z.number().int().positive() }),
]);
export type ThreatLinkTarget = z.output<typeof threatLinkTargetSchema>;

/** `GET /api/admin/review/threat-links`: mentions waiting for a decision. */
export const adminThreatLinkCandidateListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      profile: threatProfileLinkSchema,
      target: threatLinkTargetSchema,
      /** The Advisory's or Bulletin's title. */
      title: z.string(),
      publishedAt: isoDateTime.nullable(),
    }),
  ),
});
export type AdminThreatLinkCandidateList = z.output<typeof adminThreatLinkCandidateListSchema>;

/** `POST /api/admin/review/threat-links`. */
export const adminThreatLinkDecisionRequestSchema = z.strictObject({
  profile: threatProfileRefSchema,
  target: threatLinkTargetSchema,
  decision: z.enum(MATCH_DECISIONS),
});
export type AdminThreatLinkDecisionRequest = z.output<typeof adminThreatLinkDecisionRequestSchema>;
