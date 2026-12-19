# Prefer structured Sources; scrape only when nothing else exists

Every Source uses one of four Routes, preferred in this order:

1. **Aggregator APIs**: none needs a key, and one adapter covers thousands of Products.
   - The official **CVE List**: the `cveawg.mitre.org` API, plus the CVEProject/cvelistV5 hourly delta downloads. It has the newest CVEs, with vendor and product names filled in.
   - **OSV.**
   - **NVD**: CVSS scores and CPEs, when it gets to them (ADR-0005).
   - **GitHub Advisories.**
   - **CISA KEV.**
2. **Feeds**: RSS or Atom from vendors and projects (php.net, wordpress.org, Drupal, Joomla, any GitHub `releases.atom`). One generic adapter covers all of them, and they produce Bulletins (ADR-0012).
3. **Keyed APIs**: Wordfence Intelligence v3. It needs a free key and has the best data on WordPress plugins and themes.
4. **Scraping**: only for a Product that no other Route covers. CSS selectors live in configuration, and robots.txt and the site's terms are checked first.

The Routes are not alternatives to one another. For a Product, every available Source on Routes 1–3 runs and the results merge (ADR-0007), because the Sources overlap without any one being complete: OSV, for example, has no WordPress plugin data at all. "Fallback" means that when a Source fails, the others carry on. A Product left with no working Source is shown as not covered, rather than silently empty.

## Considered options

- **WPScan API.** Rejected: 25 calls a day, and only for non-commercial use.
- **Scraping as a general approach.** Rejected: pages change without notice and break silently, while every major source tested offers JSON or a feed.

## Security

Scraping and feeds fetch only allow-listed hosts over https, with redirects re-checked against private addresses. Scraped HTML is reduced to text and never rendered. See ADR-0022.
