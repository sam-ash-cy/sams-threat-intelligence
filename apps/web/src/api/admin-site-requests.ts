import { type AdminSiteSettings, adminSiteSettingsSchema } from "@sti/core";
import { sendAdminRequest } from "./admin-session-requests.ts";

const PATH = "/api/admin/site-settings";
const parse = async (response: Response) => adminSiteSettingsSchema.parse(await response.json());

export const readSiteSettings = async (): Promise<AdminSiteSettings> =>
  parse(await sendAdminRequest(PATH));

/** A new name, or null to go back to the default. */
export const saveSiteName = async (csrfToken: string, name: string | null) =>
  parse(await sendAdminRequest(`${PATH}/name`, { method: "PUT", csrfToken, body: { name } }));

export const saveSiteLogo = async (csrfToken: string, file: File) =>
  parse(await sendAdminRequest(`${PATH}/logo`, { method: "PUT", csrfToken, body: file }));

export const resetSiteLogo = async (csrfToken: string) =>
  parse(await sendAdminRequest(`${PATH}/logo`, { method: "DELETE", csrfToken }));
