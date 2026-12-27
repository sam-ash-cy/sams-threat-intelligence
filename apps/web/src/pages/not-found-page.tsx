import { NOT_FOUND_TITLE } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { buttonClass } from "../ui/button.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SiteSearchForm } from "../ui/site-search-form.tsx";

/** An unknown address, slug or ID: a way on, by search, Categories or home. */
export function NotFoundPage({ what = "page" }: { what?: string }) {
  usePageTitle(NOT_FOUND_TITLE);
  return (
    <PageHero
      eyebrow="404 Page not found"
      title="This page isn't here."
      art={<HeroArt glyph="compass" />}
      description={
        <p>
          There is no such {what}. The link may be old, or the CVE may not be published yet. Try a
          search.
        </p>
      }
      actions={
        <>
          <Link to="/" className={buttonClass("primary", "large")}>
            Go home
          </Link>
          <Link to="/categories" className={buttonClass("on-dark", "large")}>
            Browse Categories
          </Link>
        </>
      }
    >
      <div className="max-w-xl">
        <SiteSearchForm />
      </div>
    </PageHero>
  );
}
