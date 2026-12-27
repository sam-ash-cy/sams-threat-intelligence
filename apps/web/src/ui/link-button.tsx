import type { ReactNode } from "react";
import { linkClass } from "./link-class.ts";

/** An action that reads as a link beside or inside text, such as "Clear search". */
export function LinkButton({
  look,
  onClick,
  children,
}: {
  look?: Parameters<typeof linkClass>[0];
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={linkClass(look)} onClick={onClick}>
      {children}
    </button>
  );
}
