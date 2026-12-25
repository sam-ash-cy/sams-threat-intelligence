import { FIXED_PAGE_TITLES, PRIVACY_EMAIL } from "@sti/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { buttonClass } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";

export const inlineLink = "text-accent underline underline-offset-2";

/** One titled part of the privacy notice or the terms of use. */
export function NoticeSection({ title, children }: { title: string; children: ReactNode }) {
  const id = `notice-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <Card as="section" aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="font-semibold text-heading">
        {title}
      </h2>
      <div className="space-y-2 text-body text-text-secondary">{children}</div>
    </Card>
  );
}

/** The site's privacy contact as a mail link. */
export const PrivacyEmailLink = () => (
  <a href={`mailto:${PRIVACY_EMAIL}`} className={inlineLink}>
    {PRIVACY_EMAIL}
  </a>
);

/** Each item of personal data, as docs/privacy-record.md lists it. Keep the two in step. */
const DATA: readonly { what: string; why: string; basis: string; kept: string; who: string }[] = [
  {
    what: "Your IP address, as part of a rate-limit counter",
    why: "Per-IP limits on pages, the API, CSV exports, feeds, suggestions, browser error reports and the Admin, and the Admin sign-in lockout",
    basis: "Legitimate interests: keeping the site safe and working",
    kept: "Until the counter's window ends: about a minute, or 15 minutes for failed Admin sign-ins. Never written to the logs.",
    who: "Hetzner, Cloudflare",
  },
  {
    what: "Your IP address and request details at Cloudflare",
    why: "Delivering the site, encryption (TLS) and protection from attacks",
    basis: "Legitimate interests",
    kept: "Cloudflare's own retention, set out in its privacy policy",
    who: "Cloudflare",
  },
  {
    what: "Cloudflare's security cookie (such as __cf_bm)",
    why: "Telling people from bots",
    basis: "Strictly necessary",
    kept: "Up to 30 minutes",
    who: "Cloudflare",
  },
  {
    what: "The Admin's session cookie",
    why: "Keeping the site's Admin signed in. Visitors never get one.",
    basis: "Strictly necessary; legitimate interests",
    kept: "8 hours at most",
    who: "Hetzner",
  },
  {
    what: "The Admin's Cloudflare Access sign-in",
    why: "A second lock on the Admin area",
    basis: "Legitimate interests",
    kept: "Cloudflare's own retention",
    who: "Cloudflare",
  },
  {
    what: "What you follow (the products' IDs)",
    why: "The Following page you asked for",
    basis: "Strictly necessary, asked for by you",
    kept: "In your own browser until you clear it. Never stored on the server.",
    who: "None",
  },
  {
    what: "Suggestions you send",
    why: "Improving the list of tracked products. No name, email or IP address is asked for or stored.",
    basis: "Legitimate interests",
    kept: "Deleted 180 days after the Admin decides on them",
    who: "Hetzner, Cloudflare R2 (backups)",
  },
  {
    what: "Server logs",
    why: "Finding faults",
    basis: "Legitimate interests",
    kept: "Rotated by Docker. IP addresses, emails and secrets are masked.",
    who: "Hetzner",
  },
  {
    what: "Browser error reports (no cookies)",
    why: "Finding faults in the website",
    basis: "Legitimate interests",
    kept: "As server logs, and the error service's own retention if one is used",
    who: "Hetzner, and the error service if one is used",
  },
  {
    what: "Database backups",
    why: "Restoring the site",
    basis: "Legitimate interests",
    kept: "30 days",
    who: "Hetzner, Cloudflare",
  },
  {
    what: `Emails you send to ${PRIVACY_EMAIL}`,
    why: "Answering you",
    basis: "Legitimate interests",
    kept: "Until the matter is closed",
    who: "Cloudflare, the site owner's email provider",
  },
];

/** `/privacy`: what personal data the site keeps, written from docs/privacy-record.md. */
export function PrivacyPage() {
  usePageTitle(FIXED_PAGE_TITLES["/privacy"]);
  return (
    <>
      <PageHero
        eyebrow="Privacy"
        title="Privacy notice"
        art={<HeroArt glyph="info" />}
        description={
          <p>
            This site keeps as little personal data as it can. There are no accounts, adverts,
            analytics or tracking, and no cookie banner, because every cookie and stored item is
            strictly necessary or asked for by you.
          </p>
        }
        actions={
          <a href={`mailto:${PRIVACY_EMAIL}`} className={buttonClass("primary", "large")}>
            Email {PRIVACY_EMAIL}
          </a>
        }
      />
      <div className="space-y-4">
        <NoticeSection title="Who runs this site">
          <p>
            This site is run independently from the United Kingdom, and its owner is the controller
            of the personal data described here. Write to <PrivacyEmailLink /> about anything in
            this notice. UK GDPR, the Data Protection Act 2018 and PECR apply.
          </p>
        </NoticeSection>
        <NoticeSection title="What is kept, why and for how long">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-dense">
              <caption className="sr-only">Each item of personal data the site handles</caption>
              <thead className="bg-surface-sunken text-text">
                <tr>
                  {["Data", "Why", "Lawful basis", "Kept for", "Processed by"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DATA.map((d) => (
                  <tr key={d.what} className="border-divider border-t align-top">
                    <th scope="row" className="px-3 py-2 font-medium text-text">
                      {d.what}
                    </th>
                    <td className="px-3 py-2">{d.why}</td>
                    <td className="px-3 py-2">{d.basis}</td>
                    <td className="px-3 py-2">{d.kept}</td>
                    <td className="px-3 py-2">{d.who}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </NoticeSection>
        <NoticeSection title="Where it is processed">
          <p>
            The server is in Germany or Finland (Hetzner) and the backups are in Cloudflare R2's EU
            jurisdiction. Both are outside the UK and covered by the UK's adequacy regulations for
            the EEA. Cloudflare's network may handle a request anywhere in the world, under its data
            processing addendum.
          </p>
        </NoticeSection>
        <NoticeSection title="Your rights">
          <p>
            You have the right to ask for a copy of your personal data, to have it corrected or
            erased, to restrict or object to its use, and to data portability. Write to{" "}
            <PrivacyEmailLink />; you will get an answer within one month. With no accounts there is
            usually nothing that can be linked to you, and the answer will say so.
          </p>
          <p>
            You also have the right to complain to the Information Commissioner's Office (ICO), the
            UK's data protection regulator, at{" "}
            <a href="https://ico.org.uk/make-a-complaint/" className={inlineLink}>
              ico.org.uk/make-a-complaint
            </a>
            .
          </p>
        </NoticeSection>
        <NoticeSection title="Changes">
          <p>
            Adding accounts, adverts, analytics or any cookie that is not strictly necessary would
            change this notice first. See also the{" "}
            <Link to="/terms" className={inlineLink}>
              terms of use
            </Link>
            .
          </p>
        </NoticeSection>
      </div>
    </>
  );
}
