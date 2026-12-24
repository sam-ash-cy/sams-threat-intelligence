import { describe, expect, test } from "bun:test";
import { runSourceWithFakeNetwork } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import { feedBulletinPayloadSchema } from "./feed-bulletin-payload.ts";
import {
  createProductFeedSource,
  feedSourceId,
  MAX_FEED_RESPONSE_BYTES,
  MAX_NEWS_SUMMARY_LENGTH,
} from "./product-feed-source.ts";

const fixture = (name: string) => Bun.file(`${import.meta.dir}/fixtures/${name}`).text();

const WP_FEED = "https://wordpress.org/news/category/security/feed/";
const wordpressFeed = createProductFeedSource({ productSlug: "wordpress", url: WP_FEED });

const xmlResponse = (body: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "application/rss+xml", ...headers } });

async function failureOf(promise: Promise<unknown>): Promise<SourceFetchError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SourceFetchError) return error;
    throw error;
  }
  throw new Error("expected the Sync to fail");
}

describe("the Source definition", () => {
  test("one Source per feed: its own ID, its own host only, no key", () => {
    expect(wordpressFeed).toMatchObject({
      id: "feed:wordpress.org/news/category/security/feed/",
      route: "feed",
      key: "none",
      allowedHosts: ["wordpress.org"],
      maxResponseBytes: MAX_FEED_RESPONSE_BYTES,
    });
    expect(() => checkSourceDefinition(wordpressFeed)).not.toThrow();
  });

  test("feed IDs stay valid and distinct for URLs with a query string", () => {
    const a = feedSourceId("https://developer.joomla.org/security-centre.feed?type=rss");
    const b = feedSourceId("https://developer.joomla.org/security-centre.feed?type=atom");
    expect(a).toMatch(/^feed:developer\.joomla\.org\/security-centre\.feed-type-rss-[0-9a-f]{8}$/);
    expect(a).not.toBe(b);
    const source = createProductFeedSource({
      productSlug: "joomla",
      url: "https://developer.joomla.org/security-centre.feed?type=rss",
    });
    expect(() => checkSourceDefinition(source)).not.toThrow();
  });

  test("refuses a feed URL the fetch layer would refuse", () => {
    for (const url of [
      "http://wordpress.org/feed/",
      "https://10.0.0.1/feed",
      "https://intranet.local/x",
    ]) {
      expect(() => createProductFeedSource({ productSlug: "p", url })).toThrow(SourceFetchError);
    }
  });
});

describe("a Sync of one feed", () => {
  test("yields one plain-text Bulletin record per item, for the Product that lists the feed", async () => {
    const run = await runSourceWithFakeNetwork(wordpressFeed, {
      routes: { [WP_FEED]: xmlResponse(await fixture("wordpress-security-news.rss.xml")) },
    });
    expect(run.cursor).toBeUndefined();
    expect(run.drafts).toHaveLength(2);
    const [first] = run.drafts;
    expect(first).toMatchObject({
      sourceId: wordpressFeed.id,
      externalId: "https://wordpress.org/news/?p=19001",
      modifiedAt: new Date("2026-12-08T18:00:00Z"),
    });
    const payload = feedBulletinPayloadSchema.parse(first?.payload);
    expect(payload).toEqual({
      productSlug: "wordpress",
      feedUrl: WP_FEED,
      title: "WordPress 7.0.2 Security Release",
      url: "https://wordpress.org/news/2026/12/wordpress-7-0-2-security-release/",
      summary: expect.stringContaining("This security release features 3 fixes"),
      publishedAt: "2026-12-08T18:00:00.000Z",
      aliases: ["CVE-2026-41001", "CVE-2026-41002"],
    });
    expect(run.calls[0]?.headers.get("accept")).toContain("application/rss+xml");
  });

  test("an item with no title falls back to its link, then to a placeholder", async () => {
    const run = await runSourceWithFakeNetwork(wordpressFeed, {
      routes: {
        [WP_FEED]: xmlResponse(
          `<rss version="2.0"><channel>
            <item><link>https://wordpress.org/a</link></item>
            <item><guid>b</guid></item>
            <item><guid>b</guid></item>
          </channel></rss>`,
        ),
      },
    });
    // The repeated guid is yielded once.
    expect(run.drafts.map((d) => feedBulletinPayloadSchema.parse(d.payload).title)).toEqual([
      "https://wordpress.org/a",
      "Untitled post",
    ]);
  });

  test("sends the saved ETag / Last-Modified, and an unchanged feed (304) yields nothing", async () => {
    const body = await fixture("wordpress-security-news.rss.xml");
    const first = await runSourceWithFakeNetwork(wordpressFeed, {
      routes: {
        [WP_FEED]: xmlResponse(body, {
          etag: '"wp-1"',
          "last-modified": "Tue, 08 Dec 2026 19:02:11 GMT",
        }),
      },
    });
    expect(first.validators).toEqual({
      etag: '"wp-1"',
      lastModified: "Tue, 08 Dec 2026 19:02:11 GMT",
    });

    const second = await runSourceWithFakeNetwork(wordpressFeed, {
      validators: first.validators,
      routes: { [WP_FEED]: new Response(null, { status: 304 }) },
    });
    expect(second.calls[0]?.headers.get("if-none-match")).toBe('"wp-1"');
    expect(second.calls[0]?.headers.get("if-modified-since")).toBe("Tue, 08 Dec 2026 19:02:11 GMT");
    expect(second.drafts).toEqual([]);
    expect(second.validators).toEqual(first.validators);
  });

  test("a redirect to a private IP address is refused", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordpressFeed, {
        routes: {
          [WP_FEED]: new Response(null, {
            status: 302,
            headers: { location: "https://169.254.169.254/latest/meta-data/" },
          }),
        },
      }),
    );
    expect(error.failure).toBe("blocked-url");
  });

  test("a feed host that resolves to a private address is refused (DNS check)", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordpressFeed, {
        dns: { "wordpress.org": ["10.0.0.7"] },
        routes: { [WP_FEED]: xmlResponse("<rss/>") },
      }),
    );
    expect(error.failure).toBe("blocked-address");
  });

  test("a redirect to another host is refused: a feed may only fetch its own host", async () => {
    const run = runSourceWithFakeNetwork(wordpressFeed, {
      routes: {
        [WP_FEED]: new Response(null, {
          status: 301,
          headers: { location: "https://evil.example.org/feed" },
        }),
      },
    });
    expect((await failureOf(run)).failure).toBe("host-not-allowed");
  });

  test("a redirect within the feed's host is followed, and links resolve against it", async () => {
    const moved = "https://wordpress.org/news/feed/security/";
    const run = await runSourceWithFakeNetwork(wordpressFeed, {
      routes: {
        [WP_FEED]: new Response(null, { status: 301, headers: { location: moved } }),
        [moved]: xmlResponse(
          `<rss version="2.0"><channel><item><guid>x</guid><link>../post/</link></item></channel></rss>`,
        ),
      },
    });
    expect(feedBulletinPayloadSchema.parse(run.drafts[0]?.payload).url).toBe(
      "https://wordpress.org/news/feed/post/",
    );
  });

  test("a feed bigger than the feed size limit is refused while downloading", async () => {
    const huge = `<rss version="2.0"><channel>${" ".repeat(MAX_FEED_RESPONSE_BYTES)}</channel></rss>`;
    const error = await failureOf(
      runSourceWithFakeNetwork(wordpressFeed, { routes: { [WP_FEED]: xmlResponse(huge) } }),
    );
    expect(error.failure).toBe("too-large");
  });

  test("malformed XML fails the Sync with a message of our own", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordpressFeed, {
        routes: { [WP_FEED]: xmlResponse(await fixture("malformed.xml")) },
      }),
    );
    expect(error.failure).toBe("invalid-response");
    expect(error.message).toBe(
      "Feed wordpress.org/news/category/security/feed/ is not well-formed XML",
    );
  });

  test("a billion-laughs feed fails the Sync without expanding anything", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordpressFeed, {
        routes: { [WP_FEED]: xmlResponse(await fixture("billion-laughs.xml")) },
      }),
    );
    expect(error.message).toEndWith("declares a DOCTYPE or entities, which feeds never need");
  });

  test("a server error fails the Sync", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordpressFeed, {
        routes: { [WP_FEED]: xmlResponse("nope", {}, 404) },
      }),
    );
    expect(error).toMatchObject({ failure: "http-status", status: 404 });
  });
});

describe("a feed Categories own (ADR-0042)", () => {
  const CISA_ALERTS = "https://www.cisa.gov/cybersecurity-advisories/alerts.xml";
  const terms = {
    termsUrl: "https://www.cisa.gov/notification",
    credit: "Alerts from CISA.",
    store: "full",
    display: "excerpt",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-24",
    review: "reviewed",
    caveats: "",
  } as const;

  test("is named by its publisher and carries the terms the Catalog read", () => {
    const source = createProductFeedSource({
      productSlug: null,
      url: CISA_ALERTS,
      publisher: "CISA",
      terms,
    });
    expect(source.attribution).toMatchObject({
      name: "CISA",
      termsUrl: "https://www.cisa.gov/notification",
    });
    expect(source.terms).toEqual({ ...terms, termsUrl: undefined } as never);
    expect(source.terms).not.toHaveProperty("termsUrl");
    expect(() => checkSourceDefinition(source)).not.toThrow();
  });

  test("without terms it gets the conservative default", () => {
    const source = createProductFeedSource({ productSlug: null, url: CISA_ALERTS });
    expect(source.terms).toMatchObject({ display: "link-only", review: "needs-review" });
    expect(source).not.toHaveProperty("publisherKind");
  });

  test("carries its publisher kind, and a licence the terms name in its attribution", () => {
    const licenceUrl = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";
    const source = createProductFeedSource({
      productSlug: null,
      url: CISA_ALERTS,
      publisherKind: "official",
      terms: { ...terms, licence: "OGL v3.0", licenceUrl },
    });
    expect(source.publisherKind).toBe("official");
    expect(source.attribution).toMatchObject({ licence: "OGL v3.0", licenceUrl });
    expect(source.terms).not.toHaveProperty("licence");
  });

  test("yields items with no Product and the summary cut to 500 characters", async () => {
    const source = createProductFeedSource({
      productSlug: null,
      url: CISA_ALERTS,
      publisher: "CISA",
      terms,
    });
    const run = await runSourceWithFakeNetwork(source, {
      routes: { [CISA_ALERTS]: xmlResponse(await fixture("cisa-alerts.rss.xml")) },
    });
    expect(run.drafts).toHaveLength(2);
    const payload = feedBulletinPayloadSchema.parse(run.drafts[0]?.payload);
    expect(payload).toMatchObject({
      productSlug: null,
      title: "CISA Adds Four Known Exploited Vulnerabilities to Catalog",
      url: "https://www.cisa.gov/news-events/alerts/2026/12/23/cisa-adds-four-known-exploited-vulnerabilities-catalog",
      // CISA writes two-digit years ("23 Dec 26").
      publishedAt: "2026-12-23T12:00:00.000Z",
      aliases: expect.arrayContaining(["CVE-2026-125615"]),
    });
    expect([...payload.summary].length).toBeLessThanOrEqual(MAX_NEWS_SUMMARY_LENGTH);
    expect(payload.summary.endsWith("…")).toBe(true);
  });

  test("keeps no summary when its terms allow metadata only (ADR-0043)", async () => {
    const source = createProductFeedSource({
      productSlug: null,
      url: CISA_ALERTS,
      publisher: "CISA",
      terms: { ...terms, store: "metadata-only", display: "link-only" },
    });
    const run = await runSourceWithFakeNetwork(source, {
      routes: { [CISA_ALERTS]: xmlResponse(await fixture("cisa-alerts.rss.xml")) },
    });
    const payload = feedBulletinPayloadSchema.parse(run.drafts[0]?.payload);
    expect(payload.summary).toBe("");
    // The IDs are metadata: they still come from the item's text.
    expect(payload.aliases).toContain("CVE-2026-125615");
  });
});
