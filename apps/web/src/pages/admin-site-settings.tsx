import { DEFAULT_SITE_NAME, MAX_LOGO_BYTES, siteNameSchema } from "@sti/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ADMIN_KEYS } from "../api/admin-query-keys.ts";
import {
  readSiteSettings,
  resetSiteLogo,
  saveSiteLogo,
  saveSiteName,
} from "../api/admin-site-requests.ts";
import { ApiRequestError } from "../api/read-api.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { SiteLogo } from "../ui/icons.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState } from "../ui/page-states.tsx";
import { TextInput } from "../ui/text-input.tsx";
import { type ActionNotice, ActionNoticeLine } from "./admin-action-notice.tsx";

const problemText = (error: unknown, what: string) =>
  error instanceof ApiRequestError && error.code === "locked"
    ? `An env variable sets the ${what}, so it cannot be changed here.`
    : error instanceof ApiRequestError && error.status === 400
      ? what === "logo"
        ? "That file was refused: use a PNG, WebP or SVG of 256 KB or less, with no scripts or links in an SVG."
        : "Give a name of 1 to 60 characters."
      : `Could not save the ${what}.`;

/**
 * The site's name and logo, shown in the header, footer, tab titles, share tags
 * and feeds. SITE_NAME and SITE_LOGO_PATH win over these and lock the field.
 */
export function SiteSettings({ csrfToken }: { csrfToken: string }) {
  const client = useQueryClient();
  const settings = useQuery({ queryKey: ADMIN_KEYS.siteSettings, queryFn: readSiteSettings });
  const [name, setName] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const done = (text: string) => {
    setNotice({ done: true, text });
    void client.invalidateQueries({ queryKey: ADMIN_KEYS.siteSettings });
    void client.invalidateQueries({ queryKey: ADMIN_KEYS.audit });
    // Every page's header and title read this.
    void client.invalidateQueries({ queryKey: ["site"] });
  };
  const saveName = useMutation({
    mutationFn: (next: string | null) => saveSiteName(csrfToken, next),
    onSuccess: (_, next) => {
      setName(null);
      done(next === null ? `Name reset to "${DEFAULT_SITE_NAME}".` : `Name saved: "${next}".`);
    },
    onError: (error) => setNotice({ done: false, text: problemText(error, "name") }),
  });
  const saveLogo = useMutation({
    mutationFn: (next: File | null) =>
      next === null ? resetSiteLogo(csrfToken) : saveSiteLogo(csrfToken, next),
    onSuccess: (_, next) => {
      setFile(null);
      done(next === null ? "Logo reset to the default." : "Logo saved.");
    },
    onError: (error) => setNotice({ done: false, text: problemText(error, "logo") }),
  });

  return (
    <PageSection id="site-settings" title="Site name and logo">
      <p className="text-text-secondary">
        Shown in the header, footer, tab titles, share previews and feeds, on every page.
      </p>
      <ActionNoticeLine notice={notice} />
      <QueryState query={settings} what="the site settings">
        {(s) => {
          const typed = name ?? s.name ?? "";
          const nameSubmit = (event: FormEvent) => {
            event.preventDefault();
            const parsed = siteNameSchema.safeParse(typed);
            if (!parsed.success) {
              setNotice({ done: false, text: "Give a name of 1 to 60 characters." });
              return;
            }
            saveName.mutate(parsed.data);
          };
          const logoSubmit = (event: FormEvent) => {
            event.preventDefault();
            if (file === null) return;
            if (file.size > MAX_LOGO_BYTES) {
              setNotice({ done: false, text: "That file is over 256 KB." });
              return;
            }
            saveLogo.mutate(file);
          };
          return (
            <div className="space-y-4">
              <Card as="form" onSubmit={nameSubmit} className="space-y-3" aria-label="Site name">
                <label className="block space-y-1">
                  <span className="block font-medium">Site name</span>
                  <TextInput
                    value={s.nameFromEnv ? s.shown.name : typed}
                    placeholder={DEFAULT_SITE_NAME}
                    maxLength={60}
                    readOnly={s.nameFromEnv}
                    aria-describedby={s.nameFromEnv ? "site-name-env" : undefined}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                {s.nameFromEnv && (
                  <p id="site-name-env" className="text-text-secondary">
                    Set by SITE_NAME env variable.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={s.nameFromEnv} loading={saveName.isPending}>
                    Save name
                  </Button>
                  <Button
                    disabled={s.nameFromEnv || s.name === null}
                    onClick={() => saveName.mutate(null)}
                  >
                    Reset to default
                  </Button>
                </div>
              </Card>
              <Card as="form" onSubmit={logoSubmit} className="space-y-3" aria-label="Site logo">
                <p className="flex items-center gap-3 font-medium">
                  Current logo:
                  {s.shown.logoUrl === null ? (
                    <SiteLogo />
                  ) : (
                    <img
                      src={s.shown.logoUrl}
                      alt={s.shown.name}
                      width={28}
                      height={28}
                      className="size-7 object-contain"
                    />
                  )}
                </p>
                {s.logoFromEnv ? (
                  <p className="text-text-secondary">Set by SITE_LOGO_PATH env variable.</p>
                ) : (
                  <label className="block space-y-1">
                    <span className="block font-medium">
                      New logo (PNG, WebP or SVG, 256 KB at most)
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/webp,image/svg+xml"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="block"
                    />
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    disabled={s.logoFromEnv || file === null}
                    loading={saveLogo.isPending && file !== null}
                  >
                    Save logo
                  </Button>
                  <Button
                    disabled={s.logoFromEnv || !s.hasLogo}
                    onClick={() => saveLogo.mutate(null)}
                  >
                    Reset to default
                  </Button>
                </div>
              </Card>
            </div>
          );
        }}
      </QueryState>
    </PageSection>
  );
}
