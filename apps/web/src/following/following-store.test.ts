import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import {
  exportFollowing,
  follow,
  followProduct,
  importFollowing,
  unfollowProduct,
  useFollowed,
  useFollowedProductSlugs,
} from "./following-store.ts";

keepDomForThisFile();

describe("the Following store", () => {
  test("follows and unfollows, keeping a sorted list without repeats", () => {
    const { result } = renderHook(() => useFollowedProductSlugs());
    expect(result.current).toEqual([]);
    act(() => {
      followProduct("wordpress");
      followProduct("php");
      followProduct("php");
    });
    expect(result.current).toEqual(["php", "wordpress"]);
    act(() => unfollowProduct("php"));
    expect(result.current).toEqual(["wordpress"]);
  });

  test("exports a file that imports back", () => {
    followProduct("php");
    const file = exportFollowing();
    localStorage.clear();
    importFollowing(file);
    followProduct("laravel");
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual(["laravel", "php"]);
  });

  test("follows Vendors beside Products, and exports and imports both (ADR-0060)", () => {
    const { result } = renderHook(() => useFollowed());
    act(() => {
      follow("vendors", "microsoft");
      followProduct("php");
    });
    expect(result.current).toEqual({ products: ["php"], vendors: ["microsoft"] });
    const file = exportFollowing();
    expect(JSON.parse(file).vendors).toEqual(["microsoft"]);
    localStorage.clear();
    act(() => importFollowing(file));
    expect(result.current).toEqual({ products: ["php"], vendors: ["microsoft"] });
  });

  test("imports an export from before Vendors", () => {
    localStorage.clear();
    importFollowing(JSON.stringify({ version: 1, productSlugs: ["php"] }));
    expect(JSON.parse(exportFollowing())).toEqual({
      version: 1,
      productSlugs: ["php"],
      vendors: [],
    });
  });

  test("refuses a file that is not an export, and keeps the list", () => {
    followProduct("php");
    expect(() => importFollowing("not json")).toThrow("not a Following export");
    expect(() => importFollowing('{"version":1,"productSlugs":["<script>"]}')).toThrow();
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual(["php"]);
  });

  test("refuses an import past the limit, keeping the list readable", () => {
    followProduct("php");
    const big = JSON.stringify({
      version: 1,
      productSlugs: Array.from({ length: 5000 }, (_, i) => `p${i}`),
    });
    expect(() => importFollowing(big)).toThrow("at most 5000");
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual(["php"]);
  });

  test("blocked site storage reads as empty and says why it cannot save", () => {
    const original = window.localStorage;
    const blocked = () => {
      throw new Error("SecurityError");
    };
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: { getItem: blocked, setItem: blocked },
    });
    try {
      expect(JSON.parse(exportFollowing()).productSlugs).toEqual([]);
      expect(() => followProduct("php")).toThrow("does not let the site save");
    } finally {
      Object.defineProperty(window, "localStorage", { configurable: true, value: original });
    }
  });

  test("treats unreadable storage as an empty list", () => {
    localStorage.setItem("sti.following", "{broken");
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual([]);
  });
});
