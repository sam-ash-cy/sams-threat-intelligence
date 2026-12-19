import { describe, expect, test } from "bun:test";
import {
  declaresDoctypeOrEntities,
  FeedParseError,
  MAX_BULLETIN_SUMMARY_LENGTH,
  MAX_BULLETIN_TITLE_LENGTH,
  MAX_FEED_ITEMS,
  MAX_FEED_XML_CHARACTERS,
  parseFeedXml,
  stableHash,
} from "./parse-feed-xml.ts";

const fixture = (name: string) => Bun.file(`${import.meta.dir}/fixtures/${name}`).text();

function parseError(run: () => unknown): FeedParseError {
  try {
    run();
  } catch (error) {
    if (error instanceof FeedParseError) return error;
    throw error;
  }
  throw new Error("expected a FeedParseError");
}

describe("real feed shapes", () => {
  test("php.net releases (Atom, recorded): links from content src, relative hrefs ignored", async () => {
    const items = parseFeedXml(
      await fixture("php-net-releases.atom.xml"),
      "https://www.php.net/releases/feed.php",
    );
    expect(items).toHaveLength(5);
    expect(items[0]).toEqual({
      externalId: "http://php.net/releases/8_6_1.php",
      title: "PHP 8.6.1 released!",
      url: "http://php.net/releases/8_6_1.php",
      summary: "There is a new PHP release in town!",
      publishedAt: new Date("2026-12-17T00:00:00Z"),
    });
  });

  test("WordPress security news (RSS 2.0 with CDATA and numeric entities)", async () => {
    const items = parseFeedXml(
      await fixture("wordpress-security-news.rss.xml"),
      "https://wordpress.org/news/category/security/feed/",
    );
    expect(items.map((i) => i.externalId)).toEqual([
      "https://wordpress.org/news/?p=19001",
      "https://wordpress.org/news/?p=18877",
    ]);
    expect(items[0]?.url).toBe(
      "https://wordpress.org/news/2026/12/wordpress-7-0-2-security-release/",
    );
    expect(items[0]?.summary).toContain("including CVE-2026-41001 and CVE-2026-41002");
    expect(items[0]?.summary).toEndWith("[…]");
    expect(items[1]?.summary).toContain("stored XSS issue & two");
    expect(items[1]?.publishedAt).toEqual(new Date("2026-09-16T17:30:00Z"));
  });

  test("Drupal advisories (escaped HTML): text kept, script dropped, relative link resolved", async () => {
    const items = parseFeedXml(
      await fixture("drupal-security-advisories.rss.xml"),
      "https://www.drupal.org/security/rss.xml",
    );
    expect(items[0]?.summary).toBe(
      "Project: Drupal core\nDrupal core fails to sanitize some inputs (CVE-2026-45120).",
    );
    expect(items[1]?.url).toBe("https://www.drupal.org/sa-core-2026-006");
    expect(items[1]?.externalId).toBe("3559876 at https://www.drupal.org");
  });

  test("Joomla security centre (RSS with an HTML list)", async () => {
    const [item] = parseFeedXml(
      await fixture("joomla-security-centre.rss.xml"),
      "https://developer.joomla.org/security-centre.feed?type=rss",
    );
    expect(item?.title).toBe("[20261101] - Core - XSS in media manager");
    expect(item?.summary).toContain("CVE Number: CVE-2026-23901\nDescription");
  });

  test("Wordfence blog (RSS with description and content:encoded)", async () => {
    const items = parseFeedXml(
      await fixture("wordfence-blog.rss.xml"),
      "https://www.wordfence.com/blog/feed/",
    );
    expect(items[0]?.summary).toStartWith("Last week, there were 212 vulnerabilities");
    // The second item has only content:encoded, whose style block is dropped.
    expect(items[1]?.summary).toBe(
      "On November 30th, 2026, we received a submission (CVE-2026-49876)…",
    );
  });

  test("GitHub releases (Atom with escaped HTML content)", async () => {
    const items = parseFeedXml(
      await fixture("github-releases.atom.xml"),
      "https://github.com/laravel/framework/releases.atom",
    );
    expect(items[0]).toEqual({
      externalId: "tag:github.com,2008:Repository/1856568/v13.4.1",
      title: "v13.4.1",
      url: "https://github.com/laravel/framework/releases/tag/v13.4.1",
      summary: "[13.x] Fix validation bypass by @example in #58001 (GHSA-78fx-h6xr-vch4)",
      publishedAt: new Date("2026-12-15T15:21:09Z"),
    });
  });

  test("Atom links: escaped ampersands decoded, broken or non-web links dropped", () => {
    const items = parseFeedXml(
      `<feed xmlns="http://www.w3.org/2005/Atom">
        <entry><id>urn:a</id><title type="html">&lt;b&gt;A&lt;/b&gt;</title>
          <link rel="alternate" href="https://x.example.org/p?a=1&amp;b=2"/></entry>
        <entry><id>urn:b</id><link href="https://[broken"/></entry>
        <entry><id>urn:c</id><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Hi <em>there</em></p></div></content></entry>
      </feed>`,
      "https://x.example.org/atom",
    );
    expect(items.map((i) => [i.externalId, i.title, i.url, i.summary])).toEqual([
      ["urn:a", "A", "https://x.example.org/p?a=1&b=2", ""],
      ["urn:b", "", "", ""],
      ["urn:c", "", "", "Hi there"],
    ]);
  });

  test("RSS 1.0 (RDF), using rdf:about and dc:date", () => {
    const [item] = parseFeedXml(
      `<?xml version="1.0"?>
      <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel rdf:about="https://feed.example.org/"><title>x</title></channel>
        <item rdf:about="https://feed.example.org/a"><title>A</title><link>https://feed.example.org/a</link><dc:date>2026-12-01T10:00:00Z</dc:date></item>
      </rdf:RDF>`,
      "https://feed.example.org/rss",
    );
    expect(item).toMatchObject({
      externalId: "https://feed.example.org/a",
      title: "A",
      publishedAt: new Date("2026-12-01T10:00:00Z"),
    });
  });
});

describe("hostile feeds", () => {
  test("HTML and script in titles and summaries become plain text; unsafe links are dropped", async () => {
    const items = parseFeedXml(
      await fixture("hostile-markup.rss.xml"),
      "https://feed.example.org/",
    );
    expect(items[0]).toEqual({
      externalId: "hostile-1",
      title: "Patch now",
      url: "",
      summary: "Read",
      publishedAt: null,
    });
    for (const item of items) {
      expect(`${item.title} ${item.summary}`).not.toMatch(/<[a-z/!?]/i);
      expect(item.url).not.toMatch(/^(javascript|data):/i);
    }
    // A link with credentials is not kept.
    expect(items[1]?.url).toBe("");
    // No guid or link: a stable hash of the title and date.
    expect(items[2]?.externalId).toMatch(/^data:|^hash:/);
  });

  test("an item with neither guid nor link gets a stable hashed ID", () => {
    const xml = `<rss version="2.0"><channel><item><title>Only a title</title></item></channel></rss>`;
    const [first] = parseFeedXml(xml, "https://feed.example.org/");
    const [again] = parseFeedXml(xml, "https://feed.example.org/");
    expect(first?.externalId).toMatch(/^hash:[0-9a-f]{16}$/);
    expect(again?.externalId).toBe(first?.externalId);
  });

  test("XXE and billion-laughs documents are refused, quickly and without expansion", async () => {
    for (const name of ["external-entity.xml", "billion-laughs.xml"]) {
      const xml = await fixture(name);
      const started = performance.now();
      const error = parseError(() => parseFeedXml(xml, "https://feed.example.org/"));
      expect(error.message).toBe("declares a DOCTYPE or entities, which feeds never need");
      expect(performance.now() - started).toBeLessThan(100);
    }
  });

  test("entity references are never expanded, even without a DOCTYPE", () => {
    const [item] = parseFeedXml(
      `<rss version="2.0"><channel><item><title>a &xxe; b</title><guid>g</guid></item></channel></rss>`,
      "https://feed.example.org/",
    );
    expect(item?.title).toBe("a &xxe; b");
  });

  test("a DOCTYPE quoted inside CDATA or a comment is only text", () => {
    const xml = `<rss version="2.0"><!-- <!DOCTYPE x> --><channel><item><guid>g</guid>
      <description><![CDATA[<pre><!DOCTYPE html></pre> example]]></description></item></channel></rss>`;
    expect(declaresDoctypeOrEntities(xml)).toBeFalse();
    expect(parseFeedXml(xml, "https://feed.example.org/")[0]?.summary).toBe("example");
    expect(declaresDoctypeOrEntities(`<!-- c --><!doctype rss><rss/>`)).toBeTrue();
  });

  test("malformed XML is refused", async () => {
    const xml = await fixture("malformed.xml");
    expect(parseError(() => parseFeedXml(xml, "https://feed.example.org/")).message).toBe(
      "is not well-formed XML",
    );
  });

  test("XML that is not a feed is refused", () => {
    expect(
      parseError(() => parseFeedXml("<html><body/></html>", "https://x.example.org/")).message,
    ).toBe("is neither RSS nor Atom");
    expect(
      parseError(() => parseFeedXml(`<rss version="2.0"/>`, "https://x.example.org/")).message,
    ).toBe("is RSS without a channel");
  });

  test("deeply nested markup is refused rather than recursed into", () => {
    const deep = `${"<a>".repeat(200)}${"</a>".repeat(200)}`;
    const xml = `<rss version="2.0"><channel><item><guid>g</guid><x>${deep}</x></item></channel></rss>`;
    expect(parseError(() => parseFeedXml(xml, "https://x.example.org/")).message).toBe(
      "is not well-formed XML",
    );
  });
});

describe("limits", () => {
  test("a huge feed keeps only the newest items, each with capped text", () => {
    const longTitle = "T".repeat(400);
    const longBody = "word ".repeat(450);
    const items = Array.from(
      { length: 250 },
      (_, i) =>
        `<item><guid>id-${i}</guid><title>${longTitle}</title><description>${longBody}</description></item>`,
    ).join("");
    const parsed = parseFeedXml(
      `<rss version="2.0"><channel>${items}</channel></rss>`,
      "https://x.example.org/",
    );
    expect(parsed).toHaveLength(MAX_FEED_ITEMS);
    expect(parsed[0]?.externalId).toBe("id-0");
    expect(Array.from(parsed[0]?.title ?? "")).toHaveLength(MAX_BULLETIN_TITLE_LENGTH);
    expect(Array.from(parsed[0]?.summary ?? "").length).toBeLessThanOrEqual(
      MAX_BULLETIN_SUMMARY_LENGTH,
    );
  });

  test("a document over the size limit is refused before parsing", () => {
    const xml = `<rss version="2.0"><channel>${" ".repeat(MAX_FEED_XML_CHARACTERS)}</channel></rss>`;
    expect(parseError(() => parseFeedXml(xml, "https://x.example.org/")).message).toBe(
      `is larger than ${MAX_FEED_XML_CHARACTERS} characters`,
    );
  });

  test("dates outside years 1 to 9999 are dropped, not stored in a form nothing reads", () => {
    const [item] = parseFeedXml(
      `<rss version="2.0"><channel><item><guid>g</guid><pubDate>Tue, 01 Jan 20250 00:00:00 GMT</pubDate></item></channel></rss>`,
      "https://x.example.org/",
    );
    expect(item?.publishedAt).toBeNull();
  });

  test("an overlong guid is replaced by its hash", () => {
    const guid = "g".repeat(1_000);
    const [item] = parseFeedXml(
      `<rss version="2.0"><channel><item><guid>${guid}</guid></item></channel></rss>`,
      "https://x.example.org/",
    );
    expect(item?.externalId).toBe(`hash:${stableHash(guid)}`);
  });
});
