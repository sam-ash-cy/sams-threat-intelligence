import { z } from "zod";
import { isoDateTime, slugSchema } from "./api-fields.ts";

/**
 * Suggestions (ADR-0015, ADR-0016, ADR-0065): a Visitor asks for a new
 * Product, or an Identifier, feed or correction for a tracked one. Nothing
 * personal is asked for or kept, not even the IP address; each waits for the
 * Admin in the review queue.
 */

export const SUGGESTION_KINDS = ["product", "identifier", "feed", "correction"] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

export const SUGGESTION_DECISIONS = ["accepted", "rejected"] as const;

/** Most characters of free text a Suggestion keeps (ADR-0022: size-limited). */
export const MAX_SUGGESTION_DETAILS = 2_000;

/** Trimmed text of 1 to `max` characters with no control characters. */
const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "must have no control characters");

/**
 * `POST /api/suggestions`. `productSlug` names the tracked Product an
 * Identifier, feed or correction is for. `website` is the spam trap: hidden
 * from people, so only a bot fills it (ADR-0015).
 */
export const suggestionRequestSchema = z
  .strictObject({
    kind: z.enum(SUGGESTION_KINDS),
    productName: plainText(100),
    productSlug: slugSchema.optional(),
    details: z
      .string()
      .trim()
      .max(MAX_SUGGESTION_DETAILS)
      // Tabs and newlines are fine in free text; other control characters are not.
      .regex(/^[^\0-\x08\x0b-\x1f\x7f-\x9f]*$/, "must have no control characters")
      .default(""),
    website: z.string().max(200).default(""),
  })
  .refine((s) => s.kind === "product" || s.productSlug !== undefined, {
    message: "name the tracked Product it is for",
    path: ["productSlug"],
  });
export type SuggestionRequest = z.output<typeof suggestionRequestSchema>;

/** Received, or a new Product that is already tracked, linked instead of queued. */
export const suggestionResponseSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("received") }),
  z.strictObject({ result: z.literal("already-tracked"), productSlug: z.string() }),
]);
export type SuggestionResponse = z.output<typeof suggestionResponseSchema>;

/** `GET /api/admin/review/suggestions`: the Suggestions waiting, oldest first. */
export const adminSuggestionListSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.number().int(),
      kind: z.enum(SUGGESTION_KINDS),
      productName: z.string(),
      productSlug: z.string().nullable(),
      details: z.string(),
      suggestedAt: isoDateTime,
    }),
  ),
});
export type AdminSuggestionList = z.output<typeof adminSuggestionListSchema>;

/** `POST /api/admin/review/suggestions`: accept or reject one Suggestion. */
export const adminSuggestionDecisionRequestSchema = z.strictObject({
  id: z.number().int().positive(),
  decision: z.enum(SUGGESTION_DECISIONS),
});
export type AdminSuggestionDecisionRequest = z.output<typeof adminSuggestionDecisionRequestSchema>;
