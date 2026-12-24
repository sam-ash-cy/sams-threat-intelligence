import { expect, test } from "bun:test";
import { jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { createMessage, generateKey, readKey, readPrivateKey, sign } from "openpgp";
import { checkSourceDefinition } from "../../source.ts";
import { isSignedByProvider, readCsafSigningKeys } from "./check-csaf-signature.ts";
import {
  cisaIcsCsafProvider,
  cisaIcsCsafSource,
  createCsafSource,
  siemensCsafProvider,
  siemensCsafSource,
} from "./csaf-source.ts";
import feed from "./fixtures/siemens-feed.json" with { type: "json" };
import ssa from "./fixtures/ssa-810379.json" with { type: "json" };

const NOW = new Date("2026-12-24T12:00:00Z");
const FEED_URL = "https://cert-portal.siemens.com/productcert/csaf/ssa-feed-tlp-white.json";
const DOC_URL = "https://cert-portal.siemens.com/productcert/csaf/ssa-810379.json";
const SIG_URL = `${DOC_URL}.asc`;

/** A throwaway key pair, made per run, so no private key is ever committed. */
async function makeTestKey() {
  const pair = await generateKey({
    type: "ecc",
    curve: "curve25519Legacy",
    userIDs: [{ name: "test" }],
  });
  return {
    publicKey: pair.publicKey,
    privateKey: await readPrivateKey({ armoredKey: pair.privateKey }),
  };
}
const testKey = await makeTestKey();
const otherKey = await makeTestKey();
const testFingerprint = (await readKey({ armoredKey: testKey.publicKey }))
  .getFingerprint()
  .toUpperCase();
/** Siemens, but trusting only the test key. */
const source = createCsafSource({
  ...siemensCsafProvider,
  signingKeys: [{ fingerprint: testFingerprint, armored: testKey.publicKey }],
});

const signatureOf = async (body: string, key = testKey) =>
  new Response(
    (await sign({
      message: await createMessage({ binary: new TextEncoder().encode(body) }),
      signingKeys: key.privateKey,
      detached: true,
    })) as string,
  );
/** The document and its valid signature, as the provider serves them. */
const signed = async (doc: unknown) => ({
  [DOC_URL]: jsonResponse(doc),
  [SIG_URL]: await signatureOf(JSON.stringify(doc)),
});

test("each provider is a well-formed Source with its terms (ADR-0043, ADR-0046)", () => {
  for (const source of [siemensCsafSource, cisaIcsCsafSource]) {
    expect(() => checkSourceDefinition(source)).not.toThrow();
    expect(source.matchesOn).toEqual(["cpe", "package"]);
    expect(source.terms.review).toBe("needs-review");
  }
});

test("the first Sync reads the documents of the last 90 days, one Source Record per CVE", async () => {
  const result = await syncSourceWithFakes(source, {
    routes: { [FEED_URL]: jsonResponse(feed), ...(await signed(ssa)) },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  // SSA-163226 was last updated in 2021, before the first Sync's window.
  expect(result.calls.map((c) => c.url)).toEqual([FEED_URL, DOC_URL, SIG_URL]);
  expect(result.drafts.map((d) => d.externalId)).toEqual(["SSA-810379/CVE-2026-114938"]);
  const payload = result.drafts[0]?.payload as { products: { productId: string }[] };
  expect(payload.products.map((p) => p.productId)).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
  ]);
  expect(result.drafts[0]?.modifiedAt?.toISOString()).toBe("2026-12-21T00:00:00.000Z");
  expect(result.cursor).toEqual({ updatedSince: "2026-12-21T00:00:00.000Z" });
});

test("a later Sync reads the last day again, since Siemens writes dates without a time", async () => {
  const result = await syncSourceWithFakes(source, {
    routes: { [FEED_URL]: jsonResponse(feed), ...(await signed(ssa)) },
    cursor: { updatedSince: "2026-12-21T00:00:00.000Z" },
    now: NOW,
  });
  expect(result.drafts).toHaveLength(1);
  expect(result.cursor).toEqual({ updatedSince: "2026-12-21T00:00:00.000Z" });
});

test("records a missing, invalid or non-public document as skipped and goes on", async () => {
  const notPublic = {
    ...ssa,
    document: { ...ssa.document, distribution: { tlp: { label: "AMBER" } } },
  };
  for (const [answer, reason] of [
    [{ [DOC_URL]: new Response("gone", { status: 404 }) }, "not-published"],
    [{ [DOC_URL]: new Response("forbidden", { status: 403 }) }, "not-published"],
    [{ [DOC_URL]: new Response("not json", { status: 200 }) }, "invalid"],
    [await signed({ document: {} }), "invalid"],
    [await signed(notPublic), "not-public"],
  ] as const) {
    const result = await syncSourceWithFakes(source, {
      routes: { [FEED_URL]: jsonResponse(feed), ...answer },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toEqual([]);
    expect(result.skips).toEqual([{ kind: "skipped-record", key: "SSA-810379", reason }]);
  }
});

test("never follows a feed link to another host or outside the provider's folder", async () => {
  const entry = feed.feed.entry[0];
  const elsewhere = {
    feed: {
      entry: [
        { ...entry, link: [{ rel: "self", href: "https://evil.test/ssa-810379.json" }] },
        { ...entry, link: [{ rel: "self", href: "http://cert-portal.siemens.com/x.json" }] },
        { ...entry, link: [{ rel: "self", href: "https://cert-portal.siemens.com/other/x.json" }] },
        {
          ...entry,
          link: [
            { rel: "self", href: "https://cert-portal.siemens.com/productcert/csaf/../../x.json" },
          ],
        },
      ],
    },
  };
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse(elsewhere) },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.calls).toHaveLength(1);
  expect(result.notes).toEqual(["left out 4 feed entries without a usable ID, date or link"]);
});

test("fails the Sync when the feed is not a ROLIE feed", async () => {
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse({ items: [] }) },
    now: NOW,
  });
  expect(result.error).toBeInstanceOf(Error);
  expect(result.cursor).toBeUndefined();
});

test("a future date in the feed does not move the cursor past now", async () => {
  const entry = feed.feed.entry[0];
  const future = { feed: { entry: [{ ...entry, updated: "2099-01-01T00:00:00Z" }] } };
  const result = await syncSourceWithFakes(source, {
    routes: { [FEED_URL]: jsonResponse(future), ...(await signed(ssa)) },
    now: NOW,
  });
  expect(result.drafts).toHaveLength(1);
  expect(result.cursor).toEqual({ updatedSince: NOW.toISOString() });
});

test("skips a document with no signature, or one that is not the provider's over these bytes", async () => {
  const body = JSON.stringify(ssa);
  const entry = feed.feed.entry[0];
  const otherUrl = "https://cert-portal.siemens.com/productcert/csaf/ssa-000001.json";
  // A second, well-signed document, so the Sync is not taken for a key change.
  const twoDocs = {
    feed: {
      entry: [entry, { ...entry, id: "SSA-000001", link: [{ rel: "self", href: otherUrl }] }],
    },
  };
  for (const [signature, reason] of [
    [new Response("gone", { status: 404 }), "unsigned"],
    [new Response("bad request", { status: 400 }), "unsigned"],
    [await signatureOf(`${body} `), "bad-signature"],
    [await signatureOf(body, otherKey), "bad-signature"],
    [new Response("not a signature"), "bad-signature"],
  ] as const) {
    const result = await syncSourceWithFakes(source, {
      routes: {
        [FEED_URL]: jsonResponse(twoDocs),
        [DOC_URL]: jsonResponse(ssa),
        [SIG_URL]: signature,
        [otherUrl]: jsonResponse(ssa),
        [`${otherUrl}.asc`]: await signatureOf(body),
      },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toHaveLength(1);
    expect(result.skips).toEqual([{ kind: "skipped-record", key: "SSA-810379", reason }]);
  }
});

test("fails the Sync, keeping the cursor, when no signature verifies: the key has changed", async () => {
  const result = await syncSourceWithFakes(source, {
    routes: {
      [FEED_URL]: jsonResponse(feed),
      [DOC_URL]: jsonResponse(ssa),
      [SIG_URL]: await signatureOf(JSON.stringify(ssa), otherKey),
    },
    now: NOW,
  });
  expect(String(result.error)).toContain("has the provider changed its key?");
  expect(result.cursor).toBeUndefined();
});

test("CISA's pinned key verifies a real CISA ICS document, byte for byte", async () => {
  const dir = `${import.meta.dir}/fixtures`;
  const bytes = await Bun.file(`${dir}/icsa-26-349-02.signed-bytes`).bytes();
  const signature = await Bun.file(`${dir}/icsa-26-349-02.signed-bytes.asc`).text();
  const keys = await readCsafSigningKeys(cisaIcsCsafProvider.signingKeys);
  expect(await isSignedByProvider(bytes, signature, keys)).toBe(true);
  const changed = bytes.slice();
  changed[100] = (changed[100] ?? 0) ^ 1;
  expect(await isSignedByProvider(changed, signature, keys)).toBe(false);
  expect(await isSignedByProvider(bytes, signature, [])).toBe(false);
});

test("every pinned key is the one its fingerprint names", async () => {
  for (const provider of [siemensCsafProvider, cisaIcsCsafProvider])
    expect(await readCsafSigningKeys(provider.signingKeys)).toHaveLength(1);
  const [siemens] = siemensCsafProvider.signingKeys;
  if (siemens === undefined) throw new Error("no Siemens key");
  await expect(
    readCsafSigningKeys([{ ...siemens, fingerprint: testFingerprint }]),
  ).rejects.toThrow();
});
