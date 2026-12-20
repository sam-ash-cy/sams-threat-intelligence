# Threat actors, malware, campaigns and techniques are reference profiles with their sources

Status: Accepted, for a later phase. It must not hold up the Category, Product and fix-first work.

## Context

The brief asks for threat-actor, malware and campaign databases. They are not Products and not Advisories. The open, reusable data is MITRE ATT&CK (STIX 2.1, royalty-free with attribution) and the MISP galaxy clusters (CC0 and BSD-2-Clause). Many indicator and malware feeds are non-commercial or need permission (ADR-0043), and dark-web data has no lawful free source (`docs/research/category-source-coverage.md`).

## Decision

- **A small reference domain:** `threat_profiles (id, kind, external_id, name, description, source_id, source_modified_at)` with kinds `actor`, `malware`, `tool`, `campaign` and `technique`; `threat_profile_aliases`; and `threat_relations (from_id, to_id, type, source_id, claim)`.
- **Two Sources on the Sync runner,** each checked weekly: ATT&CK's enterprise STIX bundle and the MISP galaxy repository's cluster files. A new Route value, `dataset`, marks downloads of whole reference datasets.
- **Every assertion keeps its source.** `claim` is `reported` when a Source states it, and `assessed` only for our own curated statements, which the Admin writes with a reason. Pages show which is which.
- **No merging across Sources by name.** An ATT&CK group and a MISP cluster are linked only when the MISP cluster cites the ATT&CK ID; otherwise they are two profiles.
- **Links to the rest of the site only when a Source supports them:** techniques to CAPEC (CAPEC's own ATT&CK mappings, ADR-0044), profiles to Bulletins and Advisories through names and IDs those Sources mention, reviewed in the Admin queue before showing.
- **Pages:** a profile with aliases, description, techniques, related malware and campaigns, and linked news and Advisories, as lists. A graph view can come later.
- **Out of scope:** dark-web collection, leaked credentials, malware samples, sandboxing and raw indicator feeds. Any of them needs its own legal, safety and product ADR.

## Considered options

- **Profiles as Products.** Rejected: different meaning and relations, and they would pollute Coverage and search.
- **Actor fields on Advisories.** Rejected: one actor relates to many Advisories and campaigns.
- **A full STIX graph platform.** Rejected as out of proportion: OpenCTI and MISP exist.

## Licensing

ATT&CK's terms and trademark notice ("MITRE ATT&CK®") and MISP's licences go into each Source's `terms` (ADR-0043).

## Security

STIX and JSON are validated with zod for the fields read; descriptions are plain text with Markdown links kept as https links only; nothing upstream is rendered as HTML (ADR-0022).
