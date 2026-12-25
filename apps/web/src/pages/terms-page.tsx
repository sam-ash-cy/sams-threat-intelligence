import { FIXED_PAGE_TITLES, NVD_NOTICE } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { buttonClass } from "../ui/button.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { inlineLink, NoticeSection, PrivacyEmailLink } from "./privacy-page.tsx";

/** The licence or notice each main data source asks to be shown, with a link to its terms. */
const SOURCE_TERMS: readonly { name: string; url: string; notice: string }[] = [
  { name: "NVD", url: "https://nvd.nist.gov/developers/terms-of-use", notice: NVD_NOTICE },
  {
    name: "CISA Known Exploited Vulnerabilities",
    url: "https://github.com/cisagov/kev-data/blob/develop/LICENSE",
    notice: "Licensed CC0 1.0. Use of this data does not imply endorsement by CISA or DHS.",
  },
  {
    name: "OSV",
    url: "https://google.github.io/osv.dev/data/#data-sources",
    notice:
      "OSV gathers records from many databases, each under its own licence; each record links to its source.",
  },
  {
    name: "GitHub Advisory Database",
    url: "https://github.com/github/advisory-database/blob/main/LICENSE.md",
    notice: "Licensed CC BY 4.0.",
  },
  {
    name: "MITRE ATT&CK®",
    url: "https://attack.mitre.org/resources/legal-and-branding/terms-of-use/",
    notice:
      "© The MITRE Corporation. Reproduced and distributed with the permission of The MITRE Corporation. MITRE ATT&CK® and ATT&CK® are registered trademarks of The MITRE Corporation.",
  },
  {
    name: "MISP galaxy",
    url: "https://github.com/MISP/misp-galaxy/blob/main/LICENSE.md",
    notice: "Dual-licensed CC0 1.0 or BSD 2-Clause.",
  },
];

/** `/terms`: the terms of use, written from docs/adr/0077 and the data sources' own terms. */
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
            These terms apply to your use of this site and its data. Please read them: they limit
            what we are responsible for.
          </p>
        }
        actions={
          <Link to="/status" className={buttonClass("on-dark", "large")}>
            Data sources and their terms
          </Link>
        }
      />
      <div className="space-y-4">
        <NoticeSection title="Accepting these terms">
          <p>
            By using this site, its API or its feeds, you accept these terms. If you do not accept
            them, do not use the site. The site is free and you do not need an account.
          </p>
        </NoticeSection>
        <NoticeSection title="The service">
          <p>
            The site gathers public vulnerability, exploitation and threat data and matches it to
            products. We may change, pause or withdraw any part of it at any time, without notice.
          </p>
        </NoticeSection>
        <NoticeSection title="No warranty">
          <p>
            The site and its data are provided "as is" and "as available". We give no warranty that
            they are complete, correct or current, or that the site will be available or free of
            errors. A data source may be late, wrong or missing, and a product with no working
            source is shown as not covered.
          </p>
        </NoticeSection>
        <NoticeSection title="Not security advice">
          <p>
            Nothing on this site is professional or security advice. Check the original advisory
            from the vendor or data source before you act, and decide for yourself what to fix and
            when. You act on the data at your own risk.
          </p>
        </NoticeSection>
        <NoticeSection title="Our liability">
          <p>
            To the extent the law allows, we are not liable for any loss or damage arising from your
            use of the site or its data, whether in contract, tort (including negligence) or
            otherwise. In particular, we are not liable for loss of profit, revenue, business, data
            or goodwill, or for any indirect or consequential loss.
          </p>
          <p>
            Nothing in these terms excludes or limits liability for death or personal injury caused
            by negligence, for fraud or fraudulent misrepresentation, or for anything else that
            cannot be excluded or limited under the law of England and Wales.
          </p>
        </NoticeSection>
        <NoticeSection title="Acceptable use">
          <p>You must not:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>use the site for anything unlawful</li>
            <li>try to get around its rate limits or security, or to reach areas not linked</li>
            <li>attack, overload or disrupt it, or send malicious code</li>
            <li>copy its data in bulk other than through the API, feeds and CSV exports</li>
            <li>suggest that we, or any data source, endorse your product or service</li>
          </ul>
        </NoticeSection>
        <NoticeSection title="Third-party data and licences">
          <p>
            The data comes from public sources, each with its own terms. If you reuse it, you must
            follow those terms as well as these. The{" "}
            <Link to="/status" className={inlineLink}>
              data sources and status
            </Link>{" "}
            page lists every source and links its terms. The main ones are:
          </p>
          <ul className="space-y-2">
            {SOURCE_TERMS.map((s) => (
              <li key={s.name}>
                <a href={s.url} className={inlineLink}>
                  {s.name}
                </a>
                : {s.notice}
              </li>
            ))}
          </ul>
        </NoticeSection>
        <NoticeSection title="Intellectual property">
          <p>
            The site's design, text and code belong to its operator. The data belongs to its sources
            and is used under their licences. Product and company names are the trademarks of their
            owners and are used only to identify products.
          </p>
        </NoticeSection>
        <NoticeSection title="Suspension">
          <p>
            We may restrict or block access for anyone who breaks these terms, or to protect the
            site, without notice.
          </p>
        </NoticeSection>
        <NoticeSection title="Mistakes and contact">
          <p>
            Spotted a wrong match or a missing product? Tell us through{" "}
            <Link to="/suggest" className={inlineLink}>
              Suggest a product
            </Link>
            . For a mistake in an advisory itself, its page links to each source that published it.
            For anything else, email <PrivacyEmailLink />.
          </p>
        </NoticeSection>
        <NoticeSection title="Governing law">
          <p>
            These terms are governed by the law of England and Wales, and its courts have
            jurisdiction. If you live in Scotland or Northern Ireland, you may also bring
            proceedings there. How we use personal data is set out in the{" "}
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
