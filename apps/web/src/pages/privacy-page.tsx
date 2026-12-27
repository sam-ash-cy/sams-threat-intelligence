import { FIXED_PAGE_TITLES, PRIVACY_EMAIL } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { buttonClass } from "../ui/button.tsx";
import { DataTable, type TableColumn } from "../ui/data-table.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { PageHero } from "../ui/page-hero.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { BulletPoints, TextCard } from "../ui/text-card.tsx";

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
  <a href={`mailto:${privacyEmail()}`} className={linkClass()}>
    {privacyEmail()}
  </a>
);

/**
 * Each item of visitors' personal data, as docs/privacy-record.md lists it. Keep the two in
 * step. Data about the site's own operator is in the record only.
 */
interface PersonalData {
  what: string;
  why: string;
  basis: string;
  kept: string;
}

const DATA: readonly PersonalData[] = [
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
    what: "Your IP address, browser, language and country, if you try to reach a protected part of the site",
    why: "A security log, to spot and block break-ins",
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

const DATA_COLUMN: TableColumn<PersonalData> = {
  label: "Data",
  rowHeader: true,
  cell: (d) => <span className="font-medium text-text">{d.what}</span>,
};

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
        <TextCard title="Who we are">
          <p>
            This site is run independently from the United Kingdom. Its operator is the controller
            of the personal data described here. You can contact us about this notice at{" "}
            <PrivacyEmailLink />.
          </p>
        </TextCard>
        <TextCard title="What we collect and why">
          <p>
            We collect only what the site needs to work. You do not have to give us any personal
            data to use it, and we make no decisions about you by automated means.
          </p>
          <DataTable
            caption="Each item of personal data, why we use it and our lawful basis"
            wide="min-w-[32rem]"
            boxed={false}
            columns={[
              DATA_COLUMN,
              { label: "Why we use it", cell: (d) => d.why },
              { label: "Lawful basis", cell: (d) => d.basis },
            ]}
            rows={DATA}
            rowKey={(d) => d.what}
          />
          <p>
            Where we rely on legitimate interests, our interest is keeping the site safe, working
            and accurate. "Strictly necessary" means a cookie or stored item the site cannot work
            without, which the Privacy and Electronic Communications Regulations allow without
            consent. That is why there is no cookie banner.
          </p>
        </TextCard>
        <TextCard title="How long we keep it">
          <DataTable
            caption="How long each item of personal data is kept"
            wide="min-w-[32rem]"
            boxed={false}
            columns={[DATA_COLUMN, { label: "Kept for", cell: (d) => d.kept }]}
            rows={DATA}
            rowKey={(d) => d.what}
          />
        </TextCard>
        <TextCard title="Who we share it with">
          <p>
            We do not sell or share your data. These processors handle it for us, under contracts
            that require them to protect it:
          </p>
          <BulletPoints>
            <li>Hetzner Online, which hosts the server.</li>
            <li>
              Cloudflare, which delivers the site, protects it from attacks, stores the backups and
              forwards email to us.
            </li>
            <li>Our email provider, for emails you send us.</li>
            <li>An error reporting service, if we use one, for browser error reports.</li>
          </BulletPoints>
        </TextCard>
        <TextCard title="International transfers">
          <p>
            The server is in Germany or Finland and the backups are kept in the EU. The UK has
            adequacy regulations for the EEA, so no further safeguards are needed. Cloudflare may
            handle a request in any country where it has a data centre. It does so under its data
            processing addendum, which includes the UK's standard transfer safeguards; a copy is on
            Cloudflare's website.
          </p>
        </TextCard>
        <TextCard title="Your rights">
          <p>You have the right to:</p>
          <BulletPoints>
            <li>ask for a copy of your personal data</li>
            <li>have it corrected if it is wrong</li>
            <li>have it erased</li>
            <li>restrict how we use it</li>
            <li>object to how we use it</li>
            <li>data portability</li>
          </BulletPoints>
          <p>
            To use any of these rights, email <PrivacyEmailLink />. We will reply within one month.
            Because there are no accounts, we often hold nothing that can be linked to you; if so,
            we will tell you.
          </p>
        </TextCard>
        <TextCard title="How to complain">
          <p>
            If you are unhappy with how we use your data, please email <PrivacyEmailLink /> first.
            We will acknowledge your complaint within 30 days.
          </p>
          <p>
            You can also complain to the Information Commissioner's Office (ICO), the UK's data
            protection regulator: Wycliffe House, Water Lane, Wilmslow, Cheshire SK9 5AF; helpline
            0303 123 1113; or online at{" "}
            <a href="https://ico.org.uk/make-a-complaint/" className={linkClass()}>
              ico.org.uk/make-a-complaint
            </a>
            .
          </p>
        </TextCard>
        <TextCard title="Contact us">
          <p>
            Email <PrivacyEmailLink /> about this notice or your data. The{" "}
            <Link to="/terms" className={linkClass()}>
              terms of use
            </Link>{" "}
            cover how you may use the site.
          </p>
        </TextCard>
      </div>
    </>
  );
}
