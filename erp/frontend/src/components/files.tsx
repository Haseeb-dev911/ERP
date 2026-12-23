"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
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

/** Upload of an .xlsx or .csv file, with the matching template to start from. */
export function ImportModal({ title, path, templatePath, extra, children, onClose }: {
  title: string; path: string; templatePath?: string; extra?: object; children?: React.ReactNode; onClose: () => void;
}) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async () => {
    setBusy(true);
    setError("");
    try {
      const data = (await readDataUrl(file!)).split(",")[1] ?? "";
      await api(path, "POST", { fileName: file!.name, data, ...extra });
      toast.success("Imported.");
      await client.invalidateQueries();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        {children}
        {templatePath && <DownloadButton path={templatePath} fileName="template.xlsx">Download template</DownloadButton>}
        <label className="block">
          <span className="label">File (.xlsx or .csv, up to 2 MB)</span>
          <input type="file" accept=".xlsx,.csv" className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <p className="muted">Either every row is imported or none is.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex justify-end"><button className="btn btn-primary" disabled={!file || busy} onClick={upload}>{busy ? "Importing…" : "Import"}</button></div>
      </div>
    </Modal>
  );
}
