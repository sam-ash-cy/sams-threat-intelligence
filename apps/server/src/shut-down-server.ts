/**
 * Stops the server inside the 10 seconds Docker allows before it kills the
 * process. Requests and Syncs end side by side, so a slow request cannot use up
 * the Syncs' time to stop cleanly. The databases close last: both still use them.
 */
export async function shutDownServer({
  server,
  syncs,
  databases,
  requestsMs = 5_000,
  databasesMs = 2_000,
}: {
  server: { stop(closeActiveConnections?: boolean): Promise<void> };
  syncs: { stop(): Promise<void> };
  databases: readonly { close(): Promise<void> }[];
  /** How long open requests may take to finish before they are cut off. */
  requestsMs?: number;
  /** How long to wait for a query a cut-off request left running. */
  databasesMs?: number;
}): Promise<void> {
  const cutOff = setTimeout(() => void server.stop(true), requestsMs);
  await Promise.all([server.stop(), syncs.stop()]);
  clearTimeout(cutOff);
  await Promise.race([
    Promise.all(databases.map((database) => database.close())),
    Bun.sleep(databasesMs),
  ]);
}
