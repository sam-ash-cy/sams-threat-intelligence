# Stat tiles read 12 weekly counts from one route

Status: Accepted. Refines ADR-0016 and ADR-0029.

ADR-0029 left the stat tiles of ADR-0016 for later. They now read `GET /api/stats`, with an optional `category` slug or `product` comma list (up to 200 slugs, so the Following view is one request).

The response holds `to` (the time it was counted) and four arrays of 12 counts, oldest first. Each count covers 7 days, and the last week ends at `to`:

- `newAdvisories`: matched Advisories published that week;
- `critical`: those of them that are Critical;
- `exploited`: matched Advisories CISA added to KEV that week;
- `bulletins`: Bulletins published that week.

"Matched" means what the Advisory list means: an exact or name Match, never only a possible one (ADR-0005). A time exactly 7 days before `to` belongs to the older week. The tile shows the last count, the change against the one before it, and all 12 as a sparkline. The response is cached like every other route (ADR-0029).

## Considered options

- **Counts inside the Advisory list response.** That would recount on every page and every filter change, and the tiles ignore the list's filters anyway.
- **Calendar weeks (Monday to Sunday).** A tile would then show only one or two days on a Monday. Rolling 7-day weeks always compare like with like.
- **A `weeks` query parameter.** Only 12 are drawn. Add it when a page needs another range.
