import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { act, fireEvent } from "@testing-library/react";
import { followProduct } from "../following/following-store.ts";
import { advisoryListWire, anAdvisorySummary, sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const api = {
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": { items: [], nextCursor: null },
  "/api/sources": sourcesWire(),
  "/api/categories": { items: [] },
};

describe("Following", () => {
  test("with nothing followed, says how to start and asks the API for nothing", async () => {
    const app = renderAppAt("/following", api);
    expect(await app.findByText(/not following any Products yet/)).toBeTruthy();
    expect(app.requests.some((r) => r.startsWith("/api/advisories"))).toBe(false);
  });

  test("lists Advisories for the followed Products in one request, and can unfollow", async () => {
    followProduct("php");
    followProduct("wordpress");
    const app = renderAppAt("/following", api);
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?product=php,wordpress");
    expect(app.requests).toContain("/api/stats?product=php,wordpress");
    act(() => fireEvent.click(app.getByRole("button", { name: "Unfollow php" })));
    expect(app.queryByRole("button", { name: "Unfollow php" })).toBeNull();
  });

  test("a file that is not an export is refused with a message", async () => {
    const app = renderAppAt("/following", api);
    const input = (await app.findByLabelText("Following file to import")) as HTMLInputElement;
    const file = new File(["nope"], "following.json", { type: "application/json" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await app.findByText("That file is not a Following export.")).toBeTruthy();
  });
});
