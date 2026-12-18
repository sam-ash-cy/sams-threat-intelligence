# One Advisory per vulnerability, merged by Alias, with raw records kept

The same vulnerability arrives from several Sources under different IDs (a CVE from NVD, a GHSA from GitHub, a PKSA from Packagist, a UUID from Wordfence). Every fetched item is first stored as a **Source Record** holding the raw payload. Records that share an Alias are then merged into one **Advisory**, which is displayed under its CVE ID when it has one. Where Sources disagree, for example on severity, the Advisory takes the value from the highest-ranked Source and keeps the others visible. Exploited status comes only from CISA KEV.

Keeping the raw Source Records means a bug in merging or matching can be fixed by rebuilding Advisories from the database, without fetching everything again. That matters because NVD allows only 5 requests per 30 seconds without a key.
