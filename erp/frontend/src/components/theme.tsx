"use client";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => {
    const saved = localStorage.getItem("erp-theme");
    if (saved) document.documentElement.dataset.theme = saved;
    setDark(saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("erp-theme", next);
    setDark(!dark);
  };
  return (
    <button className="btn" onClick={toggle} aria-label="Switch light or dark theme">
      {dark ? <Sun size={14} /> : <Moon size={14} />}
    </button>
  );
}
