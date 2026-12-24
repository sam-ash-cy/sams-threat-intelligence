import { describe, expect, it } from "bun:test";
import { newsLinkKey } from "./news-link-key.ts";

describe("newsLinkKey", () => {
  it("drops the fragment and tracking parameters, keeping the rest", () => {
    expect(
      newsLinkKey("https://WWW.Example.org/a?id=7&utm_source=rss&UTM_Medium=x&fbclid=abc#top"),
    ).toBe("https://www.example.org/a?id=7");
    expect(newsLinkKey("https://www.example.org/a?utm_source=rss")).toBe(
      "https://www.example.org/a",
    );
  });

  it("gives the same key for the same item from two feeds", () => {
    expect(newsLinkKey("https://example.org/post?utm_campaign=feed-a")).toBe(
      newsLinkKey("https://example.org/post#comments"),
    );
  });

  it("is empty for no link", () => {
    expect(newsLinkKey("")).toBe("");
    expect(newsLinkKey("not a url")).toBe("");
  });
});
