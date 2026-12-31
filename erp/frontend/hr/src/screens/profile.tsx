"use client";
import { KeyRound, Pencil, Printer } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { PageLink } from "@/components/page-link";
import { Modal, Pending } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { CheckList, Panel, printDocument, RowMenu, Status } from "../components";
import { arranged, display, employeeChoices, fieldDefs, useCan, useHr, useMeta, useOptions, type FieldSpec } from "../lib";
import { OnlineAccess } from "./online-access";
import { LeaveTab } from "./profile-leave";
import { ProfilePhoto } from "./profile-photo";
import { RecordTab } from "./records";

interface Profile {
  id: string; code: string; name: string; department: string; jobTitle: string; status: string; online: boolean; payrollMissing: string[]; photoId: string | null;
  personal: Record<string, unknown>; employment: Record<string, unknown>; policy: Record<string, unknown>;
  leaveApproverIds: string[]; expenseApproverIds: string[];
}

const TABS: [key: string, label: string, permission: string][] = [
  ["personal", "Personal", "profile.view"], ["emergency", "Emergency Contact", "profile.view"], ["employment", "Employment", "profile.view"],
  ["policy", "Policy", "profile.view"], ["leave", "Leave", "leaves.view"], ["note", "Notes", "profile.view"], ["training", "Training", "profile.view"],
  ["membership", "Membership", "profile.view"], ["education", "Education", "profile.view"], ["appraisal", "Appraisal", "profile.view"],
  ["objective", "Objective", "profile.view"], ["deliverable", "Deliverable", "profile.view"], ["medical", "Medical Fact", "medical.view"],
  ["grievance", "Grievance", "medical.view"], ["document", "Documents", "profile.view"], ["equipment", "Equipment", "profile.view"],
  ["previousEmployment", "Previous Employment", "profile.view"], ["termination", "Termination", "profile.view"], ["bank", "Bank Details", "bank.view"],
];

const PERSONAL_CARDS: [string, string[]][] = [
  ["Personal", ["title", "firstName", "middleName", "lastName", "preferredName", "dateOfBirth", "gender", "externalCode", "groupId", "cnic", "address"]],
  ["Contact", ["workNo", "workExt", "mobile", "email", "personalNo", "personalMobile", "personalEmail"]],
  ["Others", ["maritalStatus", "nationality", "ethnicity", "religion"]],
];

/** Values a tab's save must send again, because the server replaces the tab as a whole. */
const keep = (values: Record<string, unknown>, except: readonly string[] = []) =>
  Object.fromEntries(Object.entries(values).filter(([k, v]) => !except.includes(k) && v !== null && v !== undefined && v !== ""));

function Values({ specs, values }: { specs: FieldSpec[]; values: Record<string, unknown> }) {
  const options = useOptions();
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
      {specs.map((s) => (
        <div key={s.name} className={s.wide ? "sm:col-span-2" : ""}>
          <dt className="muted text-xs">{s.label}</dt>
          <dd>{display(s, values[s.name], options.data)}</dd>
        </div>
      ))}
    </dl>
  );
}

const EditButton = ({ onClick }: { onClick: () => void }) => <button className="btn no-print" onClick={onClick}><Pencil size={14} />Edit</button>;

function Personal({ profile }: { profile: Profile }) {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const options = useOptions();
  const [editing, setEditing] = useState<string | null>(null);
  const specs = meta.data!.fields.personal!;
  const card = PERSONAL_CARDS.find(([name]) => name === editing);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {PERSONAL_CARDS.map(([name, fields]) => (
        <Panel key={name} title={name} actions={can("profile.edit") && <EditButton onClick={() => setEditing(name)} />}>
          <Values specs={specs.filter((s) => fields.includes(s.name))} values={profile.personal} />
        </Panel>
      ))}
      {card && (
        <FormModal title={`Edit ${card[0]}`} path={`${api}/employees/${profile.id}/personal`} method="PUT" onClose={() => setEditing(null)}
          defaults={profile.personal} fields={fieldDefs(specs.filter((s) => card[1].includes(s.name)), options.data)}
          extra={() => keep(profile.personal, card[1])} />
      )}
    </div>
  );
}

function Approvers({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const options = useOptions();
  const others = employeeChoices(options.data, true).filter((c) => c.value !== profile.id);
  const [leave, setLeave] = useState(profile.leaveApproverIds);
  const [expense, setExpense] = useState(profile.expenseApproverIds);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Approvers" onClose={onClose}>
      <div className="space-y-3">
        <CheckList label="Leave Approver" options={others} value={leave} onChange={setLeave} />
        <CheckList label="Expense Approver" options={others} value={expense} onChange={setExpense} />
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={async () => {
            setBusy(true);
            const body = { ...keep(profile.employment), leaveApproverIds: leave, expenseApproverIds: expense };
            if (await act(`${api}/employees/${profile.id}/employment`, "PUT", body, "Saved.")) onClose();
            else setBusy(false);
          }}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

function Employment({ profile }: { profile: Profile }) {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const options = useOptions();
  const [editing, setEditing] = useState<"job" | "approvers" | null>(null);
  const specs = meta.data!.fields.employment!;
  const names = (ids: string[]) => ids.map((id) => options.data?.employees.find((e) => e.id === id)?.name).filter(Boolean).join(", ") || "—";
  // The Job card must be filled in once before approvers can be saved with it.
  const complete = specs.every((s) => !s.required || profile.employment[s.name]);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Job" actions={can("employees.edit") && <EditButton onClick={() => setEditing("job")} />}>
        <Values specs={specs} values={profile.employment} />
      </Panel>
      <Panel title="Approver" actions={can("employees.edit") && complete && <EditButton onClick={() => setEditing("approvers")} />}>
        <dl className="space-y-2">
          <div><dt className="muted text-xs">Leave Approver</dt><dd>{names(profile.leaveApproverIds)}</dd></div>
          <div><dt className="muted text-xs">Expense Approver</dt><dd>{names(profile.expenseApproverIds)}</dd></div>
        </dl>
        {!complete && <p className="muted mt-2 text-xs">Fill in the Job card first.</p>}
      </Panel>
      {editing === "job" && (
        <FormModal title="Edit Job" path={`${api}/employees/${profile.id}/employment`} method="PUT" onClose={() => setEditing(null)}
          defaults={{ ...profile.employment, status: profile.employment.status ?? "ACTIVE" }} fields={fieldDefs(specs, options.data)}
          extra={() => ({ leaveApproverIds: profile.leaveApproverIds, expenseApproverIds: profile.expenseApproverIds })} />
      )}
      {editing === "approvers" && <Approvers profile={profile} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Policy({ profile }: { profile: Profile }) {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const options = useOptions();
  const [editing, setEditing] = useState(false);
  const specs = meta.data!.fields.policy!;
  return (
    <div className="space-y-4">
      <Panel title="Current policies" actions={can("employees.edit") && <EditButton onClick={() => setEditing(true)} />}>
        <Values specs={specs} values={profile.policy} />
      </Panel>
      <h2 className="font-semibold">Policy swaps</h2>
      <RecordTab employeeId={profile.id} kind="policySwap" />
      {editing && (
        <FormModal title="Edit policies" path={`${api}/employees/${profile.id}/policy`} method="PUT" onClose={() => setEditing(false)}
          defaults={profile.policy} fields={fieldDefs(specs, options.data)} />
      )}
    </div>
  );
}

export function EmployeeProfile() {
  const { api, page } = useHr();
  const { employeeId } = useParams<{ employeeId: string }>();
  const can = useCan();
  const meta = useMeta();
  const profile = useGet<Profile>(`${api}/employees/${employeeId}`);
  const [tab, setTab] = useState("personal");
  const [access, setAccess] = useState(false);
  if (!profile.data || !meta.data) return <Pending error={profile.error ?? meta.error} />;
  const data = profile.data;
  const tabs = arranged(meta.data.content, "tabs", TABS.filter(([, , permission]) => can(permission)), ([key]) => key, ([key, , permission], label): (typeof TABS)[number] => [key, label, permission]);
  const direct = tabs.slice(0, 6);
  const more = tabs.slice(6);

  return (
    <div className="printable">
      <header className="card mb-4 flex flex-wrap items-center gap-4 p-4" style={{ background: "var(--accent)", color: "var(--accent-ink)" }}>
        <ProfilePhoto employeeId={data.id} name={data.name} photoId={data.photoId} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{data.name}</h1>
          <p>{data.code} · {data.department || "No department"} · {data.jobTitle || "No job title"}</p>
        </div>
        <span className="rounded-full px-1" style={{ background: "var(--surface)" }}><Status value={data.status} /></span>
        {can("roles.manage") && <button className="btn no-print" style={{ color: "var(--ink)" }} onClick={() => setAccess(true)}><KeyRound size={14} />Online Access</button>}
        {access && <OnlineAccess employeeId={data.id} name={data.name} onClose={() => setAccess(false)} />}
        <span className="no-print">
          <RowMenu label="Print" className="btn" style={{ color: "var(--ink)" }} items={[
            { label: "This page", icon: <Printer size={14} />, run: () => window.print() },
            ...([["employee", "Employee record", can("employees.view") && can("leaves.view")], ["leave", "Leave record", can("leaves.view")], ["equipment", "Equipment", can("profile.view")]] as const)
              .filter(([, , allowed]) => allowed)
              .map(([document, label]) => ({ label, icon: <Printer size={14} />, run: () => printDocument(api, document, { employeeId: data.id }) })),
          ]}><Printer size={14} />Print</RowMenu>
        </span>
        <PageLink className="btn no-print" style={{ color: "var(--ink)" }} href={`${page}/employees`}>All employees</PageLink>
      </header>
      {data.payrollMissing.length > 0 && (
        <p className="draft-notice no-print mb-4">
          <span>Payroll skips this employee until these are entered: {data.payrollMissing.join(", ")}.</span>
          {meta.data.owner && <PageLink className="link" href={`${page}/payroll/employees/${data.id}`}>Open payroll details</PageLink>}
        </p>
      )}
      <div className="no-print mb-4 flex flex-wrap items-center gap-1">
        {direct.map(([key, label]) => (
          <button key={key} className={`btn ${tab === key ? "btn-primary" : ""}`} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
        {more.length > 0 && (
          <select className="input w-52!" aria-label="More tabs" value={more.some(([key]) => key === tab) ? tab : ""} onChange={(e) => e.target.value && setTab(e.target.value)}
            style={more.some(([key]) => key === tab) ? { borderColor: "var(--accent)" } : undefined}>
            <option value="">More…</option>
            {more.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
      </div>
      <h2 className="mb-3 text-base font-semibold">{tabs.find(([key]) => key === tab)?.[1]}</h2>
      <div key={tab}>
        {tab === "personal" ? <Personal profile={data} />
          : tab === "employment" ? <Employment profile={data} />
          : tab === "policy" ? <Policy profile={data} />
          : tab === "leave" ? <LeaveTab employeeId={data.id} />
          : <RecordTab employeeId={data.id} kind={tab} />}
      </div>
    </div>
  );
}
