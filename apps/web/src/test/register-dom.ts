// Loaded before the DOM exists, so Testing Library keeps Bun's own timers
// rather than one test file's window, whose timers stop when it is torn down.
import "@testing-library/dom";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

/**
 * A browser DOM (happy-dom) for website tests. Import this module first in a
 * test file: some libraries (Radix) check for `document` when they load. The
 * network guards (ADR-0021) are kept over happy-dom's own fetch and WebSocket.
 */
export const networkGuards = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };

export function registerDom() {
  if (GlobalRegistrator.isRegistered) return;
  GlobalRegistrator.register({ url: "http://localhost/" });
  Object.assign(globalThis, networkGuards, { IS_REACT_ACT_ENVIRONMENT: true });
}

registerDom();
// Radix decides at load time whether it runs in a browser, so load it now, while
// the DOM exists, even if this file's own tests do not use it.
await import("radix-ui");
