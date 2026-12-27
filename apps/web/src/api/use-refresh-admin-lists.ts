import { type QueryKey, useQueryClient } from "@tanstack/react-query";
import { ADMIN_KEYS } from "./admin-query-keys.ts";

/** After an Admin action: loads these lists again, and the audit log, which records every one. */
export function useRefreshAdminLists(...keys: readonly QueryKey[]) {
  const client = useQueryClient();
  return () => {
    for (const queryKey of [...keys, ADMIN_KEYS.audit]) {
      void client.invalidateQueries({ queryKey });
    }
  };
}
