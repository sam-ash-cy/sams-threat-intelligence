import { Loader } from "lucide-react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

/**
 * primary: the page's main action. red: about exploited Advisories. green: about fixes.
 * on-dark: a secondary action in the navy hero. light: a secondary action on the page.
 * quiet: a text-only action, such as Reset.
 */
export type ButtonVariant = "primary" | "red" | "green" | "on-dark" | "light" | "quiet";
/** large: the hero's key actions (46 px). small: everything else (38 px). */
export type ButtonSize = "large" | "small";

const LOOK: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-navy hover:bg-accent-hover",
  red: "bg-exploited text-on-navy hover:bg-critical",
  green: "bg-fixed text-on-navy hover:brightness-90",
  "on-dark": "border border-navy-line text-on-navy hover:bg-navy-control",
  light:
    "border border-hairline bg-surface text-text hover:bg-surface-sunken aria-pressed:border-text aria-pressed:bg-inverse aria-pressed:text-on-inverse",
  quiet: "text-accent hover:text-accent-hover",
};
const SIZE: Record<ButtonSize, string> = {
  large: "min-h-button gap-2.5 rounded-button px-5 text-[15px]",
  small: "min-h-control gap-2 rounded-control px-3.5 text-body",
};

/** The class string, for a router `Link` that must look like a button. */
export const buttonClass = (variant: ButtonVariant = "light", size: ButtonSize = "small") =>
  `inline-flex items-center justify-center whitespace-nowrap font-semibold aria-disabled:cursor-not-allowed aria-disabled:opacity-50 disabled:cursor-not-allowed disabled:opacity-50 ${SIZE[size]} ${LOOK[variant]}`;

type Common = { variant?: ButtonVariant; size?: ButtonSize; children: ReactNode };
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
 * going somewhere is not an action. For a page of this site use a router `Link`
 * with `buttonClass`; for links out of the site use `ExternalLink`.
 */
export function Button(props: AsButton | AsLink) {
  const look = buttonClass(props.variant, props.size);
  if (props.href !== undefined) {
    const { variant: _v, size: _s, className, ...anchor } = props;
    return <a {...anchor} className={`${look} ${className ?? ""}`.trim()} />;
  }
  const {
    variant: _v,
    size: _s,
    pressed,
    loading,
    className,
    onClick,
    children,
    ...button
  } = props;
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
