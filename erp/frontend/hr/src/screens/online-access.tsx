"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { askConfirm } from "@/components/confirm";
import { Modal, Pending } from "@/components/ui";
import { api as call } from "@/lib/api";
import { errorText, invalidateAfter, useAct, useGet } from "@/lib/query";
import { serverErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { CheckList } from "../components";
import { choices, employeeChoices, useHr, useMeta, useOptions } from "../lib";

export type Dashboard = "HR" | "MANAGER" | "EMPLOYEE";
export const DASHBOARD_NAMES: Record<Dashboard, string> = { HR: "HR", MANAGER: "Manager", EMPLOYEE: "Employee" };
export interface Role { id: string; name: string; dashboard: Dashboard; permissions: string[]; users: number }
export type Grant = { dashboard: Dashboard; roleId?: string };
interface Scope { employeeIds: string[]; teamIds: string[]; groupIds: string[] }
interface Access {
  email: string | null;
  linked: { userId: string; name: string; email: string; isOwner: boolean; access: Grant[] } | null;
  invitation: { id: string; email: string; access: Grant[]; sentAt: string; expiresAt: string; expired: boolean } | null;
  scope: Scope;
}

export const when = (value: string) => new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** Runs a change that answers with whether its email went out, and says so truthfully. */
export function useDeliver() {
  const client = useQueryClient();
  return async (path: string, method: string, body: unknown, done: string) => {
    const result = await call<{ status?: "INVITED" | "GRANTED"; emailSent: boolean }>(path, method, body);
    const message = result.status === "GRANTED" ? "Access given." : done;
    if (result.emailSent) toast.success(message);
    else toast.warning(result.status === "GRANTED" ? "Access given, but the email could not be sent." : "Saved, but the email could not be sent. Use Resend.");
    await invalidateAfter(client, path);
  };
}

/** Which dashboards, and which HR role. Only the owner may give or take away HR access. */
export function DashboardPicker({ value, onChange, roles, owner, allowed = ["EMPLOYEE", "MANAGER", "HR"], error }: {
  value: Grant[]; onChange: (grants: Grant[]) => void; roles: Role[]; owner: boolean; allowed?: Dashboard[]; error?: string;
}) {
  const hrRoles = roles.filter((r) => r.dashboard === "HR");
  const hints: Record<Dashboard, string> = {
    EMPLOYEE: "Their own leave, attendance, expenses and claims.",
    MANAGER: "Their team's leave, attendance, time and claims.",
    HR: owner ? "Company HR, with the permissions of the chosen role." : "Only the owner can give or remove HR access.",
  };
  const chosen = (d: Dashboard) => value.find((g) => g.dashboard === d);
  return (
    <fieldset>
      <legend className="label">Dashboard access *</legend>
      <div className="space-y-2">
        {allowed.map((d) => (
          <div key={d}>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={!!chosen(d)} disabled={d === "HR" && !owner}
                onChange={(e) => onChange(e.target.checked ? [...value, { dashboard: d }] : value.filter((g) => g.dashboard !== d))} />
              <span><span className="font-semibold">{DASHBOARD_NAMES[d]}</span><span className="muted block text-xs">{hints[d]}</span></span>
            </label>
            {d === "HR" && chosen("HR") && (
              <label className="mt-1 ml-6 block"><span className="label">HR role *</span>
                <select className="input" value={chosen("HR")!.roleId ?? ""} disabled={!owner}
                  onChange={(e) => onChange(value.map((g) => (g.dashboard === "HR" ? { dashboard: "HR", roleId: e.target.value || undefined } : g)))}>
                  <option value="">Select…</option>
                  {hrRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
            )}
          </div>
        ))}
      </div>
      <p className="muted mt-1 text-xs">Manager and Employee screens are not built yet. The access is recorded and enforced now.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}

function ScopePicker({ value, onChange, self }: { value: Scope; onChange: (scope: Scope) => void; self: string }) {
  const options = useOptions();
  if (!options.data) return <Pending error={options.error} />;
  return (
    <div className="space-y-2">
      <p className="muted text-xs">Employees who have this person as leave or expense approver are in the team already. Add others here.</p>
      <CheckList label="Employees" options={employeeChoices(options.data, true).filter((e) => e.value !== self)} value={value.employeeIds}
        onChange={(employeeIds) => onChange({ ...value, employeeIds })} />
      <CheckList label="Teams" options={choices(options.data.lists.team)} value={value.teamIds} onChange={(teamIds) => onChange({ ...value, teamIds })} />
      <CheckList label="Groups" options={choices(options.data.lists.group)} value={value.groupIds} onChange={(groupIds) => onChange({ ...value, groupIds })} />
    </div>
  );
}

function AccessForm({ access, roles, employeeId, onClose }: { access: Access; roles: Role[]; employeeId: string; onClose: () => void }) {
  const { api } = useHr();
  const owner = !!useMeta().data?.owner;
  const act = useAct();
  const client = useQueryClient();
  const deliver = useDeliver();
  const { linked, invitation } = access;
  const [email, setEmail] = useState(linked?.email ?? invitation?.email ?? access.email ?? "");
  const [grants, setGrants] = useState<Grant[]>(linked?.access.length ? linked.access : (invitation?.access ?? [{ dashboard: "EMPLOYEE" }]));
  const [scope, setScope] = useState(access.scope);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const manages = grants.some((g) => g.dashboard === "MANAGER");
  // The owner's own record has every permission; only the team can be chosen.
  const ownerRecord = !!linked?.isOwner;
  const locked = !owner && !!linked?.access.some((g) => g.dashboard === "HR");

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailure("");
    setErrors({});
    try {
      await work();
      onClose();
    } catch (e) {
      const fields = serverErrors(e);
      setErrors(fields);
      if (!fields.email && !fields.access) setFailure(errorText(e));
      setBusy(false);
    }
  };

  const save = () => {
    const invalid = !linked && problem({ type: "email", required: true }, email);
    if (invalid) return setErrors({ email: invalid });
    if (!ownerRecord && !grants.length) return setErrors({ access: "Choose at least one dashboard." });
    if (grants.some((g) => g.dashboard === "HR" && !g.roleId)) return setErrors({ access: "Choose the HR role." });
    void run(async () => {
      if (!linked) {
        await deliver(`${api}/invitations`, "POST", { email, employeeId, access: grants, ...(manages ? { scope } : {}) }, `Invitation sent to ${email}.`);
        return;
      }
      if (!ownerRecord) await call(`${api}/users/${linked.userId}/access`, "PUT", { access: grants });
      if (ownerRecord || manages) await call(`${api}/employees/${employeeId}/manager-scope`, "PUT", scope);
      toast.success("Access updated.");
      await invalidateAfter(client, `${api}/users`);
    });
  };

  return (
    <div className="space-y-4">
      {linked && (
        <p className="card p-3 text-[13px]">
          <span className="font-semibold">{linked.name}</span> signs in as {linked.email}.
          {ownerRecord ? " This is the owner, who has every permission." : ""}
        </p>
      )}
      {!linked && invitation && (
        <div className="card space-y-2 p-3 text-[13px]">
          <p>
            {invitation.expired ? "An invitation to " : "Waiting for "}<span className="font-semibold">{invitation.email}</span>
            {invitation.expired ? ` expired on ${when(invitation.expiresAt)}.` : ` to accept. Sent ${when(invitation.sentAt)}, expires ${when(invitation.expiresAt)}.`}
          </p>
          <div className="flex gap-2">
            <button className="btn" disabled={busy} onClick={() => run(() => deliver(`${api}/invitations/${invitation.id}/resend`, "POST", {}, "Invitation sent again."))}>Resend</button>
            <button className="btn btn-danger" disabled={busy} onClick={() => askConfirm({
              title: "Revoke invitation", message: `The link sent to ${invitation.email} will stop working.`, label: "Revoke",
              run: () => act(`${api}/invitations/${invitation.id}`, "DELETE", undefined, "Invitation revoked."),
            })}>Revoke</button>
          </div>
        </div>
      )}
      {!linked && (
        <label className="block"><span className="label">Email *</span>
          <input className="input" type="email" autoComplete="off" value={email} aria-invalid={!!errors.email} onChange={(e) => setEmail(e.target.value)} />
          {errors.email ? <span className="error" role="alert">{errors.email}</span>
            : <span className="muted text-xs">They receive a link to set their own password. No password is emailed.</span>}
        </label>
      )}
      {!ownerRecord && <DashboardPicker value={grants} onChange={setGrants} roles={roles} owner={owner} error={errors.access} />}
      {(ownerRecord || manages) && <ScopePicker value={scope} onChange={setScope} self={employeeId} />}
      {locked && <p className="muted text-xs">This person has HR access, so only the owner can change or remove it.</p>}
      {failure && <p className="error" role="alert">{failure}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {linked && !(ownerRecord && !owner) && !locked && (
          <button className="btn btn-danger mr-auto" disabled={busy} onClick={() => askConfirm({
            title: "Remove online access",
            message: `${linked.name} will no longer be able to open this company. The employee record and their history stay.`,
            label: "Remove access",
            run: async () => {
              const done = await act(`${api}/users/${linked.userId}/access`, "DELETE", undefined, "Access removed.");
              if (done) onClose();
              return done;
            },
          })}>Remove access</button>
        )}
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || locked} onClick={save}>
          {busy ? "Please wait…" : linked ? "Save" : invitation ? "Send new invitation" : "Confirm and send invitation"}
        </button>
      </div>
    </div>
  );
}

/** Online Access of one employee: invite, resend, revoke, change or remove. */
export function OnlineAccess({ employeeId, name, onClose }: { employeeId: string; name: string; onClose: () => void }) {
  const { api } = useHr();
  const access = useGet<Access>(`${api}/employees/${employeeId}/access`, true, { fresh: true });
  const roles = useGet<Role[]>(`${api}/roles`);
  return (
    <Modal title={`Online Access — ${name}`} onClose={onClose}>
      {!access.data || !roles.data ? <Pending error={access.error ?? roles.error} />
        // Redrawn when the invitation or the link changes, so the form starts from what is saved.
        : <AccessForm key={`${access.data.linked?.userId}-${access.data.invitation?.id}`} access={access.data} roles={roles.data} employeeId={employeeId} onClose={onClose} />}
    </Modal>
  );
}
