"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { invalidateAfter } from "@/lib/query";
import { controlProps, FieldError, Star } from "./field";
import { DownloadButton, Modal } from "./ui";

export const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });

/** PNG or JPEG data URL; WEBP is converted because PDFs cannot embed it. */
export async function readImage(file: File) {
  if (file.type !== "image/webp") return readDataUrl(file);
  const bitmap = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  return canvas.toDataURL("image/png");
}

/** The middle square of a picture, at most 512 px wide, as a JPEG. Redrawing also drops the file's metadata. */
export async function squarePhoto(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Choose a PNG, JPG or WEBP image.");
  });
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(side, 512);
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const context = canvas.getContext("2d")!;
  // A transparent picture gets a white background rather than a black one.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", 0.9);
}

const MAX_BYTES = 2 * 1024 * 1024;
const fileProblem = (file: File) =>
  !/\.(xlsx|csv)$/i.test(file.name) ? "Choose an .xlsx or .csv file." : file.size > MAX_BYTES ? "The file must be at most 2 MB." : "";

/** Upload of an .xlsx or .csv file, dropped or browsed. `children` is the step before it. */
export function ImportModal({ title, path, templatePath, extra, children, onClose }: {
  title: string; path: string; templatePath?: string; extra?: object; children?: React.ReactNode; onClose: () => void;
}) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const choose = (chosen?: File) => {
    const wrong = chosen ? fileProblem(chosen) : "";
    setError(wrong);
    setFile(chosen && !wrong ? chosen : null);
  };
  const upload = async () => {
    setBusy(true);
    setError("");
    try {
      const data = (await readDataUrl(file!)).split(",")[1] ?? "";
      await api(path, "POST", { fileName: file!.name, data, ...extra });
      toast.success("Imported.");
      await invalidateAfter(client, path);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      <div className="space-y-3">
        {children}
        {templatePath && <DownloadButton path={templatePath} fileName="template.xlsx">Download template</DownloadButton>}
        <label
          className={`block cursor-pointer rounded-lg border-2 border-dashed p-4 text-center ${over ? "border-current" : "border-[var(--line)]"}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
        >
          <span className="label">{file ? file.name : "Drop a file here or browse"}<Star /></span>
          <span className="muted mb-2 block text-xs">.xlsx or .csv, up to 2 MB and 5,000 rows</span>
          <input type="file" accept=".xlsx,.csv" className="input" {...controlProps("import-file", error, true)} onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        <FieldError id="import-file" error={error} />
        <p className="muted">Either every row is imported or none is.</p>
        <div className="flex justify-end gap-2">
          <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !file} onClick={upload}>{busy ? "Importing…" : "Import"}</button>
        </div>
      </div>
    </Modal>
  );
}
