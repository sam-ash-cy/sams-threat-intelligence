import { Loader } from "lucide-react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "outline" | "quiet";

const LOOK: Record<ButtonVariant, string> = {
  outline:
    "border border-border aria-pressed:bg-inverse aria-pressed:text-on-inverse hover:bg-hairline",
  quiet: "hover:bg-hairline",
};
const base =
  "inline-flex min-h-control items-center justify-center gap-1.5 rounded-control px-3 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 disabled:cursor-not-allowed disabled:opacity-50";

type Common = { variant?: ButtonVariant; children: ReactNode };
type AsButton = Common &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
    href?: undefined;
    /** Toggle state, announced as `aria-pressed`. */
    pressed?: boolean;
    /** Shows a spinner and ignores clicks, without losing focus. */
    loading?: boolean;
  };
type AsLink = Common & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children"> & { href: string };

/**
 * An action is a `<button>`. Pass `href` and it becomes a link (`<a>`), because
 * going somewhere is not an action (ADR-0056). For links out of the site use
 * `ExternalLink` instead.
 */
export function Button(props: AsButton | AsLink) {
  const look = `${base} ${LOOK[props.variant ?? "outline"]}`;
  if (props.href !== undefined) {
    const { variant: _v, className, ...anchor } = props;
    return <a {...anchor} className={`${look} ${className ?? ""}`.trim()} />;
  }
  const { variant: _v, pressed, loading, className, onClick, children, ...button } = props;
  return (
    <button
      type="button"
      {...button}
      aria-pressed={pressed}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      className={`${look} ${className ?? ""}`.trim()}
    >
      {loading && <Loader size={16} aria-hidden="true" className="animate-spin" />}
      {children}
    </button>
  );
}
