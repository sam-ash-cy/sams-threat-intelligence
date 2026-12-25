import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { usePageTitle } from "../ui/page-title.ts";

/** `/about`: the method, who runs the site and how to report a mistake. Sources are on /status (ADR-0059). */
export function AboutPage() {
  usePageTitle(FIXED_PAGE_TITLES["/about"]);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="About">
        <p>
          This site collects published vulnerability information for a hand-picked list of products,
          such as PHP and WordPress, and groups it by category. Each advisory is merged from every
          data source that describes it, and lists those sources.
        </p>
        <p>No account is needed. What you Follow is kept in your own browser only.</p>
      </PageHeader>
      <PageSection title="How matching works">
        <p>
          An advisory is linked to a product by an <strong>exact</strong> match when a data source
          names the product's package, CPE, WordPress slug or GitHub repository; by a{" "}
          <strong>name</strong> match when it names the vendor and product as written in CVE
          records; and by a <strong>possible</strong> match when only a keyword fits. Possible
          matches are hidden unless you ask for them.
        </p>
      </PageSection>
      <PageSection title="Coverage">
        <p>
          Coverage says which data sources are currently able to report on a product. A product with
          no working source is shown as not covered, so an empty list there does not mean it has no
          vulnerabilities.
        </p>
      </PageSection>
      <PageSection title="Data sources and how fresh the data is">
        <p>
          Each data source is checked on its own schedule, from every hour to once a day. The{" "}
          <Link to="/status" className="text-accent underline underline-offset-2">
            data sources and status
          </Link>{" "}
          page lists every source, when it last synced, whether it is working, and its terms of use.
        </p>
      </PageSection>
      <PageSection title="Who runs this site">
        <p>
          This site is run independently. It is not affiliated with, endorsed by or sponsored by any
          vendor, project or agency it lists, including NIST, CISA and MITRE.
        </p>
        <p>
          Spotted a wrong match or a missing product? Tell us through{" "}
          <Link to="/suggest" className="text-accent underline underline-offset-2">
            Suggest a product
          </Link>
          , and say what is wrong in the details. For a mistake in an advisory itself, the advisory
          page links to each source that published it.
        </p>
      </PageSection>
      <PageSection title="NVD notice">
        <p>This product uses the NVD API but is not endorsed or certified by the NVD.</p>
      </PageSection>
    </div>
  );
}
