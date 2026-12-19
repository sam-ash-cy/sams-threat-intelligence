import { describe, expect, test } from "bun:test";
import { checkPublicHttpsUrl } from "./check-public-url.ts";

describe("checkPublicHttpsUrl (SSRF, ADR-0022)", () => {
  test.each([
    "https://www.php.net/releases/feed.php",
    "https://wordpress.org/news/category/security/feed/",
  ])("accepts %s", (url) => {
    expect(checkPublicHttpsUrl(url).ok).toBeTrue();
  });

  test.each([
    ["not a url", "is not a valid URL"],
    ["http://www.php.net/feed", "must use https"],
    ["file:///etc/passwd", "must use https"],
    ["https://user:pw@example.com/", "must not contain credentials"],
    ["https://example.com:8443/", "must use the default https port"],
    ["https://127.0.0.1/", "must use a host name, not an IP address"],
    ["https://127.1/", "must use a host name, not an IP address"],
    ["https://0x7f000001/", "must use a host name, not an IP address"],
    ["https://2130706433/", "must use a host name, not an IP address"],
    ["https://[::1]/", "must use a host name, not an IP address"],
    ["https://169.254.169.254/latest/meta-data", "must use a host name, not an IP address"],
    ["https://localhost/", "must use a fully qualified public host name"],
    ["https://intranet/", "must use a fully qualified public host name"],
    ["https://api.localhost/", "must not point at a local or internal host"],
    ["https://printer.local/", "must not point at a local or internal host"],
    ["https://metadata.google.internal/", "must not point at a local or internal host"],
    ["https://localhost./x", "must use a fully qualified public host name"],
    ["https://foo.internal./x", "must not point at a local or internal host"],
    ["https://metadata.google.internal./", "must not point at a local or internal host"],
    ["https://127.0.0.1./", "must use a host name, not an IP address"],
  ])("rejects %s", (url, reason) => {
    expect(checkPublicHttpsUrl(url)).toEqual({ ok: false, reason });
  });
});
