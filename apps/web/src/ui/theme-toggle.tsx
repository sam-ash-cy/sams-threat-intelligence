import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { IconButton } from "./icon-button.tsx";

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
    <IconButton
      label={`Switch to ${next} theme`}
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
      {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
    </IconButton>
  );
}
