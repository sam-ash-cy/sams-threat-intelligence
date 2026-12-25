import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import {
  exportFollowing,
  follow,
  followAll,
  importFollowing,
  unfollow,
  useFollowed,
} from "./following-store.ts";

keepDomForThisFile();

describe("the Following store", () => {
  test("follows and unfollows, keeping a sorted list without repeats", () => {
    const { result } = renderHook(() => useFollowed().products);
    expect(result.current).toEqual([]);
    act(() => {
      follow("products", "wordpress");
      follow("products", "php");
      follow("products", "php");
    });
    expect(result.current).toEqual(["php", "wordpress"]);
    act(() => unfollow("products", "php"));
    expect(result.current).toEqual(["wordpress"]);
  });

  test("follows many in one save, without repeats", () => {
    const { result } = renderHook(() => useFollowed().products);
    act(() => followAll("products", ["php", "nginx", "wordpress"]));
    expect(result.current).toEqual(["nginx", "php", "wordpress"]);
    act(() => {
      for (const slug of ["nginx", "php", "wordpress"]) unfollow("products", slug);
    });
  });

  test("exports a file that imports back", () => {
    follow("products", "php");
    const file = exportFollowing();
    localStorage.clear();
    importFollowing(file);
    follow("products", "laravel");
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual(["laravel", "php"]);
  });

  test("follows Vendors beside Products, and exports and imports both", () => {
    const { result } = renderHook(() => useFollowed());
    act(() => {
      follow("vendors", "microsoft");
      follow("products", "php");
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
    follow("products", "php");
    expect(() => importFollowing("not json")).toThrow("not a Following export");
    expect(() => importFollowing('{"version":1,"productSlugs":["<script>"]}')).toThrow();
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual(["php"]);
  });

  test("refuses an import past the limit, keeping the list readable", () => {
    follow("products", "php");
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
      expect(() => follow("products", "php")).toThrow("does not let the site save");
    } finally {
      Object.defineProperty(window, "localStorage", { configurable: true, value: original });
    }
  });

  test("treats unreadable storage as an empty list", () => {
    localStorage.setItem("sti.following", "{broken");
    expect(JSON.parse(exportFollowing()).productSlugs).toEqual([]);
  });
});
