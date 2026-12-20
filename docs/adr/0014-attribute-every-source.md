# Show where every piece of data came from, and follow each Source's terms

Status: Accepted. Refined by ADR-0043: each Source records its terms as data, and the About page is built from them.

The site will be public (ADR-0015), so it republishes other organisations' data and must meet their terms. Every Advisory page lists the Sources it was built from, with a link to each original record. An About page lists every Source with its terms. The specific obligations known so far:

- **NVD:** its Terms of Use ask apps using the API to show, prominently, that they use the NVD API but are not endorsed or certified by NVD. The notice goes in the site footer. The NVD name must not be used to imply endorsement.
- **GitHub Advisory Database:** licensed CC BY 4.0. Attribution and a link to the licence appear on Advisories that use GitHub data, and on the About page.
- **CVE List:** the CVE Program's terms of use ask that its copyright notice be kept when the data is copied. It goes on the About page.
- **OSV:** gathers data from many upstream databases, each with its own licence. Each record's original source and link are shown.
- **Wordfence Intelligence:** the key stays private (ADR-0010). Its terms must be re-read for any display or attribution requirement before the public launch. This could not be confirmed during research.

## Consequences

The launch checklist for the public MVP includes re-reading each Source's terms. Adding a new Source means adding its terms to the About page in the same change.

## Security

Links to Sources open with `rel="noopener noreferrer"`. Attribution text comes from our own configuration, not from Source data. See ADR-0022.
