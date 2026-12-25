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

/**
 * The privacy contact. The server puts PRIVACY_CONTACT_EMAIL in a meta tag on every page;
 * without one (the dev server, tests) it is privacy@ the site's domain.
 */
export function privacyEmail(): string {
  const fromServer = document
    .querySelector('meta[name="privacy-contact"]')
    ?.getAttribute("content")
    ?.trim();
  return fromServer ? fromServer : PRIVACY_EMAIL;
}

/** The site's privacy contact as a mail link. */
export const PrivacyEmailLink = () => (
  <a href={`mailto:${privacyEmail()}`} className={inlineLink}>
    {privacyEmail()}
  </a>
);

/**
 * Each item of visitors' personal data, as docs/privacy-record.md lists it. Keep the two in
 * step. Data about the site's own operator is in the record only.
 */
const DATA: readonly { what: string; why: string; basis: string; kept: string }[] = [
  {
    what: "Your IP address, in a rate-limit counter",
    why: "Limiting how many requests one address can make, to keep the site safe and working",
    basis: "Legitimate interests",
    kept: "Until the counter's window ends: about a minute, at most 15 minutes. It is never written to the logs.",
  },
  {
    what: "Your IP address and request details, at Cloudflare",
    why: "Delivering the site, encrypting the connection and blocking attacks",
    basis: "Legitimate interests",
    kept: "As set out in Cloudflare's privacy policy",
  },
  {
    what: "Cloudflare's security cookie (such as __cf_bm)",
    why: "Telling people from bots",
    basis: "Strictly necessary",
    kept: "Up to 30 minutes",
  },
  {
    what: "The products you follow",
    why: "Showing your Following page",
    basis: "Strictly necessary, at your request",
    kept: "In your own browser until you clear it. It is never sent to the server.",
  },
  {
    what: "Suggestions you send",
    why: "Improving the list of tracked products. We do not ask for your name or email.",
    basis: "Legitimate interests",
    kept: "Deleted 180 days after a decision on them",
  },
  {
    what: "Your IP address, browser, language and country, if you try to sign in",
    why: "A security log of sign-in attempts to the site's operator account, to spot and block break-ins",
    basis: "Legitimate interests: securing the service",
    kept: "Deleted after 180 days. Never any password, or any part of one.",
  },
  {
    what: "Server logs and browser error reports",
    why: "Finding and fixing faults",
    basis: "Legitimate interests",
    kept: "Server logs are rotated regularly, with IP and email addresses masked. An error reporting service, if used, keeps reports for its own set period.",
  },
  {
    what: "Database backups",
    why: "Restoring the site after a failure",
    basis: "Legitimate interests",
    kept: "30 days",
  },
  {
    what: "Emails you send us",
    why: "Answering you",
    basis: "Legitimate interests",
    kept: "Until the matter is closed",
  },
];

/** A small table of the DATA items, with a visually hidden caption. */
function DataTable({
  caption,
  columns,
}: {
  caption: string;
  columns: readonly { label: string; value: (d: (typeof DATA)[number]) => string }[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] border-collapse text-left text-dense">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-sunken text-text">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">
              Data
            </th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className="px-3 py-2 font-semibold">
                {c.label}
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
              {columns.map((c) => (
                <td key={c.label} className="px-3 py-2">
                  {c.value(d)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * `/privacy`: the privacy notice, in the order the ICO's guidance on the right to be
 * informed uses, written from docs/privacy-record.md.
 */
export function PrivacyPage() {
  usePageTitle(FIXED_PAGE_TITLES["/privacy"]);
  const email = privacyEmail();
  return (
    <>
      <PageHero
        eyebrow="Privacy"
        title="Privacy notice"
        art={<HeroArt glyph="info" />}
        description={
          <p>
            How this site uses personal data, under the UK GDPR and the Data Protection Act 2018.
            There are no accounts, adverts, analytics or tracking.
          </p>
        }
        actions={
          <a href={`mailto:${email}`} className={buttonClass("primary", "large")}>
            Email {email}
          </a>
        }
      />
      <div className="space-y-4">
        <NoticeSection title="Who we are">
          <p>
            This site is run independently from the United Kingdom. Its operator is the controller
            of the personal data described here. You can contact us about this notice at{" "}
            <PrivacyEmailLink />.
          </p>
        </NoticeSection>
        <NoticeSection title="What we collect and why">
          <p>
            We collect only what the site needs to work. You do not have to give us any personal
            data to use it, and we make no decisions about you by automated means.
          </p>
          <DataTable
            caption="Each item of personal data, why we use it and our lawful basis"
            columns={[
              { label: "Why we use it", value: (d) => d.why },
              { label: "Lawful basis", value: (d) => d.basis },
            ]}
          />
          <p>
            Where we rely on legitimate interests, our interest is keeping the site safe, working
            and accurate. "Strictly necessary" means a cookie or stored item the site cannot work
            without, which the Privacy and Electronic Communications Regulations allow without
            consent. That is why there is no cookie banner.
          </p>
        </NoticeSection>
        <NoticeSection title="How long we keep it">
          <DataTable
            caption="How long each item of personal data is kept"
            columns={[{ label: "Kept for", value: (d) => d.kept }]}
          />
        </NoticeSection>
        <NoticeSection title="Who we share it with">
          <p>
            We do not sell or share your data. These processors handle it for us, under contracts
            that require them to protect it:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Hetzner Online, which hosts the server.</li>
            <li>
              Cloudflare, which delivers the site, protects it from attacks, stores the backups and
              forwards email to us.
            </li>
            <li>Our email provider, for emails you send us.</li>
            <li>An error reporting service, if we use one, for browser error reports.</li>
          </ul>
        </NoticeSection>
        <NoticeSection title="International transfers">
          <p>
            The server is in Germany or Finland and the backups are kept in the EU. The UK has
            adequacy regulations for the EEA, so no further safeguards are needed. Cloudflare may
            handle a request in any country where it has a data centre. It does so under its data
            processing addendum, which includes the UK's standard transfer safeguards; a copy is on
            Cloudflare's website.
          </p>
        </NoticeSection>
        <NoticeSection title="Your rights">
          <p>You have the right to:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>ask for a copy of your personal data</li>
            <li>have it corrected if it is wrong</li>
            <li>have it erased</li>
            <li>restrict how we use it</li>
            <li>object to how we use it</li>
            <li>data portability</li>
          </ul>
          <p>
            To use any of these rights, email <PrivacyEmailLink />. We will reply within one month.
            Because there are no accounts, we often hold nothing that can be linked to you; if so,
            we will tell you.
          </p>
        </NoticeSection>
        <NoticeSection title="How to complain">
          <p>
            If you are unhappy with how we use your data, please email <PrivacyEmailLink /> first.
            We will acknowledge your complaint within 30 days.
          </p>
          <p>
            You can also complain to the Information Commissioner's Office (ICO), the UK's data
            protection regulator: Wycliffe House, Water Lane, Wilmslow, Cheshire SK9 5AF; helpline
            0303 123 1113; or online at{" "}
            <a href="https://ico.org.uk/make-a-complaint/" className={inlineLink}>
              ico.org.uk/make-a-complaint
            </a>
            .
          </p>
        </NoticeSection>
        <NoticeSection title="Contact us">
          <p>
            Email <PrivacyEmailLink /> about this notice or your data. The{" "}
            <Link to="/terms" className={inlineLink}>
              terms of use
            </Link>{" "}
            cover how you may use the site.
          </p>
        </NoticeSection>
      </div>
    </>
  );
}
