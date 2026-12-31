"use client";
import { Copy, MapPin, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal, type FieldDef } from "@/components/form";
import { DataTable, Modal, Pending, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { CheckList, Status, Tabs, useRemove } from "../components";
import { display, employeeChoices, fieldDefs, title, useCan, useHr, useMeta, useOptions, type FieldSpec } from "../lib";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
interface Day { working: boolean; start: string; end: string; breakMinutes: number | string }
interface WorkPolicy { id: string; name: string; type: "FIXED" | "FLEXIBLE"; lateMarkMinutes: number; active: boolean; days: Day[]; employees: number }
type Row = { id: string } & Record<string, unknown>;

const Actions = ({ onEdit, onDelete, onDuplicate }: { onEdit: () => void; onDelete: () => void; onDuplicate?: () => void }) => (
  <div className="flex gap-1">
    <button className="btn" aria-label="Edit" onClick={onEdit}><Pencil size={14} /></button>
    {onDuplicate && <button className="btn" aria-label="Duplicate" title="Duplicate" onClick={onDuplicate}><Copy size={14} /></button>}
    <button className="btn btn-danger" aria-label="Delete" onClick={onDelete}><Trash2 size={14} /></button>
  </div>
);

const copyName = (name: string) => `${name.slice(0, 73)} (copy)`;

const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={onClick}><Plus size={15} />{label}</button></div>
);

/** `from` fills a new policy with another's days. */
function WorkPolicyForm({ policy, from, onClose }: { policy: WorkPolicy | null; from?: WorkPolicy; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const start = policy ?? from;
  const [name, setName] = useState(from ? copyName(from.name) : (policy?.name ?? ""));
  const [type, setType] = useState(start?.type ?? "FIXED");
  const [late, setLate] = useState(String(start?.lateMarkMinutes ?? 0));
  const [active, setActive] = useState(start?.active ?? true);
  const [days, setDays] = useState<Day[]>(start?.days ?? DAYS.map((_, i) => ({ working: i < 5, start: "09:00", end: "18:00", breakMinutes: 60 })));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const change = (i: number, next: Partial<Day>) => setDays((d) => d.map((day, x) => (x === i ? { ...day, ...next } : day)));
  const submit = async () => {
    setTried(true);
    if (!name.trim() || days.some((d) => !d.start || !d.end)) return;
    setBusy(true);
    const body = { name, type, lateMarkMinutes: late || 0, active, days: days.map((d) => ({ ...d, breakMinutes: d.breakMinutes || 0 })) };
    if (await act(policy ? `${api}/work-policies/${policy.id}` : `${api}/work-policies`, policy ? "PUT" : "POST", body, "Saved.")) onClose();
    else setBusy(false);
  };
  return (
    <Modal title={policy ? "Edit Work Policy" : "Add Work Policy"} onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Policy Name *</span><input className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />{tried && !name.trim() && <span className="error">Required.</span>}</label>
        <label><span className="label">Type *</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as WorkPolicy["type"])}><option value="FIXED">Fixed hours</option><option value="FLEXIBLE">Flexible hours</option></select>
        </label>
        <label><span className="label">Late Mark After (minutes)</span><input className="input" type="number" min={0} max={720} value={late} disabled={type !== "FIXED"} onChange={(e) => setLate(e.target.value)} /></label>
        <label className="flex items-center gap-2 sm:col-span-3"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Active</label>
        <div className="overflow-x-auto sm:col-span-3">
          <table className="table">
            <thead><tr><th>Day</th><th>Working</th><th>Start</th><th>End</th><th>Break (minutes)</th></tr></thead>
            <tbody>
              {days.map((d, i) => (
                <tr key={DAYS[i]}>
                  <td>{DAYS[i]}</td>
                  <td><input type="checkbox" aria-label={`${DAYS[i]} is a working day`} checked={d.working} onChange={(e) => change(i, { working: e.target.checked })} /></td>
                  <td><input className="input w-32!" type="time" aria-label={`${DAYS[i]} start`} value={d.start} disabled={!d.working} onChange={(e) => change(i, { start: e.target.value })} /></td>
                  <td><input className="input w-32!" type="time" aria-label={`${DAYS[i]} end`} value={d.end} disabled={!d.working} onChange={(e) => change(i, { end: e.target.value })} /></td>
                  <td><input className="input w-24!" type="number" min={0} max={720} aria-label={`${DAYS[i]} break`} value={d.breakMinutes} disabled={!d.working} onChange={(e) => change(i, { breakMinutes: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted text-xs sm:col-span-3">Late arrivals are marked only for fixed-hours policies, on the first shift of a day. A day’s break is taken off its total once the day is longer than the break; the timesheet shows both.</p>
        <div className="flex justify-end gap-2 sm:col-span-3">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

export function WorkPolicies() {
  const { api } = useHr();
  const can = useCan();
  const remove = useRemove();
  const list = useGet<WorkPolicy[]>(`${api}/work-policies`);
  const [editing, setEditing] = useState<WorkPolicy | "new" | null>(null);
  const [copying, setCopying] = useState<WorkPolicy | null>(null);
  const [assigning, setAssigning] = useState(false);
  const manage = can("settings.manage");
  return (
    <>
      {manage && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          {can("employees.edit") && !!list.data?.length && <button className="btn" onClick={() => setAssigning(true)}><Users size={15} />Assign Work Policy</button>}
          <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add Policy</button>
        </div>
      )}
      <DataTable controls source={list} empty="No work policies. Add one, then assign it on an employee's Policy tab." columns={[
        { head: "Policy", cell: (r) => r.name },
        { head: "Type", cell: (r) => title(r.type) },
        { head: "Working Days", cell: (r) => r.days.map((d, i) => (d.working ? DAYS[i]!.slice(0, 3) : null)).filter(Boolean).join(", ") || "—" },
        { head: "Late After", num: true, cell: (r) => (r.type === "FIXED" ? `${r.lateMarkMinutes} min` : "—") },
        { head: "Employees", num: true, cell: (r) => r.employees },
        { head: "Status", cell: (r) => <Status value={r.active ? "Active" : "Inactive"} /> },
        { head: "Action", cell: (r) => manage && <Actions onEdit={() => setEditing(r)} onDuplicate={() => setCopying(r)} onDelete={() => remove(`${api}/work-policies/${r.id}`, "work policy")} /> },
      ]} />
      {editing && <WorkPolicyForm policy={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {copying && <WorkPolicyForm policy={null} from={copying} onClose={() => setCopying(null)} />}
      {assigning && <AssignWorkPolicy policies={list.data ?? []} onClose={() => setAssigning(false)} />}
    </>
  );
}

/** Puts the ticked employees on one policy. Those left unticked keep theirs. */
function AssignWorkPolicy({ policies, onClose }: { policies: WorkPolicy[]; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const list = useGet<{ id: string; code: string; name: string; workPolicyId: string | null }[]>(`${api}/work-policies/assignments`);
  const [policyId, setPolicy] = useState(policies[0]?.id ?? "");
  const [employeeIds, setEmployees] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const current = (id: string | null) => policies.find((p) => p.id === id)?.name ?? "no policy";
  return (
    <Modal title="Assign Work Policy" onClose={onClose}>
      <div className="space-y-3">
        <label className="block"><span className="label">Work Policy</span>
          <select className="input" value={policyId} onChange={(e) => setPolicy(e.target.value)}>{policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        {list.error ? <p className="error">{list.error.message}</p> : (
          <CheckList label="Employees" value={employeeIds} onChange={setEmployees}
            options={(list.data ?? []).map((e) => ({ value: e.id, label: `${e.name} (${e.code}), now on ${current(e.workPolicyId)}` }))} />
        )}
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !employeeIds.length || !policyId} onClick={async () => {
            setBusy(true);
            if (await act(`${api}/work-policies/${policyId}/employees`, "POST", { employeeIds }, "Policy assigned.")) onClose();
            else setBusy(false);
          }}>{busy ? "Saving…" : "Assign"}</button>
        </div>
      </div>
    </Modal>
  );
}

/** A settings table whose form comes from the server's field list. */
function ResourceTable({ path, name, specs, columns, defaults, empty, extraFields, duplicate, Editor = FormModal }: {
  path: string; name: string; specs: FieldSpec[]; columns: string[]; defaults?: Record<string, unknown>; empty: string; extraFields?: (defs: FieldDef[]) => FieldDef[];
  /** Offers a new record filled in from an existing one. */
  duplicate?: boolean;
  /** A form with more than the field list. */
  Editor?: (props: ComponentProps<typeof FormModal>) => ReactNode;
}) {
  const { api } = useHr();
  const can = useCan();
  const remove = useRemove();
  const options = useOptions();
  const list = useGet<Row[]>(`${api}/${path}`);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [copying, setCopying] = useState<Row | null>(null);
  const manage = can("settings.manage");
  const cells: Column<Row>[] = columns.map((key) => {
    const spec = specs.find((s) => s.name === key)!;
    return { head: spec.label, num: spec.type === "decimal", cell: (r) => display(spec, r[key], options.data) };
  });
  const defs = fieldDefs(specs, options.data);
  return (
    <>
      {manage && <AddButton label={`Add ${name}`} onClick={() => setEditing("new")} />}
      <DataTable controls source={list} empty={empty} search={(r) => String(r.name)} columns={[
        ...cells,
        { head: "Action", cell: (r) => manage && <Actions onEdit={() => setEditing(r)} onDuplicate={duplicate ? () => setCopying(r) : undefined} onDelete={() => remove(`${api}/${path}/${r.id}`, name.toLowerCase())} /> },
      ]} />
      {editing && (
        <Editor title={editing === "new" ? `Add ${name}` : `Edit ${name}`} path={editing === "new" ? `${api}/${path}` : `${api}/${path}/${editing.id}`}
          method={editing === "new" ? "POST" : "PUT"} defaults={editing === "new" ? defaults : editing} onClose={() => setEditing(null)}
          fields={extraFields ? extraFields(defs) : defs} />
      )}
      {copying && (
        // No saved draft, which would replace what was copied.
        <Editor title={`Add ${name}`} path={`${api}/${path}`} method="POST" noDraft onClose={() => setCopying(null)}
          defaults={{ ...copying, name: copyName(String(copying.name)) }} fields={extraFields ? extraFields(defs) : defs} />
      )}
    </>
  );
}

type ServiceYear = { allowance: string; carryForward?: string; negativeCarryForward?: string };
const YEAR_FIELDS = [["allowance", "Allowance"], ["carryForward", "Max carried forward"], ["negativeCarryForward", "Max shortfall carried"]] as const;

/** A leave policy, with a row per year of service when it is progressive. */
function LeavePolicyForm(props: ComponentProps<typeof FormModal>) {
  const [years, setYears] = useState<ServiceYear[]>((props.defaults?.years as ServiceYear[] | undefined) ?? [{ allowance: "" }]);
  const change = (i: number, key: keyof ServiceYear, value: string) => setYears((rows) => rows.map((r, x) => (x === i ? { ...r, [key]: value } : r)));
  return (
    <FormModal {...props} extra={(values) => (values.progressive ? { years: years.filter((y) => y.allowance.trim()) } : {})}>
      <details className="rounded-lg border p-3 sm:col-span-2" style={{ borderColor: "var(--line)" }} open={!!props.defaults?.progressive}>
        <summary className="label cursor-pointer">Service years (used when Is Progressive Policy is ticked)</summary>
        <p className="muted mb-2 text-xs">Year 1 is the first year of service, judged at the start of each leave period. The last row also covers later years. An empty cap means no cap.</p>
        <table className="table">
          <thead><tr><th>Year</th>{YEAR_FIELDS.map(([, label]) => <th key={label}>{label}</th>)}<th /></tr></thead>
          <tbody>
            {years.map((row, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                {YEAR_FIELDS.map(([key, label]) => (
                  <td key={key}><input className="input w-24!" inputMode="decimal" aria-label={`${label}, year ${i + 1}`} value={row[key] ?? ""} onChange={(e) => change(i, key, e.target.value)} /></td>
                ))}
                <td>{years.length > 1 && i === years.length - 1 && (
                  <button type="button" className="btn btn-danger" aria-label={`Remove year ${i + 1}`} onClick={() => setYears(years.slice(0, -1))}><Trash2 size={14} /></button>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {years.length < 10 && <button type="button" className="btn mt-2" onClick={() => setYears([...years, { allowance: "" }])}><Plus size={14} />Add year</button>}
      </details>
    </FormModal>
  );
}

/** Each rule's details are asked only when the rule is on. */
const shownWhen: Record<string, (v: Record<string, unknown>) => boolean> = {
  prorationBasis: (v) => !!v.prorated,
  prorationRounding: (v) => !!v.prorated,
  prorationDecimals: (v) => !!v.prorated && v.prorationRounding === "Decimals",
  carryForwardLimit: (v) => !!v.carryForward && !v.progressive,
  negativeCarryForwardLimit: (v) => !!v.carryForwardNegative && !v.progressive,
  carryForwardExpiryMonths: (v) => !!v.carryForward,
  lifetimeCount: (v) => !!v.lifetimeLimit,
  lifetimeUnit: (v) => !!v.lifetimeLimit,
  repeatWaitBasis: (v) => !!v.repeatWaitMonths,
  limitScope: (v) => !!v.lifetimeLimit || !!v.repeatWaitMonths,
  limitGroup: (v) => v.limitScope === "Group",
};

export function LeavePolicies() {
  const meta = useMeta();
  if (!meta.data) return null;
  const specs = [...meta.data.fields["leave-policies"]!, ...meta.data.fields.leaveRules!];
  return (
    <>
      <p className="muted mb-3">
        Proration follows the calculator observed in FastHR. Progressive years, carry forward and lifetime limits are this system&apos;s own rules, so check them against your company&apos;s.
      </p>
      <ResourceTable path="leave-policies" name="Leave Policy" specs={specs} columns={["name", "category", "policyCode", "allowance", "countBasis", "active"]}
        defaults={{ active: true, countBasis: "WORKING" }} empty="No leave policies. Add one, then assign it on an employee's Policy tab."
        extraFields={(defs) => defs.map((d) => ({ ...d, show: shownWhen[d.name] }))} Editor={LeavePolicyForm} duplicate />
    </>
  );
}

export function Holidays() {
  const meta = useMeta();
  if (!meta.data) return null;
  return <ResourceTable path="holidays" name="Public Holiday" specs={meta.data.fields.holidays!} columns={["name", "calendarId", "fromDate", "toDate"]} empty="No public holidays yet." />;
}

/** A location, who clocks in there, and a way to take its position from this device. */
function LocationForm(props: ComponentProps<typeof FormModal>) {
  const options = useOptions();
  const [employeeIds, setEmployees] = useState<string[]>((props.defaults?.employeeIds as string[] | undefined) ?? []);
  const [locating, setLocating] = useState("");
  // Someone since deleted is left out, so they do not stop the location being saved.
  const known = employeeChoices(options.data, true);
  const chosen = employeeIds.filter((id) => !options.data || options.data.employees.some((e) => e.id === id));
  return (
    <FormModal {...props} extra={() => ({ employeeIds: chosen })}>
      {(set: (field: string, value: string) => void) => (
        <div className="space-y-3 sm:col-span-2">
          <div>
            <button type="button" className="btn" onClick={() => {
              if (!navigator.geolocation) return setLocating("This browser cannot share a location.");
              setLocating("Finding your location…");
              navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                  set("latitude", coords.latitude.toFixed(6));
                  set("longitude", coords.longitude.toFixed(6));
                  setLocating(`Filled in, accurate to about ${Math.round(coords.accuracy)} m.`);
                },
                () => setLocating("Your location could not be read. Type the coordinates instead."),
                { enableHighAccuracy: true, timeout: 15_000 },
              );
            }}><MapPin size={14} />Use my current location</button>
            {locating && <p className="muted mt-1 text-xs" role="status">{locating}</p>}
          </div>
          <CheckList label="Employees who clock in here" options={known} value={chosen} onChange={setEmployees} />
          <p className="muted text-xs">Select nobody and the location is for everyone.</p>
        </div>
      )}
    </FormModal>
  );
}

export function Locations() {
  const meta = useMeta();
  if (!meta.data) return null;
  return (
    <>
      <p className="muted mb-3">Used when employees clock themselves in and out in the Onsite and Flexible Check-out modes. The position is what their device reports, so it deters rather than proves.</p>
      <ResourceTable path="locations" name="Location" specs={meta.data.fields.locations!} columns={["name", "radius", "latitude", "longitude"]} empty="No attendance locations yet." Editor={LocationForm} />
    </>
  );
}

export function ExpenseTypes() {
  const meta = useMeta();
  const [tab, setTab] = useState<"types" | "tags">("types");
  if (!meta.data) return null;
  return (
    <>
      <Tabs tabs={[["types", "Expense Types"], ["tags", "Expense Tags"]]} value={tab} onChange={setTab} />
      {tab === "types"
        ? <ResourceTable key="types" path="expense-types" name="Expense Type" specs={meta.data.fields["expense-types"]!} columns={["name", "description", "active"]} defaults={{ active: true }} empty="No expense types yet." />
        : <ResourceTable key="tags" path="expense-tags" name="Expense Tag" specs={meta.data.fields["expense-tags"]!} columns={["typeId", "name", "detail"]} empty="No expense tags yet." />}
    </>
  );
}

interface Period { id: string; startDate: string; endDate: string; status: string }

interface CarryPlan {
  next: { startDate: string; endDate: string } | null;
  earlierUnfinished: boolean;
  rows: { id: string; code: string; employee: string; category: string; closing: string; carried: string; expiresOn: string | null }[];
}

function FinishPeriod({ period, onClose }: { period: Period; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const plan = useGet<CarryPlan>(`${api}/leave-periods/${period.id}/carry-forward`, true, { fresh: true });
  const [holidays, setHolidays] = useState(false);
  const [adjustments, setAdjustments] = useState(false);
  const [carry, setCarry] = useState(false);
  const rows = plan.data?.rows ?? [];
  const blocked = !plan.data || (rows.length > 0 && (!plan.data.next || plan.data.earlierUnfinished));
  return (
    <Modal title="Finish Leave Period" onClose={onClose} wide>
      <div className="space-y-3">
        <p>Finishing {period.startDate} to {period.endDate} cannot be undone.</p>
        {!plan.data ? <Pending error={plan.error} /> : !rows.length ? <p className="muted">No days are due to be carried forward.</p> : (
          <>
            <p>These days will be posted into {plan.data.next ? `the period starting ${plan.data.next.startDate}` : "the next period"}.</p>
            <p className="draft-notice">Carry forward could not be checked in FastHR. This system moves unused days up to the policy’s cap, and shortfalls down to the shortfall cap. Check the figures before confirming.</p>
            <DataTable source={{ data: rows, error: null, isLoading: false }} empty="" columns={[
              { head: "Employee", cell: (r) => `${r.employee} (${r.code})` }, { head: "Leave Type", cell: (r) => title(r.category) },
              { head: "Closing", num: true, cell: (r) => r.closing }, { head: "Carried", num: true, cell: (r) => r.carried }, { head: "Lapses After", cell: (r) => r.expiresOn ?? "—" },
            ]} />
            {!plan.data.next && <p className="error" role="alert">Add the next leave period first, so these days have somewhere to go.</p>}
            {plan.data.earlierUnfinished && <p className="error" role="alert">Finish the earlier leave period first.</p>}
            <label className="flex items-center gap-2"><input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} />These carried days are right.</label>
          </>
        )}
        <label className="flex items-center gap-2"><input type="checkbox" checked={holidays} onChange={(e) => setHolidays(e.target.checked)} />All public holidays are posted.</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={adjustments} onChange={(e) => setAdjustments(e.target.checked)} />All leave adjustments are posted.</label>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-danger" disabled={blocked || !holidays || !adjustments || (rows.length > 0 && !carry)} onClick={async () => {
            const body = { holidaysPosted: true, adjustmentsPosted: true, carryForwardConfirmed: rows.length > 0 };
            if (await act(`${api}/leave-periods/${period.id}/finish`, "POST", body, "Period finished.")) onClose();
          }}>Finish period</button>
        </div>
      </div>
    </Modal>
  );
}

export function LeavePeriods() {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const remove = useRemove();
  const list = useGet<Period[]>(`${api}/leave-periods`);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState<Period | null>(null);
  const manage = can("settings.manage");
  const activate = (p: Period) => askConfirm({
    title: "Set current period", message: `Make ${p.startDate} to ${p.endDate} the current leave period?`, label: "Activate", danger: false,
    run: () => act(`${api}/leave-periods/${p.id}/activate`, "POST", undefined, "Activated."),
  });
  return (
    <>
      {manage && <AddButton label="Add Period" onClick={() => setAdding(true)} />}
      <DataTable controls source={list} empty="No leave periods." columns={[
        { head: "Start Date", cell: (r) => r.startDate },
        { head: "End Date", cell: (r) => r.endDate },
        { head: "Status", cell: (r) => <Status value={r.status === "ACTIVE" ? "Active" : title(r.status)} /> },
        { head: "Action", cell: (r) => manage && r.status !== "FINISHED" && (
          <div className="flex gap-1">
            {r.status === "OPEN" && <button className="btn" onClick={() => activate(r)}>Set current</button>}
            <button className="btn" onClick={() => setFinishing(r)}>Finish</button>
            {r.status === "OPEN" && <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/leave-periods/${r.id}`, "leave period")}><Trash2 size={14} /></button>}
          </div>
        ) },
      ]} />
      {adding && (
        <FormModal title="Add Leave Period" path={`${api}/leave-periods`} onClose={() => setAdding(false)}
          fields={[{ name: "startDate", label: "Start Date (the period runs for one year)", type: "date", required: true, wide: true }]} />
      )}
      {finishing && <FinishPeriod period={finishing} onClose={() => setFinishing(null)} />}
    </>
  );
}
