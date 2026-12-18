# Prefer structured Sources; scrape only when nothing else exists

Every Source uses one of four Routes, preferred in this order:

1. **Aggregator APIs**: OSV, NVD, GitHub Advisories, CISA KEV. One adapter covers thousands of Products, and none needs a key.
2. **Feeds**: RSS or Atom from vendors and projects (php.net, wordpress.org, Drupal, Joomla, any GitHub `releases.atom`). One generic adapter covers all of them.
3. **Keyed APIs**: Wordfence Intelligence v3, which needs a free key and is the best data on WordPress plugins and themes.
4. **Scraping**: only for a Product that no other Route covers. CSS selectors live in configuration, and robots.txt and the site's terms are checked first.

The Routes are not alternatives to one another. For a Product, every available Source on Routes 1–3 runs and the results merge (ADR-0007), because the Sources overlap without any one being complete: OSV, for example, has no WordPress plugin data at all. "Fallback" means that when a Source fails, the others carry on, and a Product left with no working Source is shown as uncovered rather than silently empty.

## Considered options

- **WPScan API.** Rejected: 25 calls a day, and only for non-commercial use.
- **Scraping as a general approach.** Rejected: pages change without notice and break silently, while every major source tested offers JSON or a feed.
