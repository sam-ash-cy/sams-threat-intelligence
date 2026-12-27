import { Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "./button.tsx";
import { showToast } from "./toast.tsx";

/** Copies `text` to the clipboard and says so; the label stays the button's name. */
export function CopyButton({
  text,
  children,
  variant = "light",
  size = "small",
}: {
  text: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() =>
          void navigator.clipboard?.writeText(text).then(
            () => {
              setCopied(true);
              showToast("Copied to the clipboard.");
            },
            () => showToast("Could not copy. Copy it from the address bar.", "error"),
          )
        }
      >
        <Copy size={16} aria-hidden="true" />
        {children}
      </Button>
      <span role="status" className="text-dense">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}
