"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { Modal } from "./ui";

export interface Confirmation {
  title: string;
  message: string;
  /** The action button, for example "Delete Payroll". */
  label: string;
  /** For actions that lose or remove something. */
  danger?: boolean;
  /** Return false when it failed, so the dialog stays open. */
  run: () => Promise<boolean>;
}

const useStore = create<{ asked: Confirmation | null }>(() => ({ asked: null }));

/** Asks before doing something. Replaces the browser's own dialogs. */
export const askConfirm = (asked: Confirmation) => useStore.setState({ asked });
const close = () => useStore.setState({ asked: null });

function Dialog({ title, message, label, danger = true, run }: Confirmation) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={() => !busy && close()}>
      <p>{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn" disabled={busy} onClick={close}>Cancel</button>
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy} onClick={async () => {
          setBusy(true);
          if (await run()) close();
          else setBusy(false);
        }}>{busy ? "Please wait…" : label}</button>
      </div>
    </Modal>
  );
}

/** Mounted once, at the root. */
export function ConfirmHost() {
  const asked = useStore((s) => s.asked);
  const path = usePathname();
  // A question about the page being left is withdrawn.
  useEffect(() => close, [path]);
  return asked && <Dialog key={asked.title + asked.message} {...asked} />;
}
