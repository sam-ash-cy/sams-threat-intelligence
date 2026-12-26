# Catalog seed files

The Vendors, Categories and Products to watch. There is one shared Catalog, curated by the Admin.

The database is the source of truth. These YAML files are the format for bulk import and export:

- `bun run catalog:load [file]` imports a file. Importing it again is safe: a Product is found by its slug, or else by its exact or name Identifiers, and updated instead of duplicated. A Product found by its Identifiers keeps the slug it has in the database.
- `bun run catalog:export [file]` writes the database's Catalog as one file.
- The Catalog editor on `/admin` opens one Product or Category in this format and saves it into the database with the same checks as `catalog:load`. It never writes these files: export first if a file should keep an edit, since loading a file again sets what it lists back to what it says.
- `bun run catalog:gaps [--days N]` lists CVEs of the last N days (default 90) whose CPE or CVE vendor belongs to a known Vendor but which matched none of its Products: add the Product, or an Identifier.
- `taxonomy.yaml` is the navigation tree: the 29 sections and the groups under them, all seeded inactive until they have content, except the Categories a filter fills. Load it with `bun run catalog:seed-taxonomy` (the same as `bun run catalog:load catalog/taxonomy.yaml`), safe to repeat; it also gives the starter Categories a parent.
- `starter.yaml` is the small set used for testing. Every server start loads the Categories, Vendors and Products of every file here that the database does not hold yet (`--new-only`), so new entries arrive on a restart and the Admin's edits are never overwritten. Changes to entries the database already holds are loaded with `bun run catalog:load-all`.

## Domain files

`vendors.yaml` holds the Vendors and `taxonomy.yaml` the Categories. Declare a new Category there rather than in a domain file: two domain files that each need a Category from the other cannot be loaded. The domain files hold the Products, each with at least one exact or name Identifier:

- `languages-and-runtimes.yaml`
- `operating-systems.yaml`
- `databases-and-data.yaml`
- `web-servers-and-proxies.yaml`
- `browsers-and-desktop.yaml`
- `network-and-infrastructure.yaml`
- `cloud-and-containers.yaml`
- `security-products.yaml`
- `iot-and-industrial.yaml`
- `frameworks-and-libraries.yaml`
- `packages-by-ecosystem.yaml`: package names picked once from the download and dependent counts of [ecosyste.ms](https://packages.ecosyste.ms) (CC BY-SA 4.0), never synced
- `cms-and-web-apps.yaml`
- `developer-tools.yaml`
- `chips-and-firmware.yaml`
- `phones-and-devices.yaml`
- `systems-and-virtualisation.yaml`
- `business-and-creative-apps.yaml`
- `ai-and-blockchain.yaml`

`bun run catalog:load-all` loads every `.yaml` file here (except `export.yaml`) in one transaction. Each file is loaded after the files that declare a Vendor or Category it names, so a new file needs no change to the script. Running it again is safe, but like `catalog:load` it sets what the files list back to what they say.

`load-catalog-domain-files.db.test.ts` checks every `.yaml` file here; a new domain file needs no change to it.

## Identifier kinds

- `package: { ecosystem, name }`: exact. OSV, GitHub Advisories, Packagist.
- `cpe`: exact. NVD, but only for the CVEs NVD has analysed.
- `wordpress-plugin` / `wordpress-theme`: exact. Wordfence, and the reference links in CVE records.
- `github-repo`: exact. Repository security advisories and releases.
- `cve-name: { vendor, product }`: name tier. Must equal the names in CVE records after normalising.
- `endoflife-date`: the Product's name on [endoflife.date](https://endoflife.date), such as `nodejs`. Lifecycle and release data only; it finds no Advisories and leaves keyword matching on.
- `keywords`: last resort, shown only as possible matches.

`feeds` lists the RSS/Atom feeds owned by a Product; their posts become Bulletins. A Product feed is a plain URL, or an object with its `url` and, optionally, a `publisher`, a `publisher-kind` and `terms`, written as for a Category feed below. Left out, the feed is named after its host, its Bulletins show no publisher label, and it gets the conservative default.

## Vendors

A top-level `vendors:` list. Each Vendor has a `name`, and optionally a `slug` (made from the name if left out), `description` (our own words), `website` and `security-url` (https only), and its names in outside systems:

- `cpe-vendors`: the vendor part of its CPEs, such as `microsoft` (lower-cased).
- `cve-vendors`: the vendor as written in CVE records, compared after normalising like `cve-name`.

These names never match Advisories; they only let `catalog:gaps` find CVEs from the Vendor that matched none of its Products. A name belongs to one Vendor.

A Product names its Vendor by slug with `vendor:`. The Vendor may be in the same file or already in the database; otherwise the load is refused. A Product may also have a `description` (our own words) and a `website` (https). Like the rest of a Product, these follow the file: left out, they are cleared.

```yaml
vendors:
  - name: The PHP Group
    slug: php-group
    website: https://www.php.net
    cpe-vendors: [php]
    cve-vendors: [PHP Group]
products:
  - name: PHP
    vendor: php-group
    description: The PHP language.
```

## Categories

Each Category has a `name`, and optionally a `slug` (made from the name if left out) and `watch-all`. These keys are optional too; a file without them loads as before:

- `kind`: `products` (the default), `advisory-filter`, `feed` or `directory`: what fills its main list.
- `section: true`: a top-level section of the navigation. A section has no parent. Once any section exists, every other active Category needs a parent.
- `position`: a section's place on the Categories page, first 0. Left out, it is the section's place among the sections of its file, so `taxonomy.yaml` sets the order by listing them. Only a section has one.
- `parents`: `[{ name: Software, position: 2 }]`. Several are allowed; `position` (default 0) orders it among that parent's children. Left out, the Category keeps the parents it has in the database; `parents: []` removes them. At most 3 levels deep, counting the levels already in the database, no cycles.
- `related`: names of related Categories. Left out, the Category keeps the ones it has in the database; `related: []` removes them.
- A parent, a related Category or a Product's Category may be one the file does not declare: it then refers to the Category already in the database whose slug is made from the name (so the slug itself works too). The load is refused if there is none. Naming a Category this way changes none of its fields; a seeded Category that was hidden only for being empty is switched on once the load gives it a Product or an active child.
- `description`, `icon` (one of `CATEGORY_ICONS` in `packages/core/src/domain/catalog.ts`), `seo-title`, `seo-description`, `featured: true`.
- `links`: `[{ label: NIST CSF, url: "https://..." }]`, https only.
- `filter`: for `advisory-filter` only, the Advisories it lists. Each key is a clause and all must hold; a list passes on any of its values. Keys: `cwe` and `capec` (numbers), `severity` (`critical`, `high`, `medium`, `low`), `exploited`, `ransomwareUse`, `exploitReference` and `maliciousPackage` (only `true`), `epssAtLeast` (0 to 1), `attackVector` (`network`, `adjacent`, `local`, `physical`), `ecosystem` (OSV names such as `npm`, `PyPI`) and `publishedWithinDays` (up to 3650). At most 8 clauses and 50 values; any other key is refused. Example: `filter: { cwe: [94, 77, 78, 502], attackVector: [network] }`.
- `feeds`: RSS or Atom feeds the Category owns. Their items become Bulletins with no Product, shown as the Category's news. Any kind may own feeds. Each has a `url` (public https), a `publisher` (our own name for it, such as `CISA`) and a `publisher-kind`: `official` (government or CERT), `vendor`, `project`, `research` or `outlet`. Add `terms` once the feed's terms are read: `terms-url`, `credit`, `store`, `display`, `redistribute`, `commercial`, `logos`, `reviewed-at` (quoted, `"YYYY-MM-DD"`), `review` and optionally `caveats`, and `licence` and `licence-url` for a licence that asks for a link to it (the UK's Open Government Licence), with the values of `SourceTerms` in `packages/core/src/sources/source-terms.ts`. Left out, the feed shows title, publisher, date and link only. A feed whose `commercial` is `non-commercial` or `permission-required` is refused. One URL may be listed by several Categories, with the same publisher and terms, and is still one Source; a URL a Product lists is refused, and the other way round, unless one file moves it across. A feed whose terms say `store: metadata-only` keeps no summary. Like the rest of a Category, `feeds` follow the file: left out, they are cleared. Official sources come first: CISA, national CERTs and vendor PSIRTs before any outlet.
- `active`: left out, the Category is active once it has something to show: a Product (in the file or already in the database), a filter, a feed, a description with at least one link, or an active child Category. `active: true` on an empty Category is refused; `active: false` keeps it hidden.

```yaml
categories:
  - name: Standards & Compliance
    kind: directory
    section: true
    icon: scale
  - name: NIST CSF
    kind: directory
    parents: [{ name: Standards & Compliance, position: 1 }]
    description: The NIST Cybersecurity Framework.
    links: [{ label: NIST CSF, url: "https://www.nist.gov/cyberframework" }]
  - name: Cybersecurity News
    kind: feed
    section: true
    feeds:
      - url: https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml
        publisher: NCSC
        publisher-kind: official
```

`watch-all` lists Identifier kinds the Category watches in full, on `products` Categories only. Only `wordpress-plugin` and `wordpress-theme` are allowed:

```yaml
categories:
  - name: WordPress plugins
    watch-all: [wordpress-plugin]
```

It changes nothing that is synced: Wordfence keeps every record in its feed whatever the Catalog lists, and the matcher links each record to the Products that list it. The field is still accepted and stored, so existing Catalog files load.
