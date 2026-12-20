# The navigation taxonomy: the brief's sections on top, the requested groups mapped into them

Status: Accepted by the owner on 2026-12-20. The structure is decided by ADR-0039; this ADR decides what goes in it. The exact mapping lands as one reviewable catalog file.

## Context

The brief lists 30 navigation sections; the requested taxonomy has 27 groups, about 800 items and an "Additional" list (`docs/research/requested-categories.md`, `docs/research/platform-brief.md`). They do not line up one to one, and 17 names appear in two groups (Artificial Intelligence News, Authentication Bypass, Business Email Compromise, Cloud Vulnerabilities, Corporate Data Exposure, Domain Intelligence, GPU Security, Geopolitical Cyber Threats, Mobile Device Forensics, Mobile Malware, Post-Quantum Cryptography, Ransomware Groups, Security Auditing, Security Conferences, Threat Intelligence Platforms, Vendor Security Advisories, Vulnerability Scanners).

## Decision

- **Top level: the brief's sections, less the dashboard.** "Intelligence Dashboard" is the home page, not a Category, so 29 sections are top-level Categories.
- **Level 2: the requested groups**, placed under the sections below. **Level 3: the requested items.**
- **One record per concept.** A concept asked for twice is one Category with two parents; a test on the taxonomy file fails if any name or slug is seeded twice. Near-duplicates ("Remote Code Execution" and "RCE") become one name.
- **Seed everything, switch on what has content** (ADR-0039). Of the 300+ seeded subcategories, only those with Products, a filter, a feed or directory text are active.
- **The file:** `catalog/taxonomy.yaml`, imported with `catalog:load` (ADR-0036). Each entry gives slug, name, kind, parents, and its filter, feeds or links.

| Requested group                     | Section(s)                                                                                                  | Main kind                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1 Vulnerabilities                   | Vulnerabilities & CVEs; zero-day items under Zero-Day Intelligence; exploit items under Exploits & Research | advisory-filter                            |
| 2 Patches, updates and advisories   | Patches & Security Updates                                                                                  | products                                   |
| 3 Cyber threat intelligence         | Threat Intelligence; actor items under Threat Actors & APT Groups                                           | feed, reference (ADR-0052)                 |
| 4 Malware                           | Malware Intelligence                                                                                        | feed, reference                            |
| 5 Cybersecurity news                | Cybersecurity News                                                                                          | feed                                       |
| 6 Software and applications         | Software & Applications                                                                                     | products                                   |
| 7 Network security                  | Network Security                                                                                            | products, directory                        |
| 8 Cloud                             | Cloud Security                                                                                              | products, feed                             |
| 9 AI and emerging technology        | AI & Emerging Technology                                                                                    | feed, products                             |
| 10 Identity and access              | Identity & Access Security                                                                                  | products, advisory-filter                  |
| 11 Forensics and incident response  | Digital Forensics                                                                                           | directory, feed                            |
| 12 OSINT                            | OSINT Intelligence                                                                                          | directory                                  |
| 13 Application and web security     | Application Security                                                                                        | advisory-filter                            |
| 14 Hardware, firmware and IoT       | Hardware & Firmware; IoT & Industrial Security                                                              | products, feed                             |
| 15 Penetration testing and research | Exploits & Research; Research & Whitepapers                                                                 | feed, directory                            |
| 16 Ransomware and breaches          | Ransomware Intelligence; Data Breaches & Leaks                                                              | feed, advisory-filter (KEV ransomware use) |
| 17 Cryptography                     | Cryptography                                                                                                | products, directory                        |
| 18 Security products and vendors    | Security Tools & Products; Security Vendors                                                                 | products, directory                        |
| 19 Standards and compliance         | Cybersecurity Standards & Compliance                                                                        | directory                                  |
| 20 Mobile and telecom               | Level 2 under Network Security, also under Hardware & Firmware                                              | products, feed                             |
| 21 Email and messaging              | Level 2 under Application Security, also under Threat Intelligence                                          | products, feed                             |
| 22 Dark web and underground         | Level 2 under Threat Intelligence                                                                           | directory only (no lawful free data)       |
| 23 Supply chain                     | Supply Chain Security                                                                                       | advisory-filter (OSV `MAL-`), feed         |
| 24 Critical infrastructure          | Critical Infrastructure                                                                                     | feed, products                             |
| 25 Technology news                  | Technology News                                                                                             | feed                                       |
| 26 Security tools directory         | Security Tools & Products                                                                                   | directory, products                        |
| 27 Education                        | Education & Resources                                                                                       | directory                                  |
| Additional                          | Placed one by one in the file                                                                               | as fits                                    |

## Considered options

- **The 27 groups as the top level.** Fewer sections, but it loses the brief's Zero-Day, Exploits, Ransomware, Threat Actors, Breaches, Vendors and IoT entry points.
- **Insert every requested phrase as its own Category.** Rejected: duplicates, and hundreds of empty pages.
- **Hard-code the 29 sections in React.** Rejected: ADR-0039 keeps Categories as data.

## Consequences

- The top bar's Categories menu (ADR-0016) lists the 29 sections from the tree and opens to level 2; level 3 lives on section pages. ADR-0049's sidebar was rejected.
- Renaming a Category keeps its slug; links and the sitemap stay stable.
- The mapping file is the place to argue about where a topic belongs, in review, not in code.
