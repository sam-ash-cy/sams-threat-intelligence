import type { CatalogFeedTerms, PublisherKind } from "../../../domain/catalog.ts";
import { checkPublicHttpsUrl } from "../../../security/check-public-url.ts";
import type { Source } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { defaultFeedTerms, type SourceTerms } from "../../source-terms.ts";
import { type FeedBulletinPayload, feedBulletinPayloadSchema } from "./feed-bulletin-payload.ts";
import { findAliasesInText } from "./find-aliases-in-text.ts";
import { truncateText } from "./html-to-plain-text.ts";
import { FeedParseError, parseFeedXml, stableHash } from "./parse-feed-xml.ts";

/**
 * The feed Route (ADR-0006, ADR-0012): one generic adapter, and one Source per
 * RSS or Atom feed listed in the Catalog (`product_feeds`, `category_feeds`). Each feed is its
 * own Source so it has its own health, its own ETag / Last-Modified (one URL
 * per Source, ADR-0023) and its own one-host allow-list: a feed may only
 * redirect within its own host, and never to a private address.
 *
 * Each item becomes a Source Record whose payload is the Bulletin in plain
 * text (`FeedBulletinPayload`); the runner turns those into Bulletins for the
 * Product that lists the feed, or with no Product for a Category's feed (ADR-0042).
 */

export interface CatalogFeed {
  /** The Product whose Catalog entry lists this feed; null for a feed Categories own (ADR-0042). */
  readonly productSlug: string | null;
  readonly url: string;
  /** Our own name for who publishes it; left out, the feed is named after its host. */
  readonly publisher?: string | null;
  /** Left out, its Bulletins show no publisher label (ADR-0042). */
  readonly publisherKind?: PublisherKind | null;
  /** Left out, the conservative default: title and link only (ADR-0043). */
  readonly terms?: CatalogFeedTerms | null;
}

/** A news item keeps the feed's own summary, cut to this; never the article (ADR-0042). */
export const MAX_NEWS_SUMMARY_LENGTH = 500;

/** Feeds are small; a bigger response is refused rather than parsed. */
export const MAX_FEED_RESPONSE_BYTES = 5 * 1024 * 1024;

/** Feed hosts are run by small projects: at most one request a minute each. */
const FEED_RATE_LIMIT = { requests: 1, perSeconds: 60 } as const;

const ID_CHARACTERS = /[^a-z0-9:._/-]/gi;

/**
 * "feed:" and the feed's host and path, e.g. `feed:www.php.net/releases/feed.php`.
 * Characters a Source ID may not hold (a query string's `?`, `=`, `&`) become
 * "-", and a short hash of the whole URL is added so two feeds never share an ID.
 */
export function feedSourceId(feedUrl: string): string {
  const url = new URL(feedUrl);
  const readable = `${url.host}${url.pathname}${url.search}`;
  const safe = readable.replace(ID_CHARACTERS, "-");
  return safe === readable ? `feed:${safe}` : `feed:${safe}-${stableHash(url.href).slice(0, 8)}`;
}

/** Fails early, with a clear message, for a feed URL the fetch layer would refuse anyway. */
function checkFeedUrl(feed: CatalogFeed): URL {
  const check = checkPublicHttpsUrl(feed.url);
  if (!check.ok) {
    throw new SourceFetchError(
      "blocked-url",
      `Refused feed ${describeUrlForErrors(feed.url)}: ${check.reason}`,
    );
  }
  return check.url;
}

/** The terms the Catalog recorded for the feed, else the conservative default. */
function sourceTermsOf(feed: CatalogFeed, host: string): SourceTerms {
  if (feed.terms === undefined || feed.terms === null) return defaultFeedTerms(host);
  const { termsUrl: _termsUrl, licence: _licence, licenceUrl: _licenceUrl, ...terms } = feed.terms;
  return terms;
}

export function createProductFeedSource(feed: CatalogFeed): Source {
  const url = checkFeedUrl(feed);
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const id = feedSourceId(url.href);
  const terms = sourceTermsOf(feed, host);
  return {
    id,
    route: "feed",
    key: "none",
    rateLimit: FEED_RATE_LIMIT,
    allowedHosts: [host],
    maxResponseBytes: MAX_FEED_RESPONSE_BYTES,
    attribution: {
      // Our own words, never the feed's title (ADR-0014).
      name: feed.publisher ?? `${host} feed`,
      homepage: `https://${host}/`,
      termsUrl: feed.terms?.termsUrl ?? `https://${host}/`,
      ...(feed.terms?.licence !== undefined ? { licence: feed.terms.licence } : {}),
      ...(feed.terms?.licenceUrl !== undefined ? { licenceUrl: feed.terms.licenceUrl } : {}),
    },
    terms,
    ...(feed.publisherKind ? { publisherKind: feed.publisherKind } : {}),
    async *sync({ request }) {
      const response = await request.fetch(url.href, {
        conditional: true,
        headers: {
          accept:
            "application/atom+xml, application/rss+xml, application/xml;q=0.9, text/xml;q=0.8",
        },
      });
      if (response.notModified) return undefined;

      let items: ReturnType<typeof parseFeedXml>;
      try {
        items = parseFeedXml(response.text(), response.url);
      } catch (error) {
        if (!(error instanceof FeedParseError)) throw error;
        throw new SourceFetchError(
          "invalid-response",
          `Feed ${describeUrlForErrors(response.url)} ${error.message}`,
          { cause: error },
        );
      }

      const seen = new Set<string>();
      for (const item of items) {
        // A feed listing the same item twice would otherwise store it twice in one batch.
        if (seen.has(item.externalId)) continue;
        seen.add(item.externalId);
        // Checked before it is stored, so a record can never break the Bulletin rebuild.
        const payload: FeedBulletinPayload = feedBulletinPayloadSchema.parse({
          productSlug: feed.productSlug,
          feedUrl: url.href,
          title: item.title || item.url || "Untitled post",
          url: item.url,
          // Terms that allow metadata only keep no summary at all (ADR-0043).
          summary:
            terms.store === "metadata-only"
              ? ""
              : feed.productSlug === null
                ? truncateText(item.summary, MAX_NEWS_SUMMARY_LENGTH)
                : item.summary,
          publishedAt: item.publishedAt?.toISOString() ?? null,
          aliases: findAliasesInText(`${item.title}\n${item.summary}`),
        });
        yield { sourceId: id, externalId: item.externalId, payload, modifiedAt: item.publishedAt };
      }
      // Feeds have no cursor: the ETag / Last-Modified is the whole of "since last time".
      return undefined;
    },
  };
}
