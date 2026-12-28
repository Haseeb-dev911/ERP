"use client";
import { askConfirm } from "@/components/confirm";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { Drafted, placeErrors, useAutosave, useSend } from "@/components/form";
import { toast } from "sonner";
import { readImage } from "@/components/files";
import { PageHeader } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/focus";
import { useAct, useGet } from "@/lib/query";
import type { FormDraft } from "@/lib/use-draft";
import { problem } from "@/lib/validation";
import { useCompany } from "../lib";

type Info = Record<string, string> & { hasLogo?: never };
const FIELDS: [string, string][] = [
  ["businessName", "Business name"], ["branch", "Branch"], ["phone", "Phone"], ["mobile", "Mobile"], ["email", "Email"], ["website", "Website"],
  ["address1", "Address line 1"], ["address2", "Address line 2"], ["address3", "Address line 3"], ["address4", "Address line 4"], ["address5", "Address line 5"],
  ["cnic", "CNIC"], ["ntn", "NTN"], ["stn", "STN"], ["timeZone", "Time zone"],
];

export function Business() {
  const { api } = useCompany();
  const q = useGet<Record<string, string | boolean>>(`${api}/business`, true, { fresh: true });
  return (
    <>
      <PageHeader title="Business information" hint="Shown on payslips." />
      {q.data && q.isFetchedAfterMount ? <Details data={q.data} /> : <p className="muted">{q.error?.message ?? "Loading…"}</p>}
    </>
  );
}

function Details({ data }: { data: Record<string, string | boolean> }) {
  const { api } = useCompany();
  const act = useAct();
  const { hasLogo, ...info } = data;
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
        {(
          <label><span className="label">Logo (JPG, PNG or WEBP, up to 1 MB)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="input" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        )}
        {logo && <button className="link link-danger" onClick={() => askConfirm({ title: "Remove logo?", message: "Documents will print without a logo.", label: "Remove logo", run: () => act(`${api}/business/logo`, "DELETE", undefined, "Logo removed.") })}>Remove logo</button>}
      </div>
      <Drafted<Info> form={`${api}/business`} initial={info as Info}>
        {(draft, initial) => <InfoForm draft={draft} initial={initial} />}
      </Drafted>
    </div>
  );
}

function InfoForm({ draft, initial }: { draft: FormDraft<Info>; initial: Info }) {
  const { api } = useCompany();
  const send = useSend();
  const [failure, setFailure] = useState("");
  const { register, handleSubmit, setError, watch, reset, formState } = useForm<Info>({ defaultValues: draft.value, shouldFocusError: false });
  useAutosave(watch, draft.save);
  const submit = handleSubmit(async (values) => {
    setFailure("");
    try {
      await send(`${api}/business`, "PUT", values, "Saved.");
      draft.commit(values);
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid();
    }
  }, () => focusFirstInvalid());
  const error = (name: string) => formState.errors[name]?.message as string | undefined;
  return (
    <form noValidate onSubmit={submit} className="card grid gap-3 p-5 sm:grid-cols-2">
      <DraftNotice show={draft.restored} outdated={draft.outdated} className="sm:col-span-2" onDiscard={() => { draft.discard(); reset(initial); }} />
      {FIELDS.map(([name, label]) => {
        const required = name === "businessName";
        return (
          <Box key={name} id={name} label={label} required={required} error={error(name)}>
            <input className="input" {...register(name, { validate: (v) => problem({ required }, v) ?? true })} {...controlProps(name, error(name), required)} />
          </Box>
        );
      })}
      <Box id="dateFormat" label="Date format" error={error("dateFormat")}>
        <select className="input" id="dateFormat" {...register("dateFormat")}><option>DD/MM/YYYY</option><option>YYYY-MM-DD</option><option>DD MMM YYYY</option></select>
      </Box>
      {failure && <p className="error sm:col-span-2" role="alert">{failure}</p>}
      <RequiredNote className="self-center" />
      <div className="flex justify-end"><button className="btn btn-primary" disabled={formState.isSubmitting}>Save</button></div>
    </form>
  );
}
