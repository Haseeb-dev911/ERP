"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/ui";
import { NAV } from "./nav";

const PAGES = NAV.flatMap(([, items]) => items);

export function JumpTo({ onPick, onClose }: { onPick: (href: string) => void; onClose: () => void }) {
  const [term, setTerm] = useState("");
  const [index, setIndex] = useState(0);
  const found = PAGES.filter(([, label]) => label.toLowerCase().includes(term.trim().toLowerCase()));
  const go = (href: string) => {
    onClose();
    onPick(href);
  };
  return (
    <Modal title="Jump to" onClose={onClose}>
      <input autoFocus className="input" placeholder="Type a page name" aria-label="Page name" value={term}
        onChange={(e) => { setTerm(e.target.value); setIndex(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setIndex(Math.min(index + 1, found.length - 1));
          if (e.key === "ArrowUp") setIndex(Math.max(index - 1, 0));
          if (e.key === "Enter" && found[index]) go(found[index][0]);
        }} />
      <ul className="mt-3 max-h-80 overflow-y-auto">
        {found.map(([href, label, Icon], i) => (
          <li key={href}>
            <button className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left" onMouseEnter={() => setIndex(i)} onClick={() => go(href)}
              style={i === index ? { background: "var(--accent-soft)", color: "var(--accent)" } : undefined}>
              <Icon size={16} />{label}
            </button>
          </li>
        ))}
        {!found.length && <li className="muted p-3 text-center"><X size={14} className="mr-1 inline" />No page matches.</li>}
      </ul>
    </Modal>
  );
}
