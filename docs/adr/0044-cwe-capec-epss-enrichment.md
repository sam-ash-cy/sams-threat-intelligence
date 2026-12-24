# Advisories gain weaknesses (CWE), attack patterns (CAPEC), EPSS and CISA's enrichment

Status: Accepted. Extends the Advisory draft of ADR-0026 and the merge of ADR-0007. Feeds the filters of ADR-0041 and the ranking of ADR-0047.

## Context

CVE records carry CWE IDs in `problemTypes`; CISA's Vulnrichment adds CWE, CVSS and SSVC decision points to new CVEs as an ADP container inside the same records; NVD and GitHub add CWE too. None of this is stored today: an Advisory keeps a CVSS score and version, severity, ranges and the KEV date (`packages/db/src/schema.ts`). About 40 requested Categories are CWE sets. EPSS is FIRST's daily probability of exploitation per CVE.

## Decision

### From records we already fetch

- **CWE:** the CVE List, NVD and GitHub readers put CWE IDs into the draft. All are kept, each with the Sources that gave it, in `advisory_weaknesses (advisory_id, cwe_id, sources)`. `NVD-CWE-Other` and `NVD-CWE-noinfo` are dropped. No precedence is needed: an Advisory can have several weaknesses.
- **CVSS vector:** stored beside the score (`cvss_vector`), from the same Source that wins severity under ADR-0007, so attack-vector filters work.
- **Vulnrichment (CISA ADP):** the CVE List reader also reads the CISA-ADP container: CWE (as above, credited to CISA), and SSVC `exploitation` (`none`, `poc`, `active`), `automatable` and `technicalImpact`, stored in `advisory_ssvc`. It never sets `exploited_at`, which stays KEV-only (ADR-0007).
- **KEV:** the reader also keeps `knownRansomwareCampaignUse`.

### New reference data and one new Source

- **CWE and CAPEC catalogues:** loaded from MITRE's XML downloads into `cwe_entries` (ID, name, short description) and `capec_entries` with their CWE links, by a reference Source on the Sync runner, checked weekly (the runner's longest interval; the owner accepted weekly over monthly on 2026-12-24). The XML is parsed with entities off and size-capped (ADR-0027).
- **EPSS:** a new Source reading FIRST's daily bulk file (one download a day, never one request per CVE). It stores the latest score, percentile and score date per CVE in `epss_scores`, keyed by CVE ID so a score waits for its Advisory. History is not kept: FIRST publishes every past day's file, and the stored date says which day a score is from. The model version printed in the file is stored with it.

### Meaning stays separate

CWE and CAPEC are classifications; CVSS is severity; EPSS is a probability estimate; KEV and SSVC `active` are exploitation reports. Pages show each with its own label and date, and nothing combines them into one number (ADR-0047). A missing value shows as "no data", never as zero.

## Considered options

- **Keyword matching for weakness Categories.** Rejected: CWE exists and is explainable.
- **Keep every day's EPSS score.** Around 300,000 CVEs a day; the archive already exists at FIRST. Revisit if trends are wanted, as weekly snapshots.
- **Ask the EPSS API per Advisory.** Rejected: the daily file is one request.

## Migration and compatibility

One migration adds the tables and `cvss_vector`. Existing Advisories gain CWE, vector and SSVC through a rebuild from stored Source Records (ADR-0026, ADR-0028), with no refetch. The Advisory API adds `weaknesses`, `ssvc`, `epss` and `cvssVector`.

## Licensing

MITRE's CWE and CAPEC notices, FIRST's attribution for EPSS (its commercial terms are unclear and must be confirmed before launch, ADR-0043) and CISA's credit for Vulnrichment go into each Source's `terms`.

## Security

IDs are validated (`CWE-` and digits, scores 0–1, known SSVC values) before storing; descriptions are plain text.
