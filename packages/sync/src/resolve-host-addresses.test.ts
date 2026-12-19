import { expect, test } from "bun:test";
import { isPublicIpAddress } from "@sti/core";
import { resolveHostAddresses } from "./resolve-host-addresses.ts";

// "localhost" resolves on the machine itself, so this never touches the network.
test("returns every address of a host, which the guard then refuses for localhost", async () => {
  const addresses = await resolveHostAddresses("localhost");
  expect(addresses.length).toBeGreaterThan(0);
  expect(addresses.some(isPublicIpAddress)).toBeFalse();
});
