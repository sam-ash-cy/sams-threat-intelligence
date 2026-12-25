import { Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import { type ButtonSize, type ButtonVariant, buttonClass } from "./button.tsx";

/** Copies `text` to the clipboard and says so; the label stays the button's name. */
export function CopyButton({
  text,
  children,
  variant,
  size,
}: {
  text: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true))}
        className={buttonClass(variant, size)}
      >
        <Copy size={16} aria-hidden="true" />
        {children}
      </button>
      <span role="status" className="text-dense">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}
