import { expect, test } from "bun:test";
import { syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import type { SourceFetchError } from "../../source-fetch-error.ts";
import { buildZipForTests } from "../cve-list/build-zip-for-tests.ts";
import {
  CAPEC_XML_URL,
  CWE_ZIP_URL,
  cweCapecSource,
  readCapecCatalogXml,
  readCweCatalogXml,
} from "./cwe-capec-source.ts";

const NOW = new Date("2026-12-23T18:00:00Z");
/** Entries cut from the real files of 2026-12-23, kept as MITRE wrote them. */
const cweXml = await Bun.file(new URL("./fixtures/cwec-sample.xml", import.meta.url)).text();
const capecXml = await Bun.file(new URL("./fixtures/capec-sample.xml", import.meta.url)).text();

const zipOf = async (xml: string) =>
  new Response(await buildZipForTests([{ name: "cwec_v5.1.xml", content: xml }]), {
    headers: { etag: '"cwe"' },
  });
const sync = (cwe: Response, capec: Response) =>
  syncSourceWithFakes(cweCapecSource, {
    routes: { [CWE_ZIP_URL]: cwe, [CAPEC_XML_URL]: capec },
    now: NOW,
  });

test("is a well-formed Source with no key, checked weekly", () => {
  expect(() => checkSourceDefinition(cweCapecSource)).not.toThrow();
  expect(cweCapecSource.key).toBe("none");
  expect(cweCapecSource.syncIntervalMinutes).toBe(7 * 24 * 60);
});

test("reads weaknesses and groupings with their short description, never a CWE's relations", () => {
  expect(readCweCatalogXml(cweXml)).toEqual([
    {
      id: "CWE-79",
      name: "Improper Neutralization of Input During Web Page Generation",
      description:
        "The product does not neutralize or incorrectly neutralizes user-controllable input before it is placed in output that is used as a web page that is served to other users.",
      cweIds: [],
    },
    expect.objectContaining({
      id: "CWE-89",
      name: "Improper Neutralization of Special Elements used in an SQL Command ('SQL Injection')",
      description: expect.stringContaining('A strong password might contain "&".'),
    }),
    expect.objectContaining({ id: "CWE-1", name: "DEPRECATED: Location" }),
  ]);
});

test("reads attack patterns with their CWEs, sorted", () => {
  const [sqli, xss] = readCapecCatalogXml(capecXml);
  expect(sqli).toMatchObject({
    id: "CAPEC-66",
    name: "SQL Injection",
    cweIds: ["CWE-1286", "CWE-89"],
  });
  expect(xss).toMatchObject({ id: "CAPEC-63", cweIds: ["CWE-20", "CWE-79"] });
});

test("yields every entry of both files and keeps the zip's ETag", async () => {
  const result = await sync(await zipOf(cweXml), new Response(capecXml));
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual([
    "CWE-79",
    "CWE-89",
    "CWE-1",
    "CAPEC-66",
    "CAPEC-63",
  ]);
  expect(result.validators.etag).toBe('"cwe"');
  // Only the CWE zip is conditional: the runner keeps one ETag per Source.
  expect(result.calls.map((c) => c.headers.get("if-none-match"))).toEqual([null, null]);
});

test("an unchanged CWE zip costs a 304; the CAPEC file is still read", async () => {
  const result = await sync(new Response(null, { status: 304 }), new Response(capecXml));
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual(["CAPEC-66", "CAPEC-63"]);
});

test("leaves out an entry that does not check out and records it by ID", async () => {
  const broken = capecXml.replace('Name="SQL Injection"', 'Name=""');
  const result = await sync(new Response(null, { status: 304 }), new Response(broken));
  expect(result.drafts.map((d) => d.externalId)).toEqual(["CAPEC-63"]);
  expect(result.skips).toEqual([{ kind: "skipped-record", key: "CAPEC-66", reason: "unreadable" }]);
});

test("fails on a file that is not a catalogue, a broken zip or one with no XML", async () => {
  const capec = new Response(capecXml);
  for (const cwe of [
    new Response("<html>maintenance</html>"),
    await zipOf("<html>maintenance</html>"),
    new Response(await buildZipForTests([{ name: "readme.txt", content: "hi" }])),
  ]) {
    const result = await sync(cwe, capec);
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect(result.drafts).toEqual([]);
  }
});

test("keeps escaped markup in a description as words, and drops real tags", () => {
  const xml = cweXml.replace(
    "served to other users.",
    "served to other users, such as &lt;script&gt;alert(1)&lt;/script&gt;. <xhtml:b>Bold</xhtml:b>",
  );
  expect(readCweCatalogXml(xml)[0]).toMatchObject({
    description: expect.stringContaining(
      "served to other users, such as <script>alert(1)</script>. Bold",
    ),
  });
});
