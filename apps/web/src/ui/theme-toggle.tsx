import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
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

const SYSTEM_DARK = "(prefers-color-scheme: dark)";
const systemTheme = (): Theme => (matchMedia(SYSTEM_DARK).matches ? "dark" : "light");

function currentTheme(): Theme {
  const set = document.documentElement.dataset["theme"];
  if (set === "light" || set === "dark") return set;
  return systemTheme();
}

/**
 * Two states, light and dark. Picking the theme the system already asks for
 * forgets the choice, so the site follows the system again; with no choice the
 * button follows a system change too.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";

  useEffect(() => {
    const system = matchMedia(SYSTEM_DARK);
    const onChange = () => setTheme(currentTheme());
    system.addEventListener("change", onChange);
    return () => system.removeEventListener("change", onChange);
  }, []);

  return (
    <IconButton
      label={`Switch to ${next} theme`}
      onClick={() => {
        const followSystem = next === systemTheme();
        if (followSystem) delete document.documentElement.dataset["theme"];
        else document.documentElement.dataset["theme"] = next;
        setTheme(next);
        try {
          if (followSystem) localStorage.removeItem(STORAGE_KEY);
          else localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Site storage blocked: the choice lasts until the page is reloaded.
        }
      }}
    >
      {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
    </IconButton>
  );
}
