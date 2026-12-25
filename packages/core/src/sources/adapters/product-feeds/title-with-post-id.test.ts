import { expect, test } from "bun:test";
import { titleWithPostId } from "./title-with-post-id.ts";

test("a post ID in the link goes in front of a generic title", () => {
  expect(
    titleWithPostId(
      "Siemens SIMATIC S7 PLCs Web Server",
      "https://www.cisa.gov/news-events/ics-advisories/icsa-26-349-13",
    ),
  ).toBe("ICSA-26-349-13: Siemens SIMATIC S7 PLCs Web Server");
  expect(
    titleWithPostId(
      "Authorization bypass through user-controlled key",
      "https://fortiguard.fortinet.com/psirt/FG-IR-26-235",
    ),
  ).toBe("FG-IR-26-235: Authorization bypass through user-controlled key");
});

test("a title that already names its ID, or a link with no ID, stays as it is", () => {
  expect(
    titleWithPostId("FG-IR-26-235 fixed", "https://fortiguard.fortinet.com/psirt/FG-IR-26-235"),
  ).toBe("FG-IR-26-235 fixed");
  expect(titleWithPostId("PHP 8.4.1 released", "https://www.php.net/releases/8_4_1.php")).toBe(
    "PHP 8.4.1 released",
  );
  expect(titleWithPostId("A guide", "https://www.cisa.gov/news/guide-to-patching")).toBe("A guide");
  expect(titleWithPostId("Release 2.1", "https://example.com/blog/2024/05/12")).toBe("Release 2.1");
  expect(titleWithPostId("8.4.1", "https://example.com/php-8-4-1")).toBe("8.4.1");
  expect(titleWithPostId("May news", "https://example.com/news-2024-05-12")).toBe("May news");
  expect(titleWithPostId("No link", "")).toBe("No link");
  expect(titleWithPostId("Bad escape", "https://example.com/news/100%ZZ")).toBe("Bad escape");
});
