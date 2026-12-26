import {
  type AdminSignInList,
  type AdminSignInSummary,
  adminSignInListSchema,
  adminSignInQuerySchema,
  adminSignInSummarySchema,
} from "@sti/core";
import { listQuery } from "./admin-review-requests.ts";
import { sendAdminRequest } from "./admin-session-requests.ts";

/** One page of the Admin sign-in log, by event, IP text, country and day range. */
export async function readAdminSignIns(
  query: Record<string, string | number>,
): Promise<AdminSignInList> {
  const response = await sendAdminRequest(
    `/api/admin/sign-ins${listQuery(query, adminSignInQuerySchema)}`,
  );
  return adminSignInListSchema.parse(await response.json());
}

/** The sign-in before this one, and the failed attempts since, for the banner. */
export async function readAdminSignInSummary(): Promise<AdminSignInSummary> {
  const response = await sendAdminRequest("/api/admin/sign-ins/summary");
  return adminSignInSummarySchema.parse(await response.json());
}
