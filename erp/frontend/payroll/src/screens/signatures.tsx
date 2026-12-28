"use client";
import { askConfirm } from "@/components/confirm";
import { useEffect, useState } from "react";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { useSend } from "@/components/form";
import { readImage } from "@/components/files";
import { Badge, DataTable, Modal, PageHeader } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { day } from "@/lib/format";
import { useAct } from "@/lib/query";
import { serverErrors, useErrors } from "@/lib/use-errors";
import { useCompany, useList } from "../lib";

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
  const rows = useList<Signature>("signatures");
  const act = useAct();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const send = useSend();
  const { errors, check, show, clear } = useErrors();
  const [failure, setFailure] = useState("");
  const save = async () => {
    setFailure("");
    if (!check({ name: !name.trim() && "This field is required.", image: !file ? "Choose an image." : file.size > 2 * 1024 * 1024 && "The image must be at most 2 MB." })) return;
    try {
      await send(`${api}/signatures`, "POST", { name, image: await readImage(file!) }, "Signature saved.");
      setAdding(false);
    } catch (e) {
      const fields = serverErrors(e);
      if (fields.name || fields.image) show(fields);
      else setFailure((e as Error).message);
    }
  };
  return (
    <>
      <PageHeader title="E-signatures" hint="Choose these in the payslip design to print them on payslips.">
        {<button className="btn btn-primary" onClick={() => { setName(""); setFile(null); clear(); setFailure(""); setAdding(true); }}>New signature</button>}
      </PageHeader>
      <DataTable source={rows} empty="No signatures yet." columns={[
        { head: "Name", cell: (s) => s.name },
        { head: "Signature", cell: (s) => <Picture path={`${api}/signatures/${s.id}/image`} alt={`Signature of ${s.name}`} /> },
        { head: "Added", cell: (s) => day(s.createdAt) },
        { head: "Status", cell: (s) => <Badge value={s.active ? "ACTIVE" : "INACTIVE"} /> },
        { head: "", cell: (s) => (
          <div className="space-x-3 text-right">
            {<button className="link" onClick={() => act(`${api}/signatures/${s.id}`, "PATCH", { active: !s.active })}>{s.active ? "Deactivate" : "Activate"}</button>}
            {<button className="link link-danger" onClick={() => askConfirm({ title: "Delete signature?", message: `Delete ${s.name}? This action cannot be undone.`, label: "Delete signature", run: () => act(`${api}/signatures/${s.id}`, "DELETE", undefined, "Deleted.") })}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && (
        <Modal title="New signature" onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <Box id="name" label="Name" required error={errors.name}>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} {...controlProps("name", errors.name, true)} />
            </Box>
            <Box id="image" label="Image (JPG, PNG or WEBP, up to 2 MB)" required error={errors.image}>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} {...controlProps("image", errors.image, true)} />
            </Box>
            {failure && <p className="error" role="alert">{failure}</p>}
            <div className="flex items-center justify-between"><RequiredNote /><button className="btn btn-primary" onClick={save}>Save</button></div>
          </div>
        </Modal>
      )}
    </>
  );
}
