import {
  ADMIN_PAGE_TITLES,
  type AdminPagePath,
  advisoryIdSchema,
  ecosystemPageTitle,
  FIXED_PAGE_TITLES,
  osvEcosystemNameSchema,
  slugSchema,
  sourceIdSchema,
  threatProfileExternalIdSchema,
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
  title: "Page not found",
  description: "This page does not exist.",
  path,
  noindex: true,
  notFound: true,
});

/** A fixed page's head, by path; `noindex` ones are never indexed. */
const FIXED: Record<string, Omit<PageHead, "path">> = {
  "/": {
    title: FIXED_PAGE_TITLES["/"],
    description:
      "The latest published vulnerabilities and security advisories, grouped by Product and Category, from official sources.",
    noindex: false,
  },
  "/categories": {
    title: FIXED_PAGE_TITLES["/categories"],
    description:
      "Every Category of watched technologies, with the Products and advisories in each.",
    noindex: false,
  },
  "/about": {
    title: FIXED_PAGE_TITLES["/about"],
    description:
      "How this site matches advisories to products, who runs it and how to report a mistake.",
    noindex: false,
  },
  "/search": {
    title: FIXED_PAGE_TITLES["/search"],
    description: "Search Products, Vendors and advisories.",
    noindex: true,
  },
  "/threat-profiles": {
    title: FIXED_PAGE_TITLES["/threat-profiles"],
    description:
      "Threat actors, malware, tools, campaigns and techniques from MITRE ATT&CK and the MISP galaxy.",
    noindex: false,
  },
  "/following": {
    title: FIXED_PAGE_TITLES["/following"],
    description: "The Products and Vendors you follow.",
    noindex: true,
  },
  "/suggest": {
    title: FIXED_PAGE_TITLES["/suggest"],
    description: "Suggest a Product to track, or a correction.",
    noindex: true,
  },
  "/products": {
    title: FIXED_PAGE_TITLES["/products"],
    description: "Every tracked product, A to Z, with its security advisories.",
    noindex: false,
  },
  "/vendors": {
    title: FIXED_PAGE_TITLES["/vendors"],
    description: "Every vendor of a tracked product, A to Z.",
    noindex: false,
  },
  "/news": {
    title: FIXED_PAGE_TITLES["/news"],
    description: "Release notes and security news from official and vendor feeds.",
    noindex: false,
  },
  "/exploited": {
    title: FIXED_PAGE_TITLES["/exploited"],
    description:
      "Advisories CISA lists as known to be exploited, newest added first, with zero-day labels.",
    noindex: false,
    feed: { title: "Newly known to be exploited", path: feedPaths.exploited },
  },
  "/this-week": {
    title: FIXED_PAGE_TITLES["/this-week"],
    description:
      "The last 7 days: newly exploited and new critical advisories, and the latest security news.",
    noindex: false,
  },
  "/fix-first": {
    title: FIXED_PAGE_TITLES["/fix-first"],
    description:
      "Advisories for tracked products, most urgent first, with the rule in plain words.",
    noindex: false,
  },
  "/admin": { title: ADMIN_PAGE_TITLES["/admin"], description: "The Admin area.", noindex: true },
  "/ecosystems": {
    title: FIXED_PAGE_TITLES["/ecosystems"],
    description:
      "Security advisories by package ecosystem: npm, PyPI, Maven, Go, crates.io, NuGet, RubyGems and more.",
    noindex: false,
  },
  "/status": {
    title: FIXED_PAGE_TITLES["/status"],
    description: "Every data source this site reads, when each last synced, its health and terms.",
    noindex: false,
  },
  "/privacy": {
    title: FIXED_PAGE_TITLES["/privacy"],
    description:
      "What personal data this site keeps, why, for how long, who processes it and your rights.",
    noindex: false,
  },
  "/terms": {
    title: FIXED_PAGE_TITLES["/terms"],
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
  const fixed = FIXED[path];
  if (fixed !== undefined) {
    return { ...fixed, path };
  }
  // Admin pages are never indexed, whatever their sub-path.
  if (path.startsWith("/admin/")) {
    const title = ADMIN_PAGE_TITLES[path as AdminPagePath] ?? FIXED_PAGE_TITLES["/admin"];
    return { ...NOT_FOUND(path), title, notFound: false };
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
        title: product.vendor === null ? product.name : `${product.name} by ${product.vendor}`,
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
      const title =
        advisory.title === advisory.displayId
          ? advisory.displayId
          : `${advisory.displayId}: ${advisory.title}`;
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

const KIND_LABEL = {
  actor: "Threat actor",
  malware: "Malware",
  tool: "Tool",
  campaign: "Campaign",
  technique: "ATT&CK technique",
} as const;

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
  const label = KIND_LABEL[profile.kind];
  // Descriptions keep Markdown links and ATT&CK citations; the tag wants plain words.
  const plain = profile.description
    .replace(/\(Citation: [^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return {
    title: `${profile.name} (${label})`,
    description:
      plain === "" ? `${label} ${profile.name}: aliases, relations and linked advisories.` : plain,
    path: `/threat-profiles/${encodeURIComponent(source.data)}/${encodeURIComponent(external.data)}`,
    noindex: false,
  };
}
