import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { IconButton } from "./icon-button.tsx";

const LOOK = {
  /** From the bottom edge; its parts scroll on their own. */
  sheet: {
    box: "inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-card border-t",
    header: "border-hairline border-b px-4 py-2",
  },
  /** From the right edge, the full height, and scrolls as one. */
  drawer: {
    box: "inset-y-0 right-0 w-72 max-w-full overflow-y-auto border-l p-3 text-text",
    header: "mb-2",
  },
} as const;

/**
 * The frame of a phone-only dialog: `trigger` opens it, and it has a title and a close
 * button. Radix Dialog keeps focus inside, closes on Escape, returns focus to the trigger,
 * sets `aria-expanded` and stops the page scrolling. Its open state is `usePhoneOverlay`.
 */
export function PhoneDialog({
  title,
  look,
  open,
  onOpenChange,
  onCloseAutoFocus,
  trigger,
  children,
}: {
  title: string;
  look: keyof typeof LOOK;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  trigger: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-(--z-dialog) bg-navy/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className={`fixed z-(--z-dialog) border-hairline bg-surface shadow-overlay ${LOOK[look].box}`}
        >
          <div className={`flex items-center justify-between ${LOOK[look].header}`}>
            <Dialog.Title className="font-semibold">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label={`Close ${title.toLowerCase()}`}>
                <X size={16} />
              </IconButton>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
