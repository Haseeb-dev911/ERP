"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Modal } from "@/components/ui";
import { api as call } from "@/lib/api";
import { errorText, invalidateAfter } from "@/lib/query";
import { title, useHr, useOptions } from "../lib";

interface Result {
  policy: string; previousPolicy: string | null; basis: string; rounding: string; allowance: string; newAllowance: string;
  adjustment: string; balanceBefore: string; balanceAfter: string; posted: string | null;
}

const TYPES = [["JOINING", "Joining", "Joining date"], ["TERMINATION", "Termination", "Last working date"], ["SWAP", "Swap of policy", "Date of the change"]] as const;

/** Calculate shows what an adjustment would be. Nothing is recorded until Post is pressed. */
export function AdjustmentCalculator({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const { api } = useHr();
  const client = useQueryClient();
  const options = useOptions();
  const [input, setInput] = useState({ type: "JOINING", category: "ANNUAL", date: "", oldPolicyId: "", reason: "" });
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const swap = input.type === "SWAP";
  // Any change makes the figures on screen stale.
  const set = (key: keyof typeof input, value: string) => {
    setInput((v) => ({ ...v, [key]: value, ...(key === "category" ? { oldPolicyId: "" } : {}) }));
    if (key !== "reason") setResult(null);
    setError("");
  };
  const body = () => ({ type: input.type, category: input.category, date: input.date, oldPolicyId: swap ? input.oldPolicyId : "", reason: input.reason });
  const base = `${api}/employees/${employeeId}/adjustments`;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };
  const calculate = () => {
    if (!input.date) return setError("Enter the date.");
    if (swap && !input.oldPolicyId) return setError("Select the policy the employee had before.");
    void run(async () => setResult(await call<Result>(`${base}/calculate`, "POST", body())));
  };
  const post = () => run(async () => {
    await call(`${base}/post`, "POST", { ...body(), adjustment: result!.adjustment });
    toast.success("Adjustment posted.");
    await invalidateAfter(client, base);
    onClose();
  });
  const nothing = !!result && Number(result.adjustment) === 0 && result.posted === null;

  return (
    <Modal title="Calculate Leave Adjustment" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Calculation *</span>
            <select className="input" value={input.type} onChange={(e) => set("type", e.target.value)}>{TYPES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
          </label>
          <label><span className="label">Leave type *</span>
            <select className="input" value={input.category} onChange={(e) => set("category", e.target.value)}>
              {["ANNUAL", "CASUAL", "SICK"].map((v) => <option key={v} value={v}>{title(v)}</option>)}
            </select>
          </label>
          <label><span className="label">{TYPES.find(([v]) => v === input.type)![2]} *</span>
            <input className="input" type="date" value={input.date} onChange={(e) => set("date", e.target.value)} />
          </label>
          {swap && (
            <label><span className="label">Previous policy *</span>
              <select className="input" value={input.oldPolicyId} onChange={(e) => set("oldPolicyId", e.target.value)}>
                <option value="">Select…</option>
                {options.data?.leavePolicies.filter((p) => p.category === input.category).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
        </div>
        {swap && <p className="muted text-xs">Change the policy on the Policy tab first; this works out the difference for the year.</p>}
        {result && (
          <div className="card p-3">
            <p className="muted text-xs">{result.policy}{result.previousPolicy ? ` (was ${result.previousPolicy})` : ""} · {result.basis}, {result.rounding}</p>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 tabular-nums">
              <dt>Allowance now</dt><dd className="text-right">{result.allowance}</dd>
              <dt>New allowance</dt><dd className="text-right">{result.newAllowance}</dd>
              <dt className="font-bold">Adjustment</dt><dd className="text-right font-bold">{result.adjustment}</dd>
              <dt>Available now</dt><dd className="text-right">{result.balanceBefore}</dd>
              <dt>Balance after</dt><dd className="text-right">{result.balanceAfter}</dd>
            </dl>
            {result.posted !== null && <p className="muted mt-2 text-xs">Posting replaces the adjustment of {result.posted} posted before.</p>}
            {nothing && <p className="muted mt-2 text-xs">The allowance is already right, so there is nothing to post.</p>}
          </div>
        )}
        {result && !nothing && (
          <label className="block"><span className="label">Reason</span><textarea className="input" rows={2} maxLength={300} value={input.reason} onChange={(e) => set("reason", e.target.value)} /></label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy} onClick={calculate}>Calculate</button>
          <button className="btn btn-primary" disabled={busy || !result || nothing} onClick={post}>Post Adjustment</button>
        </div>
      </div>
    </Modal>
  );
}
