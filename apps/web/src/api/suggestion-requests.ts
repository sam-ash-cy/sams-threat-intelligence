import { type SuggestionResponse, suggestionResponseSchema } from "@sti/core";
import { sendAdminRequest } from "./admin-session-requests.ts";

/**
 * Sends a Visitor's Suggestion to `POST /api/suggestions` (ADR-0067). It needs
 * no session; `sendAdminRequest` is only the shared JSON sender.
 */
export async function sendSuggestion(body: {
  kind: string;
  productName: string;
  productSlug?: string;
  details: string;
  website: string;
}): Promise<SuggestionResponse> {
  const response = await sendAdminRequest("/api/suggestions", { method: "POST", body });
  return suggestionResponseSchema.parse(await response.json());
}
