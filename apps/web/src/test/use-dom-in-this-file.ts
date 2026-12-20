import { afterAll, afterEach, beforeAll } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { cleanup } from "@testing-library/react";

/**
 * Gives one test file a browser DOM (happy-dom) and takes it away afterwards, so
 * server and database tests in the same run never see `window`. The network
 * guards (ADR-0021) are put back over happy-dom's own fetch and WebSocket.
 */
export function useDomInThisFile() {
  beforeAll(() => {
    const { fetch, WebSocket } = globalThis;
    GlobalRegistrator.register({ url: "http://localhost/" });
    Object.assign(globalThis, { fetch, WebSocket, IS_REACT_ACT_ENVIRONMENT: true });
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
  afterAll(() => GlobalRegistrator.unregister());
}
