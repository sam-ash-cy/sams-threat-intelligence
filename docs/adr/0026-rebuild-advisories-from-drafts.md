# Rebuild Advisories and Matches from stored records, through one Advisory draft

Status: Accepted. Refines ADR-0007 (merging) and ADR-0005 (matching) as built in Wave 3. How it reads and writes in batches is refined by ADR-0028; references are typed by ADR-0032.

ADR-0007 keeps every raw Source Record so Advisories can be rebuilt from the database. Building the merge and the matcher needed these decisions.

## One shared input: the Advisory draft

The merge never reads raw payloads. Each Source that publishes vulnerabilities provides an **Advisory draft reader** (`AdvisoryDraftReader` in `packages/core/src/merge/advisory-draft.ts`): a pure function from one stored Source Record to one `AdvisoryDraft`, or `null` when the record is withdrawn, rejected or not a vulnerability. Readers sit beside their adapter in `packages/core/src/sources/adapters/` and are listed in `registeredAdvisoryDraftReaders()` in `@sti/sync`. A Source without a reader (a feed of Bulletins, ADR-0012) never contributes to an Advisory.

A draft holds:

| Field                       | Meaning                                                                                                                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aliases`                   | Every ID that names the same vulnerability, the record's own ID included: OSV `id` + `aliases`, GitHub `ghsa_id` + `cve_id` + `identifiers`, NVD or KEV's CVE, Wordfence's UUID + `cve`. Never OSV `related`. At least one.             |
| `title`                     | The Source's short title or summary, or null.                                                                                                                                                                                           |
| `description`               | Plain text, or null.                                                                                                                                                                                                                    |
| `scores`                    | `{ version: "2.0" \| "3.0" \| "3.1" \| "4.0", score, vector, fromCveRecord? }`. Set `fromCveRecord` on a score the CVE record's own filer gave, even if this Source relays it (NVD's "Secondary" CNA metric).                           |
| `publishedAt`, `modifiedAt` | Dates, or null.                                                                                                                                                                                                                         |
| `exploitedAt`               | KEV's `dateAdded`. Ignored from any reader whose origin is not `kev`.                                                                                                                                                                   |
| `affected`                  | `{ identifier, versions }`: an Identifier of any kind but `keyword` (package with OSV ecosystem names such as `Packagist`, `PyPI`, `npm`; CPE 2.3; WordPress slug; GitHub repo; CVE vendor and product), and its versions as published. |
| `references`                | Reference URLs, each typed Advisory, Patch, Exploit or Other (ADR-0032). WordPress plugin and theme slugs are read from these.                                                                                                          |

Every draft is first trimmed to the size limits (`fitAdvisoryDraftToLimits`: duplicates removed, then the first entries kept), so a very large upstream record still counts, then checked with zod (`checkAdvisoryDraft`) before the merge sees it: strict shape, size limits, scores 0 to 10, real dates, text Postgres can store. A reader that throws, or a draft that fails the check, marks that one record unreadable; the rebuild counts it per Source and carries on. The Advisory that record is linked to is **frozen**: kept exactly as it is, with its Aliases and Matches, until every record of it reads again. A broken reader release or an upstream format change therefore never deletes or degrades stored Advisories; it shows up as an unreadable count.

The reader's **origin** (`cve-record`, `nvd`, `github`, `wordfence`, `osv`, `kev`, `other`) ranks the Source when Sources disagree. It is set where the reader is registered, in our code, never from Source data, so no Source can promote itself or mark an Advisory Exploited.

## Merging

Drafts that share an Alias, directly or through others, form one Advisory, whatever order they come in. The field rules are ADR-0007's, made exact:

- **Severity:** a score marked `fromCveRecord` first, then by origin: CVE record, NVD, GitHub, Wordfence, OSV, other. Within the first one that has a score, CVSS 4.0 beats 3.1, 3.0, 2.0. A lower Source's 4.0 never beats a higher Source's 3.1. CISA KEV never sets a score.
- **Title:** GitHub's summary, Wordfence's title, then the first sentence of the description (up to 300 characters). With no description, any other title by the description order, then the display ID.
- **Description:** CVE record, NVD, GitHub, OSV, Wordfence, other, KEV.
- **Exploited:** the earliest KEV date, only while the CVE is in the latest KEV catalog (below). **Published:** the earliest, KEV aside. **Modified:** the latest. **First seen:** when the earliest record was fetched, and never later than what is stored.
- **Affected:** every entry from every Source, kept as published (ADR-0011).

**Conflicting CVE IDs.** If a group would hold two CVE IDs, it is split instead and recorded in `merge_conflicts` for the Admin page: drafts with one CVE group by that CVE; a draft with no CVE joins the single CVE group it touches; a draft with several CVEs, or touching several groups, is held back from every Advisory; a non-CVE Alias found in two groups goes to neither. The row disappears when the Sources stop disagreeing.

## Matching

Each Advisory is matched against every Catalog Identifier at once (`matchAdvisoryToProducts`), at the best tier per Product, recording the lowest-ID Identifier at that tier:

- **Exact:** package (ecosystem and name ignoring case; PyPI also treats `-`, `_`, `.` alike), CPE, WordPress slug (from drafts, or from `plugins.trac.wordpress.org/browser/<slug>/`, `wordpress.org/plugins/<slug>/` and the theme equivalents, exact hosts only, in the CVE record's own reference links: CVE List and NVD drafts, never a background link from another Source), GitHub repository.
- **CPE** is version-agnostic (ADR-0011): the Catalog's prefix, e.g. `cpe:2.3:a:php:php`, matches any Advisory CPE whose components it equals; `*` in the Catalog is a wildcard. Components compare whole.
- **Name:** CVE vendor and product, equal after `normaliseName`, never contained. "n/a" names match nothing.
- **Possible:** keywords of Products with no other Identifier, found as whole words in the title or description. A shared keyword matches every Product that has it.

Versions are never evaluated.

## Exploited follows the latest CISA KEV catalog only

CISA sometimes removes a CVE from KEV. A CVE counts as Exploited only while it is in the most recent KEV catalog download; once CISA removes it, it stops showing as Exploited at the next rebuild, without anyone acting.

The KEV adapter (ADR-0025, PR #5) downloads the whole catalog with a conditional request. Besides one record per CVE (external ID the CVE ID, payload CISA's entry as it is), each changed catalog yields one more `cisa-kev` record, external ID `kev-catalog-cve-list`, payload `{ catalogVersion, dateReleased, cveIds }`. A 304 changes nothing. The rebuild:

- never reads the list record as an Advisory record: `readRecordsToMerge` leaves it out, and it is never linked to an Advisory;
- reads it with `readLatestKevCatalog` (`cveIdsInLatestKevCatalog` in `@sti/core`, using the adapter's own record ID and payload type) and passes the set to the merge;
- sets Exploited only for an Advisory whose CVE is in that set. A per-CVE KEV record of a removed CVE stays stored but no longer counts. With no list stored, or one of the wrong shape, nothing is Exploited.

Nothing is tombstoned, no stored record is deleted, and the Source interface is unchanged. A CVE CISA adds back is Exploited again, with its KEV date.

## When it runs

`rebuildAdvisories` (in `@sti/db`) rebuilds everything: read every record that has a reader in pages, merge, match, and write only the differences (rows, Aliases, `source_records.advisory_id` links for attribution, Matches, conflicts). An Advisory keeps its database ID: it takes the row already shown under its display ID, else the oldest row holding one of its Aliases, so a GHSA that gains a CVE is renamed, not replaced. A second run with nothing new writes nothing.

It runs after every Sync that stored new or changed records, both on the server's schedule and in `bun run sync`, and by hand with `bun run rebuild-advisories` (after fixing a reader, or after `bun run catalog:load` changes Identifiers). It runs in one transaction under `pg_advisory_xact_lock`, so a failure leaves the previous Advisories and two processes never rebuild at once; one process also queues its own rebuilds. A failed rebuild never fails the Sync; the rebuilder stays pending and rebuilds after the next Sync even if that one stored nothing. The server's rebuilder also starts pending, so its first Sync rebuilds whatever it stored, catching up on records a restart left unmerged and on Catalog changes. No rebuild is started during shutdown.

## Decisions confirmed by the user (2026-12-19)

- Severity is chosen by Source rank, then CVSS version, with the CVE record's own score first. It is not the highest score across Sources.
- Title order: GitHub, then Wordfence, then the first sentence of the description.
- Drafts that name two CVEs are held back and listed in `merge_conflicts`, not merged.
- A full rebuild, written as differences, runs after every change. Revisit this in the bulk phase (ADR-0018).
- GitHub repos in reference links do not create Matches. Only explicit `affected` entries count.
- WordPress slugs are read only from the references of the CVE record (CVE List and NVD).
- Only the chosen score is stored on the Advisory. Every Source's score stays in its Source Record.
- Exploited follows the latest CISA KEV catalog only (above).

## Considered options

- **Merge inside the Sync runner, record by record.** Rejected: order-dependent, and a reader fix would need a refetch.
- **An incremental rebuild of only the touched Alias groups.** Better at the scale phase (ADR-0018), but needs the transitive closure of every changed Alias. The full rebuild is simple and correct for the testing phase and the MVP; the pure merge can be fed a subset later without changing.
- **Readers as a method on `Source`.** Workable, but couples the rebuild to constructing every Source, and was a shared interface other adapters were being written against.

## Consequences

- One full rebuild per Sync that changed anything. At hundreds of thousands of records (scale phase) it must become incremental.
- All scores stay in the raw records; only the chosen one is stored on the Advisory. The Advisory page can show the rest by running the readers on its linked records.

## Security

- Readers parse untrusted payloads with zod; drafts are checked again before merging. Errors and logs carry counts, Source IDs and error names only, never record text (ADR-0022).
- Only a `kev` reader can mark an Advisory Exploited, only for a CVE named in the stored KEV catalog list, and origins come from our code.
- A suspicious merge of two CVEs is flagged and held back, which limits what one compromised Source can join.
- All writes go through Drizzle; the only raw fragments are bound `sql` templates. Text is stored as data and shown escaped.
