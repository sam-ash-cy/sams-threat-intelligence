import { Link } from "@tanstack/react-router";

export function NotFoundPage({ what = "page" }: { what?: string }) {
  return (
    <div className="py-12 text-center">
      <h1 className="font-semibold text-2xl">Not found</h1>
      <p className="mt-2 text-text-secondary">
        There is no such {what}.{" "}
        <Link to="/" className="text-accent">
          Back to Latest
        </Link>
      </p>
    </div>
  );
}
