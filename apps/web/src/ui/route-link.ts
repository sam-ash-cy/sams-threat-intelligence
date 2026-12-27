import type { LinkProps } from "@tanstack/react-router";

/** Where a tile, crumb or button goes in this site: spread it on a `<Link>`. */
export type RouteLink = Pick<LinkProps, "to" | "search" | "params">;
