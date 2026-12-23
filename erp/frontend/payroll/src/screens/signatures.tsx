"use client";
import { useEffect, useState } from "react";
import { readImage } from "@/components/files";
import { Badge, DataTable, Modal, PageHeader } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { day } from "@/lib/format";
import { useAct } from "@/lib/query";
import { useCan, useCompany, useList } from "../lib";

interface Signature { id: string; name: string; active: boolean; createdAt: string }

function Picture({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let made = "";
    apiFile(path).then((blob) => setUrl((made = URL.createObjectURL(blob))));
    return () => URL.revokeObjectURL(made);
  }, [path]);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={alt} className="h-10 max-w-32 rounded bg-white object-contain" /> : null;
}

export function Signatures() {
  const { api } = useCompany();
  const can = useCan();
  const rows = useList<Signature>("signatures");
  const act = useAct();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const save = async () => {
    if (await act(`${api}/signatures`, "POST", { name, image: await readImage(file!) }, "Signature saved.")) setAdding(false);
  };
  return (
    <>
      <PageHeader title="E-signatures" hint="Choose these in the payslip design to print them on payslips.">
        {can("signature.add") && <button className="btn btn-primary" onClick={() => { setName(""); setFile(null); setAdding(true); }}>New signature</button>}
      </PageHeader>
      <DataTable source={rows} empty="No signatures yet." columns={[
        { head: "Name", cell: (s) => s.name },
        { head: "Signature", cell: (s) => <Picture path={`${api}/signatures/${s.id}/image`} alt={`Signature of ${s.name}`} /> },
        { head: "Added", cell: (s) => day(s.createdAt) },
        { head: "Status", cell: (s) => <Badge value={s.active ? "ACTIVE" : "INACTIVE"} /> },
        { head: "", cell: (s) => (
          <div className="space-x-3 text-right">
            {can("signature.edit") && <button className="link" onClick={() => act(`${api}/signatures/${s.id}`, "PATCH", { active: !s.active })}>{s.active ? "Deactivate" : "Activate"}</button>}
            {can("signature.delete") && <button className="link link-danger" onClick={() => confirm(`Delete ${s.name}?`) && act(`${api}/signatures/${s.id}`, "DELETE", undefined, "Deleted.")}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && (
        <Modal title="New signature" onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <label className="block"><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="block"><span className="label">Image (JPG, PNG or WEBP, up to 2 MB)</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <div className="flex justify-end"><button className="btn btn-primary" disabled={!name.trim() || !file} onClick={save}>Save</button></div>
          </div>
        </Modal>
      )}
    </>
  );
}
