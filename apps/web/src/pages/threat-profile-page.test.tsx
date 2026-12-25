import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { threatProfileListResponseSchema, threatProfilePageResponseSchema } from "@sti/core";
import { fireEvent, waitFor, within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const attack = {
  id: "mitre-attack",
  route: "dataset" as const,
  reportsAdvisories: false,
  attribution: {
    name: "MITRE ATT&CK®",
    homepage: "https://attack.mitre.org",
    termsUrl: "https://attack.mitre.org/resources/legal-and-branding/terms-of-use/",
    notice: "MITRE ATT&CK® is a registered trademark of The MITRE Corporation.",
    licence: "ATT&CK terms of use",
    licenceUrl: null,
  },
};
const misp = {
  ...attack,
  id: "misp-galaxy",
  attribution: { ...attack.attribution, name: "MISP galaxy", notice: null, licence: "CC0-1.0" },
};

const profile = (kind: "actor" | "tool" | "technique", externalId: string, name: string) => ({
  kind,
  sourceId: "mitre-attack",
  externalId,
  name,
});

const api = {
  "/api/sources": sourcesWire([attack, misp]),
  "/api/threat-profiles": threatProfileListResponseSchema.encode({
    items: [
      {
        ...profile("actor", "G0007", "APT28"),
        aliases: ["Fancy Bear", "Sofacy"],
        advisoryCount: 2,
      },
      { ...profile("tool", "S0002", "Mimikatz"), aliases: [], advisoryCount: 0 },
      {
        ...profile("actor", "5e0a", "Sofacy"),
        sourceId: "misp-galaxy",
        aliases: [],
        advisoryCount: 0,
      },
    ],
  }),
  "/api/threat-profiles/mitre-attack/G0007": threatProfilePageResponseSchema.encode({
    ...profile("actor", "G0007", "APT28"),
    description:
      "A group.\n\nSee [the report](https://example.com/r) and [not this](javascript:alert(1)).",
    url: "https://attack.mitre.org/groups/G0007",
    aliases: ["Fancy Bear"],
    sourceModifiedAt: null,
    attribution: attack.attribution,
    relations: [
      {
        type: "uses",
        direction: "out",
        claim: "reported",
        sourceId: "mitre-attack",
        reason: null,
        profile: profile("tool", "S0002", "Mimikatz"),
      },
      {
        type: "uses",
        direction: "out",
        claim: "reported",
        sourceId: "mitre-attack",
        reason: null,
        profile: profile("technique", "T1059", "Command and Scripting Interpreter"),
      },
      {
        type: "same-as",
        direction: "in",
        claim: "assessed",
        sourceId: "misp-galaxy",
        reason: "Same group per CERT-X.",
        profile: { ...profile("actor", "5e0a", "Sofacy"), sourceId: "misp-galaxy" },
      },
    ],
    advisories: [{ displayId: "CVE-2026-1", title: "Router flaw" }],
    bulletins: [
      {
        title: "APT28 targets routers",
        url: "https://blog.example/post-1",
        sourceId: "a-blog",
        publishedAt: null,
      },
    ],
  }),
  "/api/categories": { items: [] },
};

describe("the threat profile pages", () => {
  test("the list links each profile, filters by kind and name, and credits each Source", async () => {
    const app = renderAppAt("/threat-profiles", api);
    expect(await app.findByRole("link", { name: "APT28" })).toBeTruthy();
    expect(app.getByRole("link", { name: "APT28" }).getAttribute("href")).toBe(
      "/threat-profiles/mitre-attack/G0007",
    );
    expect(app.getByRole("link", { name: "Sofacy" }).getAttribute("href")).toBe(
      "/threat-profiles/misp-galaxy/5e0a",
    );
    const notices = app.getByRole("region", { name: "Sources and licences" }).textContent;
    expect(notices).toContain("MITRE ATT&CK® is a registered trademark");
    expect(notices).toContain("CC0-1.0");

    // Each row names its Source, not its ID, and counts its confirmed Advisories.
    const apt28 = within(app.getByRole("row", { name: /^APT28/ }));
    expect(apt28.getByText("MITRE ATT&CK®")).toBeTruthy();
    expect(apt28.getByText("2")).toBeTruthy();

    typeInto(app.getByLabelText("Filter profiles by name or alias"), "mimi");
    expect(await app.findByRole("link", { name: "Mimikatz" })).toBeTruthy();
    expect(app.queryByRole("link", { name: "APT28" })).toBeNull();

    // An alias finds the profile and says why it matched.
    typeInto(app.getByLabelText("Filter profiles by name or alias"), "fancy");
    expect(await app.findByRole("link", { name: "APT28" })).toBeTruthy();
    expect(app.getByText("also known as Fancy Bear")).toBeTruthy();
    typeInto(app.getByLabelText("Filter profiles by name or alias"), "");

    fireEvent.click(app.getByRole("button", { name: "Tools" }));
    expect(await app.findByRole("button", { name: "Tools", pressed: true })).toBeTruthy();
    await waitFor(() => expect(app.queryByRole("link", { name: "APT28" })).toBeNull());
    expect(app.getByRole("link", { name: "Mimikatz" })).toBeTruthy();
    expect(app.router.state.location.search).toEqual({ kind: "tool" });
  });

  test("a profile shows aliases, safe links, grouped relations with who states each, and linked items", async () => {
    const app = renderAppAt("/threat-profiles/mitre-attack/G0007", api);
    expect(await app.findByRole("heading", { level: 1, name: "APT28" })).toBeTruthy();
    expect(app.getByText(/Fancy Bear/)).toBeTruthy();
    expect(app.getByRole("link", { name: /the report/ }).getAttribute("href")).toBe(
      "https://example.com/r",
    );
    // A non-https Markdown link stays text.
    expect(app.queryByRole("link", { name: /not this/ })).toBeNull();

    for (const name of ["Techniques", "Software", "Actors"]) {
      expect(app.getByRole("heading", { name: new RegExp(`^${name} \\(\\d+\\)$`) })).toBeTruthy();
    }
    expect(app.queryByRole("heading", { name: /^Campaigns/ })).toBeNull();
    expect(app.getByRole("link", { name: "Mimikatz" }).getAttribute("href")).toBe(
      "/threat-profiles/mitre-attack/S0002",
    );
    expect(app.getByText("Assessed by the Admin: Same group per CERT-X.")).toBeTruthy();
    expect((await app.findAllByText("Reported by MITRE ATT&CK®")).length).toBe(2);

    expect(app.getByRole("link", { name: "CVE-2026-1" }).getAttribute("href")).toBe(
      "/advisories/CVE-2026-1",
    );
    expect(app.getByRole("link", { name: /APT28 targets routers/ }).getAttribute("href")).toBe(
      "https://blog.example/post-1",
    );
    expect(app.getByRole("region", { name: "Sources and licences" }).textContent).toContain(
      "MITRE ATT&CK® is a registered trademark",
    );
  });

  test("an unknown profile is the not-found page", async () => {
    const app = renderAppAt("/threat-profiles/mitre-attack/G9999", api);
    expect(await app.findByText(/threat profile/i)).toBeTruthy();
    expect(app.requests).toContain("/api/threat-profiles/mitre-attack/G9999");
  });
});
