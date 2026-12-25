import { expect, test } from "bun:test";
import { advisoriesToCsv, fixFirstToCsv } from "./advisory-csv.ts";

const item = {
  id: "CVE-2024-1",
  title: 'Overflow in "parse", badly',
  severity: "critical" as const,
  cvssScore: 9.8,
  cvssVersion: "3.1" as const,
  publishedAt: new Date("2024-06-01T10:00:00Z"),
  exploitedAt: null,
  products: [
    { slug: "php", name: "PHP", tier: "exact" as const },
    { slug: "nginx", name: "=HYPERLINK()", tier: "name" as const },
  ],
  bulletinCount: 0,
  fixStated: true,
  zeroDay: null,
};

test("quotes commas and quotes, and defuses cells a spreadsheet would run", () => {
  const [header, row] = advisoriesToCsv([item]).split("\r\n");
  expect(header).toBe("ID,Title,Severity,CVSS,Products,Exploited,Fix stated,Published");
  expect(row).toBe(
    `CVE-2024-1,"Overflow in ""parse"", badly",critical,9.8,PHP; =HYPERLINK(),,yes,2024-06-01`,
  );
  const [, defused] = advisoriesToCsv([{ ...item, title: "=1+1" }]).split("\r\n");
  expect(defused?.split(",")[1]).toBe("'=1+1");
  for (const title of [" =1+1", "\u3000=1+1", "\uFF1D1+1", "+1", "-1", "@SUM(A1)", "\tx"]) {
    const [, row] = advisoriesToCsv([{ ...item, title }]).split("\r\n");
    expect(row?.split(",")[1]).toBe(`'${title}`);
  }
  // A plain title is left as it is.
  const [, plain] = advisoriesToCsv([{ ...item, title: "Overflow" }]).split("\r\n");
  expect(plain?.split(",")[1]).toBe("Overflow");
});

test("a Fix this first list keeps its order, tier and reasons", () => {
  const [header, row] = fixFirstToCsv([
    { ...item, tier: 1, tierLabel: "Exploited", reasons: ["In CISA KEV", "Score 9.8"] },
  ]).split("\r\n");
  expect(header).toBe("Rank,Tier,ID,Title,Severity,CVSS,Products,Exploited,Why");
  expect(row?.startsWith("1,Exploited,CVE-2024-1,")).toBe(true);
  expect(row?.endsWith(",In CISA KEV; Score 9.8")).toBe(true);
});
