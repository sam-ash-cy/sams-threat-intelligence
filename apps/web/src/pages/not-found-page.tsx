import { NotFoundState } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";

export function NotFoundPage({ what = "page" }: { what?: string }) {
  usePageTitle("Page not found");
  return <NotFoundState what={what} />;
}
