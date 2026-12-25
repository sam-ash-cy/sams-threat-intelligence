/**
 * What every form control shares: height, border, radius, disabled and invalid
 * looks. The focus ring comes from `:focus-visible` in styles.css.
 */
export const controlBox =
  "min-h-control rounded-control border border-border bg-surface px-2 text-text disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-critical";
