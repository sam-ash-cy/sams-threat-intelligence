# Each reference is an Advisory, Patch, Exploit or Other link

Status: Accepted. Refines ADR-0026 (the draft's `references`) and ADR-0016 (the Advisory page's References section).

ADR-0016 groups an Advisory's references as Advisory, Patch, Exploit and Other, but the draft held bare URLs. Most Sources already say what each link is, so we keep that instead of guessing from the URL.

## Where the type comes from

A draft's `references` are now `{ url, type }`, with `type` one of `exploit`, `patch`, `advisory`, `other` (`packages/core/src/merge/advisory-reference.ts`). Each reader maps its Source's own labels with `referenceTypeFromTags`, after lower-casing and turning spaces into hyphens:

| Source                        | Label read                      | Type                                                                                 |
| ----------------------------- | ------------------------------- | ------------------------------------------------------------------------------------ |
| CVE List (CVE JSON 5) and NVD | `tags`                          | `exploit` Exploit; `patch` Patch; `vendor-advisory`, `third-party-advisory` Advisory |
| OSV                           | `type`                          | `EVIDENCE` Exploit; `FIX` Patch; `ADVISORY` Advisory                                 |
| GitHub Advisories, Wordfence  | none: their APIs give bare URLs | Other                                                                                |

Every other label (`WEB`, `PACKAGE`, `REPORT`, `mailing-list`, `x_refsource_*` and so on) is Other. A label of the wrong shape is ignored, so it never makes the record unreadable.

## One precedence when labels disagree

**Exploit, then Patch, then Advisory, then Other**: the first of these that any label gives the link wins. The same rule settles a link with several tags (CVE's `["vendor-advisory", "patch"]` is Patch), a link listed twice in one draft, and a link two Sources type differently. It does not depend on which Source said it, so the merge stays order-free (ADR-0007). An Exploit or Patch label is the more specific, more useful claim; Advisory and Other are the defaults most links fall into.

The merge (`mergeReferences`) lists each URL once, in first-seen order, with the winning type. The Advisory page reads references again from the linked Source Records with the same readers and the same merge (ADR-0026), keeps only http(s) links (ADR-0022), and the API returns `references: { url, type }[]`. The page shows them under Advisory, Patch, Exploit and Other headings, leaving out empty groups.

## Existing data

References are not stored on the Advisory: the page reads them from the stored Source Records on every request. Types therefore show for every existing Advisory as soon as this is deployed, with no migration and no rebuild. Matching still reads only the CVE record's reference URLs for WordPress slugs (ADR-0026), unchanged.

## Considered options

- **Rank by Source origin**, as for severity. A Source that tags a link Patch is not less right because another Source ranks higher and leaves it untagged; most links are untagged in at least one Source.
- **Guess the type from the URL** (a `/commit/` link is a Patch, GitHub's own advisory URL is an Advisory). This would type GitHub Advisories and Wordfence links, but guesses can be wrong and the Sources' own labels already cover the CVE record. Add it later if Other proves too crowded.
