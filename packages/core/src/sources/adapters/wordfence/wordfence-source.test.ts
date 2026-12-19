import { describe, expect, test } from "bun:test";
import { jsonResponse, runSourceWithFakeNetwork } from "@sti/testing";
import { Secret } from "../../../config/secret.ts";
import type { Identifier } from "../../../domain/identifier.ts";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import {
  isWantedByCatalog,
  parseWordfenceDate,
  WORDFENCE_PRODUCTION_FEED_URL,
  wordfenceCatalogKey,
  wordfenceFilterFor,
  wordfenceSource,
} from "./wordfence-source.ts";

const productionFeed = async () =>
  Bun.file(`${import.meta.dir}/fixtures/production-feed.json`).json() as Promise<
    Record<string, unknown>
  >;

const KEY = new Secret("wf-test-key");
const ELEMENTOR_ID = "0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";
const CORE_ID = "2d3e4f50-6172-4c83-ad94-b5c6d7e8f90a";
const ASTRA_ID = "3e4f5061-7283-4d94-bea5-c6d7e8f90a1b";
const CONTACT_FORMS_ID = "1c2d3e4f-5061-4b72-9c83-a4b5c6d7e8f9";

/** A response whose body arrives in the given pieces, as a slow network sends it. */
function chunkedResponse(pieces: readonly string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(encoder.encode(piece));
        controller.close();
      },
    }),
    { headers: { "content-type": "application/json" } },
  );
}

function piecesOf(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

const catalog: Identifier[] = [
  { kind: "wordpress-plugin", slug: "Elementor" },
  { kind: "cpe", cpe: "cpe:2.3:a:wordpress:wordpress" },
  { kind: "package", ecosystem: "Packagist", name: "laravel/framework" },
];

async function failureOf(promise: Promise<unknown>): Promise<SourceFetchError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SourceFetchError) return error;
    throw error;
  }
  throw new Error("expected the Sync to fail");
}

test("the definition: keyed, key required, Bearer header, one host, once a day", () => {
  expect(() => checkSourceDefinition(wordfenceSource)).not.toThrow();
  expect(wordfenceSource).toMatchObject({
    id: "wordfence",
    route: "keyed",
    key: "required",
    keyPlacement: { header: "Authorization", scheme: "Bearer" },
    allowedHosts: ["www.wordfence.com"],
    syncIntervalMinutes: 1440,
  });
  expect(wordfenceSource.attribution.termsUrl).toStartWith("https://www.wordfence.com/");
});

describe("a Sync with a key", () => {
  test("sends the key as a Bearer header and keeps only what the Catalog lists", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: catalog,
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.calls[0]?.headers.get("authorization")).toBe("Bearer wf-test-key");
    expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID, CORE_ID]);
    const [elementor] = run.drafts;
    expect(elementor?.sourceId).toBe("wordfence");
    expect(elementor?.modifiedAt).toEqual(new Date("2026-12-10T02:31:44Z"));
    // The raw record is stored as sent, copyright notices included (ADR-0007, ADR-0014).
    expect(elementor?.payload).toEqual((await productionFeed())[ELEMENTOR_ID]);
    expect(run.cursor).toEqual({ catalogKey: expect.any(String) });
  });

  test("themes are kept by theme slug", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: [{ kind: "wordpress-theme", slug: "astra" }],
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([ASTRA_ID]);
    // No `updated`: the published date stands in.
    expect(run.drafts[0]?.modifiedAt).toEqual(new Date("2026-12-12T10:00:00Z"));
  });

  test("with the same Catalog, asks with ETag, and an unchanged feed (304) yields nothing", async () => {
    const first = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: catalog,
      validators: { etag: '"stale"', lastModified: null },
      routes: {
        [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed(), {
          headers: { etag: '"wf-1"' },
        }),
      },
    });
    // The first Sync asks for everything, and keeps the ETag it gets back.
    expect(first.calls[0]?.headers.get("if-none-match")).toBeNull();
    expect(first.validators.etag).toBe('"wf-1"');

    const second = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: catalog,
      cursor: first.cursor ?? null,
      validators: first.validators,
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: new Response(null, { status: 304 }) },
    });
    expect(second.calls[0]?.headers.get("if-none-match")).toBe('"wf-1"');
    expect(second.drafts).toEqual([]);
    expect(second.cursor).toEqual(first.cursor);
  });

  test("when the Catalog's slugs change, asks without ETag so new Products get their history", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: [...catalog, { kind: "wordpress-theme", slug: "astra" }],
      cursor: { catalogKey: "from-an-older-catalog" },
      validators: { etag: '"wf-1"', lastModified: null },
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.calls[0]?.headers.get("if-none-match")).toBeNull();
    expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID, CORE_ID, ASTRA_ID]);
    // The new ETag is kept, so the next unchanged Sync is a 304.
    expect(run.validators).toEqual({ etag: null, lastModified: null });
  });

  test("with nothing in the Catalog for Wordfence, downloads nothing", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: [{ kind: "package", ecosystem: "npm", name: "left-pad" }],
      routes: {},
    });
    expect(run.calls).toEqual([]);
    expect(run.drafts).toEqual([]);
  });

  test("a 401 for a bad key fails with a clear message that never holds the key", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        routes: {
          [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(
            { message: "Invalid API key wf-test-key" },
            { status: 401 },
          ),
        },
      }),
    );
    expect(error).toMatchObject({ failure: "http-status", status: 401 });
    expect(error.message).toBe("Wordfence refused the API key (401); check WORDFENCE_API_KEY");
    expect(error.message).not.toContain("wf-test-key");
  });

  test("an odd record is skipped, and the others still stored", async () => {
    const feed = await productionFeed();
    const odd = {
      ...feed,
      "bad-title": { id: "bad-title", title: null, software: [] },
      "not-the-id": feed[CORE_ID],
    };
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: catalog,
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(odd) },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID, CORE_ID]);
  });

  test("a feed in which no record has the expected shape fails the Sync", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        routes: {
          [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse({ a: { title: 1 }, b: "x" }),
        },
      }),
    );
    expect(error.message).toBe("No record in the Wordfence feed had the shape this Source expects");
    await expect(
      runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse([1, 2]) },
      }),
    ).rejects.toThrow();
  });

  test("a response over the Source's size limit is refused", async () => {
    const error = await failureOf(
      runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        maxBodyBytes: 1_000,
        routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
      }),
    );
    expect(error.failure).toBe("too-large");
  });
});

describe("reading the feed as a stream", () => {
  test("records split across chunk boundaries are read whole", async () => {
    const text = JSON.stringify(await productionFeed(), null, 2);
    for (const size of [1, 7, 64, 333]) {
      const run = await runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        routes: { [WORDFENCE_PRODUCTION_FEED_URL]: () => chunkedResponse(piecesOf(text, size)) },
      });
      expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID, CORE_ID]);
      expect(run.drafts[0]?.payload).toEqual((await productionFeed())[ELEMENTOR_ID]);
    }
  });

  test("a malformed record mid-stream is skipped, and the ones after it kept", async () => {
    const feed = await productionFeed();
    const [first, ...rest] = Object.entries(feed);
    const text =
      `{${JSON.stringify(first?.[0])}: ${JSON.stringify(first?.[1])}, ` +
      `"broken-1": {"id": "broken-1", "title": tru, "software": [,]}, ` +
      `${rest.map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")}}`;
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: catalog,
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: () => chunkedResponse(piecesOf(text, 50)) },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID, CORE_ID]);
  });

  test("a truncated stream fails the Sync as an invalid response", async () => {
    const text = JSON.stringify(await productionFeed());
    const error = await failureOf(
      runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        routes: {
          [WORDFENCE_PRODUCTION_FEED_URL]: () =>
            chunkedResponse(piecesOf(text.slice(0, text.length - 40), 100)),
        },
      }),
    );
    expect(error.failure).toBe("invalid-response");
    expect(error.message).toBe("Wordfence feed: The feed ended before its closing '}'");
  });

  test("the size limit stops the stream part way, with no Content-Length", async () => {
    const text = JSON.stringify(await productionFeed());
    const error = await failureOf(
      runSourceWithFakeNetwork(wordfenceSource, {
        key: KEY,
        identifiers: catalog,
        maxBodyBytes: 1_500,
        routes: { [WORDFENCE_PRODUCTION_FEED_URL]: () => chunkedResponse(piecesOf(text, 200)) },
      }),
    );
    expect(error.failure).toBe("too-large");
  });

  test("asks the fetch layer to stream, not to buffer", async () => {
    let asked: unknown;
    const generator = wordfenceSource.sync({
      cursor: null,
      identifiers: catalog,
      hasKey: true,
      now: new Date(),
      request: {
        fetch: async (_url, options) => {
          asked = options?.stream;
          return {
            status: 200,
            url: WORDFENCE_PRODUCTION_FEED_URL,
            headers: new Headers(),
            notModified: false,
            text: () => {
              throw new Error("not buffered");
            },
            json: () => {
              throw new Error("not buffered");
            },
            bodyChunks: async function* () {
              yield new TextEncoder().encode("{}");
            },
            discardBody: async () => {},
          };
        },
      },
    });
    while ((await generator.next()).done !== true) {}
    expect(asked).toBeTrue();
  });
});

describe("a Category that watches every plugin or theme (watch-all)", () => {
  test("unmarked: only the listed plugin is kept", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: [{ kind: "wordpress-plugin", slug: "elementor" }],
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID]);
  });

  test("marked for plugins: a plugin outside the Catalog is kept too, themes are not", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: [{ kind: "wordpress-plugin", slug: "elementor" }],
      watchAll: ["wordpress-plugin"],
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([ELEMENTOR_ID, CONTACT_FORMS_ID]);
  });

  test("marked for themes, with nothing else in the Catalog: every theme, nothing else", async () => {
    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      watchAll: ["wordpress-theme"],
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([ASTRA_ID]);
  });

  test("marking or unmarking changes the catalogKey, so the next Sync reads the whole feed", async () => {
    const plain = wordfenceCatalogKey(wordfenceFilterFor(catalog));
    const plugins = wordfenceCatalogKey(wordfenceFilterFor(catalog, ["wordpress-plugin"]));
    const themes = wordfenceCatalogKey(wordfenceFilterFor(catalog, ["wordpress-theme"]));
    const both = wordfenceCatalogKey(
      wordfenceFilterFor(catalog, ["wordpress-plugin", "wordpress-theme"]),
    );
    expect(new Set([plain, plugins, themes, both]).size).toBe(4);
    // Unmarked, the key is what it was before watch-all existed.
    expect(wordfenceCatalogKey(wordfenceFilterFor(catalog, []))).toBe(plain);

    const run = await runSourceWithFakeNetwork(wordfenceSource, {
      key: KEY,
      identifiers: catalog,
      watchAll: ["wordpress-plugin"],
      cursor: { catalogKey: plain },
      validators: { etag: '"v1"', lastModified: null },
      routes: { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(await productionFeed()) },
    });
    expect(run.calls[0]?.headers.get("if-none-match")).toBeNull();
    expect(run.cursor).toEqual({ catalogKey: plugins });
  });
});

describe("helpers", () => {
  test("wordfenceFilterFor reads plugin and theme slugs and the WordPress core CPE", () => {
    const filter = wordfenceFilterFor(catalog);
    expect([...filter.plugins]).toEqual(["elementor"]);
    expect(filter.core).toBeTrue();
    expect(wordfenceFilterFor([]).core).toBeFalse();
  });

  test("isWantedByCatalog ignores unknown software types", () => {
    const filter = wordfenceFilterFor(catalog);
    expect(
      isWantedByCatalog(
        { id: "x", title: "t", software: [{ type: "other", slug: "elementor" }] },
        filter,
      ),
    ).toBeFalse();
    expect(
      isWantedByCatalog(
        { id: "x", title: "t", software: [{ type: "plugin", slug: null }] },
        filter,
      ),
    ).toBeFalse();
  });

  test("parseWordfenceDate reads Wordfence's UTC format and ISO dates", () => {
    expect(parseWordfenceDate("2026-12-01 14:05:09")).toEqual(new Date("2026-12-01T14:05:09Z"));
    expect(parseWordfenceDate("2026-12-01T14:05:09+01:00")).toEqual(
      new Date("2026-12-01T13:05:09Z"),
    );
    expect(parseWordfenceDate("soon")).toBeNull();
    expect(parseWordfenceDate(null)).toBeNull();
  });
});
