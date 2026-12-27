import { useEffect, useState } from "react";

/** A text box's value once typing pauses, so a list asks the server once, not on every key. */
export function useAfterTyping(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
