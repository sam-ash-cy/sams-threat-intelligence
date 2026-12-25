import "../test/register-dom.ts";
import { expect, mock, test } from "bun:test";
import type { CategoryKind } from "@sti/core";
import { fireEvent, render } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { ExploitedTag, FixedTag } from "./advisory-tags.tsx";
import { Badge } from "./badge.tsx";
import { Button, buttonClass } from "./button.tsx";
import { Card } from "./card.tsx";
import { listsAdvisories, SegmentedControl } from "./filter-panel.tsx";
import { IconButton } from "./icon-button.tsx";
import { HERO_GLYPHS, HeroArt } from "./icons.tsx";
import { Pager } from "./pager.tsx";
import { SearchInput } from "./search-input.tsx";
import { Select } from "./select.tsx";
import { SeverityScore } from "./severity-score.tsx";
import { Switch } from "./switch.tsx";
import { TextInput } from "./text-input.tsx";
import { Toolbar } from "./toolbar.tsx";

keepDomForThisFile();

test("a Button is a button; with href it is a link", () => {
  const view = render(
    <>
      <Button>Export</Button>
      <Button href="/about">About</Button>
    </>,
  );
  expect(view.getByRole("button", { name: "Export" }).tagName).toBe("BUTTON");
  expect(view.getByRole("link", { name: "About" }).getAttribute("href")).toBe("/about");
});

test("a Button announces pressed, and a loading or disabled one does not act", () => {
  const onClick = mock();
  const view = render(
    <>
      <Button pressed onClick={onClick}>
        Follow
      </Button>
      <Button loading onClick={onClick}>
        Saving
      </Button>
      <Button disabled onClick={onClick}>
        Off
      </Button>
    </>,
  );
  expect(view.getByRole("button", { name: "Follow" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(view.getByRole("button", { name: "Follow" }));
  fireEvent.click(view.getByRole("button", { name: "Saving" }));
  fireEvent.click(view.getByRole("button", { name: "Off" }));
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(view.getByRole("button", { name: "Saving" }).getAttribute("aria-busy")).toBe("true");
});

test("an IconButton is named by its label alone", () => {
  const view = render(<IconButton label="Close">×</IconButton>);
  expect(view.getByRole("button", { name: "Close" })).toBeTruthy();
});

test("form controls take their name from a label and mark invalid", () => {
  const view = render(
    <>
      <label>
        Name <TextInput invalid />
      </label>
      <SearchInput aria-label="Find a Product" />
      <label>
        Kind
        <Select>
          <option>One</option>
        </Select>
      </label>
    </>,
  );
  expect(view.getByRole("textbox", { name: "Name" }).getAttribute("aria-invalid")).toBe("true");
  expect(view.getByRole("searchbox", { name: "Find a Product" })).toBeTruthy();
  expect(view.getByRole("combobox", { name: "Kind" })).toBeTruthy();
});

test("a Switch reports and flips its state", () => {
  const onChange = mock();
  const view = render(
    <Switch checked={false} onCheckedChange={onChange}>
      Email alerts
    </Switch>,
  );
  const toggle = view.getByRole("switch", { name: "Email alerts" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(toggle);
  expect(onChange).toHaveBeenCalledWith(true);
});

test("a Card renders as the element asked for, and a Badge keeps its words", () => {
  const view = render(
    <Card as="section" variant="compact" aria-label="Box">
      <Badge variant="muted">Exploited</Badge>
    </Card>,
  );
  expect(view.getByRole("region", { name: "Box" }).tagName).toBe("SECTION");
  expect(view.getByText("Exploited")).toBeTruthy();
});

test("each Button variant has its own look, and only the coloured ones carry meaning", () => {
  expect(buttonClass("primary")).toContain("bg-accent");
  expect(buttonClass("red")).toContain("bg-exploited");
  expect(buttonClass("green")).toContain("bg-fixed");
  expect(buttonClass("on-dark")).toContain("border-navy-line");
  expect(buttonClass("light")).toContain("bg-surface");
  expect(buttonClass("light", "large")).not.toBe(buttonClass("light", "small"));
});

test("a SeverityScore shows the score in its colour and names the severity in words", () => {
  const view = render(
    <>
      <SeverityScore severity="critical" score={9.8} />
      <SeverityScore severity="unscored" />
      <SeverityScore severity="high" size="small">
        4
      </SeverityScore>
    </>,
  );
  const [critical, unscored, high] = view.container.querySelectorAll("[title]");
  expect(critical?.textContent).toBe("Critical, score 9.8");
  expect(critical?.className).toContain("bg-critical");
  expect(unscored?.getAttribute("title")).toBe("Unscored");
  expect(high?.textContent).toBe("High 4");
});

test("the Exploited and Fixed tags say so in words", () => {
  const view = render(
    <>
      <ExploitedTag addedOn="2026-12-15T00:00:00Z" />
      <FixedTag />
    </>,
  );
  expect(view.getByText("Exploited").className).toContain("bg-exploited");
  expect(view.getByText("added to CISA KEV 2026-12-15")).toBeTruthy();
  expect(view.getByText("Fixed").className).toContain("text-fixed");
});

test("a Toolbar announces its count and keeps controls and actions beside it", () => {
  const view = render(
    <Toolbar count="3 advisories" detail="Newest first" actions={<Button>Export CSV</Button>} />,
  );
  expect(view.getByText("3 advisories").closest("[aria-live]")).toBeTruthy();
  expect(view.getByText("Newest first")).toBeTruthy();
  expect(view.getByRole("button", { name: "Export CSV" })).toBeTruthy();
});

test("a Pager counts what is shown and adds the next page only while there is one", () => {
  const onMore = mock();
  const view = render(<Pager shown={50} total={1234} hasMore loading={false} onMore={onMore} />);
  expect(view.getByText("Showing 1–50 of 1,234")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Show more" }));
  expect(onMore).toHaveBeenCalledTimes(1);
  view.rerender(<Pager shown={50} total={50} hasMore={false} loading={false} onMore={onMore} />);
  expect(view.queryByRole("button", { name: "Show more" })).toBeNull();
});

test("a SegmentedControl presses the chosen option and names each in full", () => {
  const onChange = mock();
  const view = render(
    <SegmentedControl
      value="any"
      options={[
        { value: "any", label: "Any", name: "Any time" },
        { value: "24h", label: "24h", name: "Last 24h" },
      ]}
      onChange={onChange}
    />,
  );
  expect(view.getByRole("button", { name: "Any time" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(view.getByRole("button", { name: "Last 24h" }));
  expect(onChange).toHaveBeenCalledWith("24h");
  // The chosen one is filled and bold, not told apart by a faint shade alone.
  const chosen = view.getByRole("button", { name: "Any time" }).className;
  expect(chosen).toContain("aria-pressed:bg-accent");
  expect(chosen).toContain("aria-pressed:font-bold");
});

test("the category filter offers only Categories that can list Advisories", () => {
  const c = (
    slug: string,
    kind: CategoryKind,
    totalProductCount: number,
    parents: string[] = [],
  ) => ({
    slug,
    kind,
    totalProductCount,
    parents: parents.map((p) => ({ slug: p, position: 1 })),
  });
  const all = [
    c("cms", "products", 2),
    c("empty-group", "products", 0),
    c("gov-news", "feed", 0),
    c("exploited", "advisory-filter", 0),
    c("by-weakness", "advisory-filter", 0),
    c("sql-injection", "advisory-filter", 0, ["by-weakness"]),
  ];
  expect(all.filter(listsAdvisories).map((x) => x.slug)).toEqual([
    "cms",
    "exploited",
    "sql-injection",
  ]);
});

test("hero art is decoration: every glyph draws, hidden from screen readers", () => {
  for (const glyph of Object.keys(HERO_GLYPHS) as (keyof typeof HERO_GLYPHS)[]) {
    const view = render(<HeroArt glyph={glyph} />);
    const svg = view.container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.querySelector("path, circle, rect")).toBeTruthy();
    view.unmount();
  }
});
