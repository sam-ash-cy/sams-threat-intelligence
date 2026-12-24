import { expect, test } from "bun:test";
import { syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import {
  MISP_GALAXY_CLUSTERS,
  mispGalaxySource,
  readMispClusterValue,
} from "./misp-galaxy-source.ts";

const NOW = new Date("2026-12-24T12:00:00Z");
/** Values cut from the real cluster files of 2026-12-24, with `meta` trimmed. */
const fixture = (name: string) =>
  Bun.file(new URL(`./fixtures/${name}-sample.json`, import.meta.url)).text();
const threatActors = await fixture("threat-actor");
const tools = await fixture("tool");
const sync = (actors: Response, tool: Response) =>
  syncSourceWithFakes(mispGalaxySource, {
    routes: {
      [MISP_GALAXY_CLUSTERS["threat-actor"].url]: actors,
      [MISP_GALAXY_CLUSTERS.tool.url]: tool,
    },
    now: NOW,
  });

test("is a well-formed dataset Source with no key, checked weekly", () => {
  expect(() => checkSourceDefinition(mispGalaxySource)).not.toThrow();
  expect(mispGalaxySource).toMatchObject({
    route: "dataset",
    key: "none",
    builds: "threat-profiles",
    terms: { commercial: "allowed", review: "reviewed" },
  });
});

test("yields each threat-actor and tool value by UUID, with the ATT&CK IDs its refs cite", async () => {
  const { drafts, error } = await sync(new Response(threatActors), new Response(tools));
  expect(error).toBeUndefined();
  expect(drafts.map((d) => (d.payload as { name: string }).name)).toEqual([
    "APT1",
    "APT28",
    "Tinba",
    "Mimikatz",
  ]);
  const apt28 = drafts.find((d) => (d.payload as { name: string }).name === "APT28");
  expect(apt28).toMatchObject({
    externalId: "5b4ee3ea-eee3-4c8e-8323-85ae32658754",
    modifiedAt: null,
    payload: {
      cluster: "threat-actor",
      attackIds: ["G0007"],
      related: expect.arrayContaining([
        { uuid: "bef4c620-0787-42a8-a96d-b7eb6e85917c", type: "similar" },
      ]),
    },
  });
});

test("a value without a UUID or name is recorded as skipped; a file with none fails", async () => {
  expect(readMispClusterValue("tool", { uuid: "not-a-uuid", value: "X" })).toEqual({
    bad: "unknown",
  });
  expect(
    readMispClusterValue("tool", { uuid: "7f3a035d-d83a-45b8-8111-412aa8ade802", value: " " }),
  ).toEqual({
    bad: "7f3a035d-d83a-45b8-8111-412aa8ade802",
  });
  const { error } = await sync(new Response('{"values": [{"value": "X"}]}'), new Response(tools));
  expect(error).toMatchObject({ failure: "invalid-response" });
  const notJson = await sync(new Response("<html>"), new Response(tools));
  expect(notJson.error).toMatchObject({ failure: "invalid-response" });
});
