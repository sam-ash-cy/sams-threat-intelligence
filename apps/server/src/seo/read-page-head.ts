import {
  ADMIN_PAGE_TITLES,
  type AdminPagePath,
  advisoryIdSchema,
  advisoryPageTitle,
  ecosystemPageTitle,
  FIXED_PAGE_TITLES,
  NOT_FOUND_TITLE,
  osvEcosystemNameSchema,
  productPageTitle,
  slugSchema,
  sourceIdSchema,
  THREAT_PROFILE_KIND_NAMES,
  threatProfileExternalIdSchema,
  threatProfilePageTitle,
} from "@sti/core";
import {
  type Database,
  hasEcosystemAdvisories,
  readAdvisoryHeadFacts,
  readCategoryHeadFacts,
  readProductHeadFacts,
  readThreatProfileHeadFacts,
  readVendorHeadFacts,
} from "@sti/db";
import { feedPaths } from "../feeds/create-feed-routes.ts";
import type { PageHead } from "./render-page-head.ts";

const NOT_FOUND = (path: string): PageHead => ({
  title: NOT_FOUND_TITLE,
  description: "This page does not exist.",
  path,
  noindex: true,
  notFound: true,
});

type FixedPagePath = keyof typeof FIXED_PAGE_TITLES;

/** What each fixed page's head has besides its title; `noindex` ones are never indexed. */
const FIXED: Record<FixedPagePath, Omit<PageHead, "path" | "title">> = {
  "/": {
    description:
      "The latest published vulnerabilities and security advisories, grouped by Product and Category, from official sources.",
    noindex: false,
  },
  "/categories": {
    description:
      "Every Category of watched technologies, with the Products and advisories in each.",
    noindex: false,
  },
  "/about": {
    description:
      "How this site matches advisories to products, who runs it and how to report a mistake.",
    noindex: false,
  },
  "/search": {
    description: "Search Products, Vendors and advisories.",
    noindex: true,
  },
  "/threat-profiles": {
    description:
      "Threat actors, malware, tools, campaigns and techniques from MITRE ATT&CK and the MISP galaxy.",
    noindex: false,
  },
  "/following": {
    description: "The Products and Vendors you follow.",
    noindex: true,
  },
  "/suggest": {
    description: "Suggest a Product to track, or a correction.",
    noindex: true,
  },
  "/products": {
    description: "Every tracked product, A to Z, with its security advisories.",
    noindex: false,
  },
  "/vendors": {
    description: "Every vendor of a tracked product, A to Z.",
    noindex: false,
  },
  "/news": {
    description: "Release notes and security news from official and vendor feeds.",
    noindex: false,
  },
  "/exploited": {
    description:
      "Advisories CISA lists as known to be exploited, newest added first, with zero-day labels.",
    noindex: false,
    feed: { title: "Newly known to be exploited", path: feedPaths.exploited },
  },
  "/this-week": {
    description:
      "The last 7 days: newly exploited and new critical advisories, and the latest security news.",
    noindex: false,
  },
  "/fix-first": {
    description:
      "Advisories for tracked products, most urgent first, with the rule in plain words.",
    noindex: false,
  },
  "/ecosystems": {
    description:
      "Security advisories by package ecosystem: npm, PyPI, Maven, Go, crates.io, NuGet, RubyGems and more.",
    noindex: false,
  },
  "/status": {
    description: "Every data source this site reads, when each last synced, its health and terms.",
    noindex: false,
  },
  "/privacy": {
    description:
      "What personal data this site keeps, why, for how long, who processes it and your rights.",
    noindex: false,
  },
  "/terms": {
    description: "The terms for using this site and its data, which is given as it is.",
    noindex: false,
  },
};

/**
 * The `<head>` for a page path of the website, from our own database only.
 * Unknown paths, and pages whose Product, Vendor,
 * Category or Advisory does not exist, are `noindex`.
 */
export async function readPageHead(db: Database, rawPath: string): Promise<PageHead> {
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
  if (Object.hasOwn(FIXED, path)) {
    const fixed = path as FixedPagePath;
    return { ...FIXED[fixed], title: FIXED_PAGE_TITLES[fixed], path };
  }
  // Admin pages are never indexed, whatever their sub-path.
  if (path === "/admin" || path.startsWith("/admin/")) {
    const title = ADMIN_PAGE_TITLES[path as AdminPagePath] ?? "Admin";
    return { title, description: "The Admin area.", path, noindex: true };
  }

  const [, section, rawKey, ...rest] = path.split("/");
  if (section === "threat-profiles" && rest.length === 1) {
    return readThreatProfileHead(db, path, rawKey, rest[0]);
  }
  if (rest.length > 0 || rawKey === undefined) return NOT_FOUND(path);
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return NOT_FOUND(path);
  }

  switch (section) {
    case "products": {
      const slug = slugSchema.safeParse(key);
      const product = slug.success ? await readProductHeadFacts(db, slug.data) : null;
      if (!slug.success || product === null) return NOT_FOUND(path);
      return {
        title: productPageTitle(product.name, product.vendor),
        description:
          product.description ??
          `Security advisories, fixes and support status for ${product.name}.`,
        path: `/products/${slug.data}`,
        noindex: false,
        feed: { title: `Advisories for ${product.name}`, path: feedPaths.product(slug.data) },
        jsonLd: {
          "@type": "Product",
          name: product.name,
          ...(product.description === null ? {} : { description: product.description }),
          ...(product.vendor === null
            ? {}
            : { brand: { "@type": "Organization", name: product.vendor } }),
        },
      };
    }
    case "vendors": {
      const slug = slugSchema.safeParse(key);
      const vendor = slug.success ? await readVendorHeadFacts(db, slug.data) : null;
      if (!slug.success || vendor === null) return NOT_FOUND(path);
      return {
        title: vendor.name,
        description:
          vendor.description ?? `Security advisories for the Products made by ${vendor.name}.`,
        path: `/vendors/${slug.data}`,
        noindex: false,
        feed: {
          title: `Advisories for ${vendor.name} products`,
          path: feedPaths.vendor(slug.data),
        },
      };
    }
    case "categories": {
      const slug = slugSchema.safeParse(key);
      const category = slug.success ? await readCategoryHeadFacts(db, slug.data) : null;
      if (!slug.success || category === null) return NOT_FOUND(path);
      const description =
        category.seoDescription ??
        category.description ??
        `Security advisories for ${category.name}.`;
      return {
        title: category.seoTitle ?? category.name,
        // The Admin's SEO title is the whole title.
        fullTitle: category.seoTitle !== null,
        description,
        path: `/categories/${slug.data}`,
        noindex: !category.hasContent,
        jsonLd: { "@type": "CollectionPage", name: category.name, description },
      };
    }
    case "advisories": {
      const id = advisoryIdSchema.safeParse(key);
      const advisory = id.success ? await readAdvisoryHeadFacts(db, id.data) : null;
      if (!id.success || advisory === null) return NOT_FOUND(path);
      const title = advisoryPageTitle(advisory.displayId, advisory.title);
      return {
        title,
        description: advisory.description === "" ? title : advisory.description,
        // An Alias's page is the same Advisory: the display ID is canonical.
        path: `/advisories/${encodeURIComponent(advisory.displayId)}`,
        noindex: false,
        ogType: "article",
        jsonLd: {
          "@type": "TechArticle",
          headline: title.slice(0, 110),
          identifier: advisory.displayId,
          ...(advisory.publishedAt === null
            ? {}
            : { datePublished: advisory.publishedAt.toISOString() }),
          ...(advisory.modifiedAt === null
            ? {}
            : { dateModified: advisory.modifiedAt.toISOString() }),
        },
      };
    }
    case "ecosystems": {
      const name = osvEcosystemNameSchema.safeParse(key);
      if (!name.success || !(await hasEcosystemAdvisories(db, name.data))) return NOT_FOUND(path);
      return {
        title: ecosystemPageTitle(name.data),
        description: `The latest security advisories for ${name.data} packages, newest first.`,
        path: `/ecosystems/${encodeURIComponent(name.data)}`,
        noindex: false,
        feed: {
          title: `Advisories for ${name.data} packages`,
          path: feedPaths.ecosystem(name.data),
        },
      };
    }
    default:
      return NOT_FOUND(path);
  }
}

/** `/threat-profiles/:sourceId/:externalId`. */
async function readThreatProfileHead(
  db: Database,
  path: string,
  rawSourceId: string | undefined,
  rawExternalId: string | undefined,
): Promise<PageHead> {
  let sourceId: string;
  let externalId: string;
  try {
    sourceId = decodeURIComponent(rawSourceId ?? "");
    externalId = decodeURIComponent(rawExternalId ?? "");
  } catch {
    return NOT_FOUND(path);
  }
  const source = sourceIdSchema.safeParse(sourceId);
  const external = threatProfileExternalIdSchema.safeParse(externalId);
  if (!source.success || !external.success) return NOT_FOUND(path);
  const profile = await readThreatProfileHeadFacts(db, source.data, external.data);
  if (profile === null) return NOT_FOUND(path);
  const label = THREAT_PROFILE_KIND_NAMES[profile.kind];
  // Descriptions keep Markdown links and ATT&CK citations; the tag wants plain words.
  const plain = profile.description
    .replace(/\(Citation: [^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return {
    title: threatProfilePageTitle(profile.name, profile.kind),
    description:
      plain === "" ? `${label} ${profile.name}: aliases, relations and linked advisories.` : plain,
    path: `/threat-profiles/${encodeURIComponent(source.data)}/${encodeURIComponent(external.data)}`,
    noindex: false,
  };
}
