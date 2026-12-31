"use client";
/* eslint-disable @next/next/no-img-element -- the picture is a private blob fetched with the session, not a public URL */
import { Camera } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { squarePhoto } from "@/components/files";
import { Modal } from "@/components/ui";
import { useAct, useFileUrl } from "@/lib/query";
import { useCan, useHr } from "../lib";

/** The employee's picture, or their initial. Those who may edit the profile can change it. */
export function ProfilePhoto({ employeeId, name, photoId }: { employeeId: string; name: string; photoId: string | null }) {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const path = `${api}/employees/${employeeId}/photo`;
  // The id changes with every upload, so a replaced photo is never shown from the cache.
  const photo = useFileUrl(`${path}?v=${photoId}`, !!photoId);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setChosen("");
  };
  const run = async (method: "PUT" | "DELETE", body: object | undefined, done: string) => {
    setBusy(true);
    if (await act(path, method, body, done)) close();
    setBusy(false);
  };
  const picture = (src: string, size: string) => src
    ? <img src={src} alt={`Photo of ${name}`} className={`${size} rounded-full object-cover`} />
    : <span className={`${size} grid place-items-center rounded-full text-xl font-bold`} style={{ background: "var(--accent-ink)", color: "var(--accent)" }}>{name.charAt(0).toUpperCase()}</span>;

  if (!can("profile.edit")) return picture(photo.url, "size-14");
  return (
    <>
      <button type="button" className="relative cursor-pointer rounded-full" onClick={() => setOpen(true)} aria-label={`Change the photo of ${name}`}>
        {picture(photo.url, "size-14")}
        <span className="no-print absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border" style={{ background: "var(--surface)", color: "var(--ink)" }}>
          <Camera size={12} />
        </span>
      </button>
      {open && (
        <Modal title="Profile photo" onClose={() => !busy && close()}>
          {/* The dialog is drawn outside the coloured header, so it sets its own text colour. */}
          <div className="space-y-3" style={{ color: "var(--ink)" }}>
            <div className="flex justify-center">{picture(chosen || photo.url, "size-40")}</div>
            <label className="block">
              <span className="label">New photo</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => {
                const file = e.target.files?.[0];
                setChosen("");
                if (file) squarePhoto(file).then(setChosen).catch((error: Error) => toast.error(error.message));
              }} />
              <span className="muted block text-xs">PNG, JPG or WEBP. The middle square is used.</span>
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              {photoId && <button type="button" className="btn btn-danger mr-auto" disabled={busy} onClick={() => run("DELETE", undefined, "Photo removed.")}>Remove photo</button>}
              <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={busy || !chosen} onClick={() => run("PUT", { image: chosen }, "Photo saved.")}>{busy ? "Saving…" : "Save"}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
