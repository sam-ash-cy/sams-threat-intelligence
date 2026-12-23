import { NotFoundState } from "../ui/page-states.tsx";

export function NotFoundPage({ what = "page" }: { what?: string }) {
  return <NotFoundState what={what} />;
}
