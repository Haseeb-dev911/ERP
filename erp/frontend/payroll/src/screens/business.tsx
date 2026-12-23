"use client";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { readImage } from "@/components/files";
import { PageHeader } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { useAct, useGet } from "@/lib/query";
import { useCan, useCompany } from "../lib";

type Info = Record<string, string> & { hasLogo?: never };
const FIELDS: [string, string][] = [
  ["businessName", "Business name *"], ["branch", "Branch"], ["phone", "Phone"], ["mobile", "Mobile"], ["email", "Email"], ["website", "Website"],
  ["address1", "Address line 1"], ["address2", "Address line 2"], ["address3", "Address line 3"], ["address4", "Address line 4"], ["address5", "Address line 5"],
  ["cnic", "CNIC"], ["ntn", "NTN"], ["stn", "STN"], ["timeZone", "Time zone"],
];

export function Business() {
  const { api } = useCompany();
  const q = useGet<Record<string, string | boolean>>(`${api}/business`);
  return (
    <>
      <PageHeader title="Business information" hint="Shown on payslips." />
      {q.data ? <Details data={q.data} /> : <p className="muted">{q.error?.message ?? "Loading…"}</p>}
    </>
  );
}

function Details({ data }: { data: Record<string, string | boolean> }) {
  const { api } = useCompany();
  const can = useCan();
  const act = useAct();
  const { hasLogo, ...info } = data;
  const { register, handleSubmit, formState } = useForm<Info>({ defaultValues: info as Info });
  const [logo, setLogo] = useState("");
  useEffect(() => {
    if (!hasLogo) return setLogo("");
    let url = "";
    apiFile(`${api}/business/logo`).then((blob) => setLogo((url = URL.createObjectURL(blob))));
    return () => URL.revokeObjectURL(url);
  }, [hasLogo, api]);

  const upload = async (file?: File) => {
    if (!file) return;
    if (file.size > 1024 * 1024) return toast.error("The logo must be at most 1 MB.");
    await act(`${api}/business/logo`, "PUT", { image: await readImage(file) }, "Logo saved.");
  };

  return (
    <div className="max-w-3xl space-y-4">
      <div className="card flex flex-wrap items-center gap-4 p-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt="Company logo" className="h-16 max-w-48 object-contain" /> : <span className="muted">No logo</span>}
        {can("business.edit") && (
          <label><span className="label">Logo (JPG, PNG or WEBP, up to 1 MB)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        )}
        {logo && can("business.edit") && <button className="link link-danger" onClick={() => act(`${api}/business/logo`, "DELETE", undefined, "Logo removed.")}>Remove logo</button>}
      </div>
      <form noValidate onSubmit={handleSubmit((v) => act(`${api}/business`, "PUT", v, "Saved."))} className="card grid gap-3 p-5 sm:grid-cols-2">
        {FIELDS.map(([name, label]) => (
          <label key={name}><span className="label">{label}</span><input className="input" {...register(name)} /></label>
        ))}
        <label><span className="label">Date format</span>
          <select className="input" {...register("dateFormat")}><option>DD/MM/YYYY</option><option>YYYY-MM-DD</option><option>DD MMM YYYY</option></select>
        </label>
        {can("business.edit") && <div className="flex justify-end sm:col-span-2"><button className="btn btn-primary" disabled={formState.isSubmitting}>Save</button></div>}
      </form>
    </div>
  );
}
