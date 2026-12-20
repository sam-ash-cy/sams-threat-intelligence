# Platform brief: Global Cyber & Technology Intelligence Hub

The owner's brief for where the project should go, recorded as given (2026-12-20). It is input, not a decision: [brief-vs-current-plan.md](brief-vs-current-plan.md) compares it with the ADRs and proposes how to get there.

## 1. Project objective

Build a premium, enterprise-grade cybersecurity and technology intelligence platform.

This must be a substantial information hub, not a basic blog, news website or static directory.

The platform should aggregate, organise, categorise, search, analyse and display information from across the global cybersecurity and technology industries.

The goal is a central destination where cybersecurity professionals, IT administrators, researchers, developers, businesses and technology enthusiasts can find the latest information about:

- Cybersecurity news
- Technology news
- Vulnerabilities and CVEs
- Security patches and software updates
- Zero-day vulnerabilities
- Exploits and security advisories
- Threat actors and APT groups
- Malware and ransomware
- Data breaches and leaks
- Software and applications
- Operating systems
- Cloud infrastructure
- Network security
- Artificial intelligence
- OSINT intelligence
- Digital forensics
- Security tools and products
- Hardware and firmware
- Emerging technologies
- Cybersecurity research
- Security standards and regulations

The platform must be scalable, expandable and capable of supporting hundreds or thousands of categories and subcategories.

## 2. Visual design and branding

Create a premium, modern cybersecurity intelligence aesthetic.

Design language:

- Dark navy background (#07111F).
- Secondary panels (#101D2D).
- Elevated cards (#16263A).
- Electric blue (#268CFF).
- Cyan highlights (#36D5F2).
- White primary typography.
- Muted blue-grey secondary typography.
- Subtle borders and dividers.
- Restrained glow effects.
- Modern outline icons.

Avoid:

- Cartoonish graphics.
- Excessive neon.
- Generic AI-generated website templates.
- Oversized empty spaces.
- Excessive gradients.
- Unnecessary animations.
- Inconsistent card layouts.

The interface should resemble a professional enterprise intelligence and security operations platform.

Use a consistent component library and design system.

## 3. Main website navigation

A comprehensive navigation system with these primary sections:

1. Intelligence Dashboard
2. Cybersecurity News
3. Technology News
4. Threat Intelligence
5. Vulnerabilities & CVEs
6. Zero-Day Intelligence
7. Exploits & Research
8. Patches & Security Updates
9. Software & Applications
10. Malware Intelligence
11. Ransomware Intelligence
12. Threat Actors & APT Groups
13. Data Breaches & Leaks
14. Network Security
15. Cloud Security
16. AI & Emerging Technology
17. OSINT Intelligence
18. Digital Forensics
19. Application Security
20. Hardware & Firmware
21. IoT & Industrial Security
22. Identity & Access Security
23. Security Tools & Products
24. Security Vendors
25. Supply Chain Security
26. Cryptography
27. Critical Infrastructure
28. Cybersecurity Standards & Compliance
29. Research & Whitepapers
30. Education & Resources

Mega-menus for major categories. Each main category has its own landing page and dedicated subcategory pages.

## 4. Category database

A database-driven category management system. Support:

- Parent categories.
- Child categories.
- Nested subcategories.
- Category descriptions.
- Category icons.
- Category images where useful.
- SEO titles.
- SEO descriptions.
- Category-specific data feeds.
- Related categories.
- Featured categories.
- Category ordering.
- Active/inactive status.

Administrators can create, edit, delete, reorder and expand categories without changing application code.

Initially populate at least 300 carefully organised subcategories across the 30 main divisions. Avoid duplicate categories and use a consistent taxonomy.

## 5. Homepage design

A highly informative intelligence dashboard homepage.

### Top navigation

- Logo.
- Global search.
- Main navigation.
- Latest intelligence.
- Categories.
- Research.
- User account.
- Notifications.

### Intelligence headline area

- Breaking cybersecurity alerts.
- Critical vulnerability notifications.
- Major security incidents.
- Important technology announcements.

### Live intelligence statistics

Data-driven counters for:

- Tracked vulnerabilities.
- Critical vulnerabilities.
- New security advisories.
- Tracked threat actors.
- Malware reports.
- Security incidents.
- Software updates.
- Active intelligence sources.

Only display genuine counts derived from available data. Never invent live statistics.

### Homepage content sections

1. Breaking Cybersecurity News.
2. Latest Technology News.
3. Critical Vulnerabilities.
4. Newly Disclosed CVEs.
5. Active Zero-Day Alerts.
6. Latest Security Patches.
7. Threat Actor Activity.
8. Malware Intelligence.
9. Ransomware Reports.
10. Recent Data Breaches.
11. Software Releases.
12. Cloud Security Alerts.
13. AI Security Developments.
14. Latest Security Research.
15. Featured Intelligence Reports.
16. Trending Categories.

Every section links to its archive or category.

## 6. Intelligence article system

Each article supports:

- Headline.
- Summary.
- Full content.
- Main category.
- Multiple subcategories.
- Publication date.
- Last updated date.
- Original source.
- Original source URL.
- Author or publisher.
- Featured image.
- Tags.
- Related articles.
- Related CVEs.
- Related software.
- Related threat actors.
- Related malware.
- Severity rating where applicable.
- Source confidence.
- Verification status.

Filters for date, category, subcategory, severity, vendor, software, threat actor, source, region and keywords. Full-text search.

## 7. Vulnerability intelligence database

A dedicated searchable vulnerability database. Include:

- CVE identifier.
- Vulnerability title.
- Description.
- CVSS score.
- Severity.
- Affected vendor.
- Affected products.
- Affected versions.
- Published date.
- Last modified date.
- Exploit availability.
- Known exploitation status.
- CISA KEV status.
- Available patches.
- Mitigations.
- References.
- Associated CWE.
- Associated attack techniques.

Filters for critical, high, medium and low severity. A dedicated page for every vulnerability.

## 8. Software and application database

A searchable technology directory. Include:

- Software name.
- Vendor.
- Description.
- Product category.
- Current version.
- Latest release date.
- Changelog.
- Supported operating systems.
- Official website.
- Security advisories.
- Known vulnerabilities.
- Available patches.
- End-of-life status.
- Related products.

Support Windows, Linux, macOS, Android, iOS, cloud software, enterprise applications, open-source software and commercial applications.

## 9. Threat intelligence database

Dedicated profiles for:

- Threat actors.
- APT groups.
- Ransomware groups.
- Malware families.
- Botnets.
- Campaigns.
- Attack infrastructure.
- Indicators of compromise.

Where supported, connect records to MITRE ATT&CK techniques.

Threat profiles contain:

- Name and aliases.
- Description.
- Attribution confidence.
- Known motivations.
- Targeted industries.
- Associated campaigns.
- Associated malware.
- Known techniques.
- Published reports.
- Related indicators.
- Historical activity.

Distinguish confirmed information from analyst assessments.

## 10. Live data sources and automation

Integrate legitimate public APIs, RSS feeds and official security advisory sources. Prioritise:

- NIST National Vulnerability Database.
- CISA Known Exploited Vulnerabilities.
- CISA Security Advisories.
- MITRE ATT&CK.
- GitHub Security Advisories.
- OSV Vulnerability Database.
- CERT/CC.
- Vendor security advisories.
- Microsoft Security Response Center.
- Apple Security Updates.
- Google Security Bulletins.
- Cisco Talos.
- Abuse.ch.
- AlienVault OTX.
- The Hacker News.
- BleepingComputer.
- SANS Internet Storm Center.

Use API integrations wherever possible. Use RSS where permitted. Implement scheduled data ingestion.

Provide:

- Source management.
- Feed management.
- Automatic synchronisation.
- Duplicate detection.
- Data normalisation.
- Error logging.
- Retry mechanisms.
- Source attribution.
- Last successful update timestamps.

Do not scrape websites in violation of their terms or republish restricted content.

## 11. AI intelligence engine

AI features that can:

- Categorise incoming articles.
- Identify related vulnerabilities.
- Summarise technical reports.
- Extract CVE identifiers.
- Identify software and vendor references.
- Detect duplicate reports.
- Connect related intelligence records.
- Generate searchable tags.
- Identify potentially important developments.
- Produce daily intelligence summaries.

AI-generated content must be labelled.

Never allow AI to invent vulnerability details, exploit status, threat attribution or security advisories.

Require source references and human review for sensitive or high-impact intelligence.

## 12. Search engine

Global search across:

- Articles.
- CVEs.
- Software.
- Vendors.
- Threat actors.
- Malware.
- Security advisories.
- Research.
- Categories.
- Tags.

Support:

- Autocomplete.
- Search suggestions.
- Advanced filters.
- Relevance ranking.
- Date sorting.
- Severity filtering.
- Search history.

## 13. Administrator control panel

Include:

- Homepage management.
- Article management.
- Category management.
- Subcategory management.
- Source management.
- API integrations.
- RSS feeds.
- User management.
- Roles and permissions.
- AI configuration.
- Review queue.
- Duplicate management.
- SEO settings.
- Analytics.
- Audit logs.
- System health.
- Scheduled tasks.

Administrators can manage the whole platform without editing code.

## 14. User features

- User registration.
- Login.
- User profiles.
- Saved articles.
- Saved vulnerabilities.
- Followed categories.
- Custom alert preferences.
- Email notifications.
- Personalised intelligence feeds.
- Search history.

Users can follow specific vendors, products, CVEs and threat actors.

## 15. Alert and notification system

Alerts for:

- Critical CVEs.
- New zero-days.
- Important patches.
- Exploited vulnerabilities.
- New ransomware campaigns.
- Data breaches.
- Threat actor developments.
- Software security updates.

Custom alert rules and severity thresholds.

## 16. Technical architecture

A secure, scalable, database-driven application. Suggested technology:

- Frontend: Next.js and React.
- Styling: Tailwind CSS.
- Backend: Next.js API routes or a dedicated backend.
- Database: PostgreSQL.
- Authentication: secure role-based authentication.
- Search: PostgreSQL full-text search initially, with an expandable search service.
- Background processing: scheduled jobs and queues.
- Data integrations: REST APIs and RSS.
- Hosting: scalable cloud infrastructure.

Keep API keys and secrets server-side.

Implement:

- Input validation.
- Rate limiting.
- Authentication security.
- Role-based access control.
- Database backups.
- Audit logging.
- Secure API endpoints.
- Error handling.
- Monitoring.

## 17. SEO and discoverability

- Unique URLs.
- SEO titles.
- Meta descriptions.
- Canonical URLs.
- XML sitemaps.
- Structured data where appropriate.
- Breadcrumbs.
- Internal linking.
- Category landing pages.
- Article archives.
- Pagination.
- Search-friendly content.

Avoid indexing empty, duplicate or low-quality pages.

## 18. Responsive design

Works across desktop, laptop, tablet and mobile. Prioritise desktop intelligence dashboards while ensuring mobile users can comfortably browse, search and read reports.

## 19. Build phases

1. Design system, navigation, homepage and responsive layout.
2. Category architecture and database.
3. Articles, intelligence records and search.
4. Vulnerability and software databases.
5. Threat intelligence databases.
6. API integrations and automated feeds.
7. AI intelligence engine.
8. Admin dashboard and user accounts.
9. Alerts, notifications and personalisation.
10. Security testing, SEO, performance and deployment.

## 20. Final requirement

Do not build a static visual prototype and present it as a completed platform. Build functional features connected to real databases and real data sources.

Clearly identify features that are:

- Fully implemented.
- Partially implemented.
- Awaiting API credentials.
- Awaiting external integration.
- Demonstration data only.

Start with a working foundation and progressively build the complete intelligence ecosystem. The final product should feel like a professional global cybersecurity and technology intelligence network.

## Design notes

- Modern typography and clean information hierarchy.
- Dense but organised information.
- Professional intelligence dashboards.
- Responsive desktop, tablet and mobile interfaces.
- A premium enterprise cybersecurity aesthetic. Take the design as described and improve on it.
- The owner shared a screenshot of a third-party threat-intelligence dashboard as inspiration. Take patterns from it but keep the site its own, unique thing. The screenshot is not stored in this repository because it shows someone else's product; its patterns are described in [brief-vs-current-plan.md](brief-vs-current-plan.md#design-direction).
- Everything should be simple and clearly categorised.
