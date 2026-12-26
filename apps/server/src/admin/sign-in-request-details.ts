import type { Context } from "hono";
import { clientIp } from "../api/limit-requests-per-ip.ts";

const USER_AGENT_MAX = 512;
const ACCEPT_LANGUAGE_MAX = 128;
const CF_RAY = /^[0-9a-f]{1,32}(-[A-Z]{3})?$/;
const COUNTRY = /^[A-Z]{2}$/;

/**
 * What the sign-in log keeps about the request: the client's IP, browser and
 * country, and the path. Never a cookie, header token or body. Cloudflare's
 * headers count only behind the trusted proxy, as anyone can send them otherwise.
 */
export function signInRequestDetails(c: Context, trustedProxyIpHeader: string | undefined) {
  const behindProxy = trustedProxyIpHeader !== undefined;
  const country = behindProxy ? c.req.header("cf-ipcountry")?.toUpperCase() : undefined;
  const cfRay = behindProxy ? c.req.header("cf-ray") : undefined;
  return {
    ip: clientIp(c, trustedProxyIpHeader),
    userAgent: c.req.header("user-agent")?.slice(0, USER_AGENT_MAX) ?? null,
    acceptLanguage: c.req.header("accept-language")?.slice(0, ACCEPT_LANGUAGE_MAX) ?? null,
    country: country !== undefined && COUNTRY.test(country) ? country : null,
    cfRay: cfRay !== undefined && CF_RAY.test(cfRay) ? cfRay : null,
    method: c.req.method,
    path: c.req.path.slice(0, 200),
  };
}
