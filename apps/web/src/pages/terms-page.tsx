import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { buttonClass } from "../ui/button.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { inlineLink, NoticeSection, PrivacyEmailLink } from "./privacy-page.tsx";

/** `/terms`: the terms of use, written from ADR-0077. */
export function TermsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/terms"]);
  return (
    <>
      <PageHero
        eyebrow="Terms"
        title="Terms of use"
        art={<HeroArt glyph="info" />}
        description={
          <p>
            By using this site you agree to these terms. They are short: the data is given as it is,
            it is not security advice, and you act on it at your own risk.
          </p>
        }
        actions={
          <Link to="/status" className={buttonClass("on-dark", "large")}>
            Data sources and their terms
          </Link>
        }
      />
      <div className="space-y-4">
        <NoticeSection title="Where the data comes from">
          <p>
            Every advisory, news item and threat profile here comes from public data sources, each
            with its own terms of use. The{" "}
            <Link to="/status" className={inlineLink}>
              data sources and status
            </Link>{" "}
            page lists every source and links its terms. Using that data elsewhere is subject to
            those terms as well as these.
          </p>
        </NoticeSection>
        <NoticeSection title="Given as it is">
          <p>
            The data is given as it is, with no warranty that it is complete, correct or current. A
            data source may be late, wrong or missing, and a product with no working source is shown
            as not covered.
          </p>
        </NoticeSection>
        <NoticeSection title="Not security advice">
          <p>
            Nothing on this site is security advice. Check the original advisory from the vendor or
            data source before you act, and decide for yourself what to fix and when. You act on the
            data at your own risk.
          </p>
        </NoticeSection>
        <NoticeSection title="Liability">
          <p>
            As far as the law allows, the site's owner is not liable for any loss or damage that
            comes from using the site or its data. Nothing in these terms limits liability that the
            law does not allow to be limited.
          </p>
        </NoticeSection>
        <NoticeSection title="Reporting a mistake">
          <p>
            Spotted a wrong match or a missing product? Tell us through{" "}
            <Link to="/suggest" className={inlineLink}>
              Suggest a product
            </Link>
            . For a mistake in an advisory itself, its page links to each data source that published
            it. For anything else, write to <PrivacyEmailLink />.
          </p>
        </NoticeSection>
        <NoticeSection title="Law">
          <p>
            These terms are governed by the law of England and Wales. How the site handles personal
            data is in the{" "}
            <Link to="/privacy" className={inlineLink}>
              privacy notice
            </Link>
            .
          </p>
        </NoticeSection>
      </div>
    </>
  );
}
