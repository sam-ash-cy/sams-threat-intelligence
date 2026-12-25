import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { buttonClass } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { GlyphIcon, type HeroGlyph, HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const inline = "text-accent underline underline-offset-2";

function AboutCard({
  glyph,
  title,
  children,
}: {
  glyph: HeroGlyph;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card as="section" aria-labelledby={`about-${glyph}`} className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-button bg-page text-accent">
          <GlyphIcon glyph={glyph} />
        </span>
        <h2 id={`about-${glyph}`} className="font-semibold text-heading">
          {title}
        </h2>
      </div>
      <div className="space-y-2 text-body text-text-secondary">{children}</div>
    </Card>
  );
}

/** `/about`: the method, who runs the site and how to report a mistake. Sources are on /status. */
export function AboutPage() {
  usePageTitle(FIXED_PAGE_TITLES["/about"]);
  return (
    <>
      <PageHero
        eyebrow="About"
        title="One place for every advisory that matters."
        art={<HeroArt glyph="info" />}
        description={
          <>
            <p>
              This site collects published vulnerability information for a hand-picked list of
              products, such as PHP and WordPress, and groups it by category. Each advisory is
              merged from every data source that describes it, and lists those sources.
            </p>
            <p className="mt-2">
              No account is needed. What you Follow is kept in your own browser only.
            </p>
          </>
        }
        actions={
          <>
            <Link to="/products" className={buttonClass("primary", "large")}>
              Follow your products
            </Link>
            <Link to="/status" className={buttonClass("on-dark", "large")}>
              Data sources and status
            </Link>
          </>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <AboutCard glyph="target" title="Coverage">
          <p>
            Coverage says which data sources are currently able to report on a product. A product
            with no working source is shown as not covered, so an empty list there does not mean
            it has no vulnerabilities.
          </p>
        </AboutCard>
        <AboutCard glyph="search" title="How matching works">
          <p>
            An advisory is linked to a product by an <strong>exact</strong> match when a data
            source names the product's package, CPE, WordPress slug or GitHub repository; by a{" "}
            <strong>name</strong> match when it names the vendor and product as written in CVE
            records; and by a <strong>possible</strong> match when only a keyword fits. Possible
            matches are hidden unless you ask for them.
          </p>
        </AboutCard>
        <AboutCard glyph="calendar" title="Data sources and how fresh the data is">
          <p>
            Each data source is checked on its own schedule, from every hour to once a day. The{" "}
            <Link to="/status" className={inline}>
              data sources and status
            </Link>{" "}
            page lists every source, when it last synced, whether it is working, and its terms of
            use.
          </p>
        </AboutCard>
        <AboutCard glyph="building" title="Who runs this site">
          <p>
            This site is run independently. It is not affiliated with, endorsed by or sponsored by
            any vendor, project or agency it lists, including NIST, CISA and MITRE.
          </p>
        </AboutCard>
        <AboutCard glyph="info" title="NVD notice">
          <p>This product uses the NVD API but is not endorsed or certified by the NVD.</p>
        </AboutCard>
        <AboutCard glyph="bubble" title="Get in touch">
          <p>
            Spotted a wrong match or a missing product? Tell us through{" "}
            <Link to="/suggest" className={inline}>
              Suggest a product
            </Link>
            , and say what is wrong in the details. For a mistake in an advisory itself, the
            advisory page links to each source that published it.
          </p>
        </AboutCard>
      </div>
    </>
  );
}
