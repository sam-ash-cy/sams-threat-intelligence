import { afterAll, afterEach, beforeAll } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { cleanup } from "@testing-library/react";
import { networkGuards, registerDom } from "./register-dom.ts";

/**
 * Keeps a DOM for this test file only, so server and database tests in the same
 * run never see `window`. Puts the network guards back after each test, in case
 * it swapped in a fake API. Import `../test/register-dom.ts` first in the file.
 */
export function keepDomForThisFile() {
  beforeAll(registerDom);
  afterEach(() => {
    cleanup();
    localStorage.clear();
    Object.assign(globalThis, networkGuards);
  });
  afterAll(async () => {
    // Let React's scheduler finish queued work before `window` goes away.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await GlobalRegistrator.unregister();
  });
}
