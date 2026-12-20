import { Moon, Sun } from "lucide-react";
import { useState } from "react";

const STORAGE_KEY = "sti.theme";
type Theme = "light" | "dark";

/** Applies the remembered choice; with none, the CSS follows the operating system. */
export function applyRememberedTheme() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Site storage blocked: follow the operating system.
  }
  if (saved === "light" || saved === "dark") document.documentElement.dataset["theme"] = saved;
}

function currentTheme(): Theme {
  const set = document.documentElement.dataset["theme"];
  if (set === "light" || set === "dark") return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
      className="grid size-8 place-items-center rounded-[6px] hover:bg-hairline"
      onClick={() => {
        document.documentElement.dataset["theme"] = next;
        setTheme(next);
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Site storage blocked: the choice lasts until the page is reloaded.
        }
      }}
    >
      {theme === "dark" ? (
        <Sun size={16} aria-hidden="true" />
      ) : (
        <Moon size={16} aria-hidden="true" />
      )}
    </button>
  );
}
