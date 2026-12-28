"use client";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
export const useTheme = () =>
  useSyncExternalStore<Theme>(subscribe, () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"), () => "light");

export function toggleTheme() {
  const next: Theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  const apply = () => {
    document.documentElement.dataset.theme = next;
    localStorage.setItem("erp-theme", next);
  };
  if (document.startViewTransition) document.startViewTransition(apply);
  else apply();
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useTheme() === "dark";
  return (
    <button type="button" className={`btn !px-2.5 ${className}`} onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}>
      {dark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}
