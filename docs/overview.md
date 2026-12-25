# Overview

## What it does

Threat Intel is a website that shows the newest published vulnerabilities for the
software people care about: languages such as PHP, platforms such as WordPress and
its plugins, operating systems, network devices, cloud services and open-source
packages.

It collects advisories from public sources on a schedule, merges the records that
describe the same vulnerability into one Advisory, and links each one to the
Products it affects. Visitors can then:

- see the latest and the known-exploited Advisories, and what is new this week;
- open a Product or Vendor and see its Advisories, fixes, releases and news;
- read a "Fix this first" list ranked by exploitation, likelihood and severity,
  with the reason for each place shown;
- search across Products, Advisories, Categories and news in one box;
- follow Products and Vendors, kept in their own browser, with no account;
- subscribe to Atom feeds and download lists as CSV;
- suggest a Product, an Identifier, a feed or a correction.

## Who it is for

Developers, system administrators and small security teams who want one calm,
dense place to answer "is anything I use affected, and what do I fix first?"
without signing up or paying for a threat intelligence platform.

One Admin runs the site: they curate the Catalog, review uncertain matches and
Suggestions, and watch the Sources. Visitors have no accounts.

## Where the data comes from

Every piece of data on the site comes from a named Source, and each Source's terms
are recorded beside its code. The `/status` page lists them with their health.

| Data                         | Sources                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------- |
| Vulnerabilities              | CVE List (CVE Program), NVD, GitHub Advisories, OSV, Wordfence Intelligence |
| Vendor advisories            | CSAF providers (Siemens, CISA ICS), Microsoft MSRC                           |
| Exploitation and likelihood  | CISA Known Exploited Vulnerabilities (KEV), FIRST EPSS                      |
| Weakness and attack patterns | MITRE CWE and CAPEC                                                          |
| Releases and support dates   | endoflife.date                                                               |
| Threat profiles              | MITRE ATT&CK, MISP galaxy                                                    |
| News                         | RSS and Atom feeds of vendors, projects and official bodies (CISA, UK NCSC) |

The site never scrapes when a structured source exists, never fetches when a
page loads, and never guesses a fix: a fixed version is shown only when a Source
states it.

## What it is not

- Not a scanner: it tracks Products, not the versions installed on your machines.
- Not an AI product: matching, severity and exploitation come only from Sources.
- Not a place for accounts or alerts yet: those come after the public launch.

See [pages.md](pages.md) for every page and [architecture.md](architecture.md) for
how it works. The words used here (Product, Advisory, Bulletin, Source and so on)
are defined in [CONTEXT.md](../CONTEXT.md).
