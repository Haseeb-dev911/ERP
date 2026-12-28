import type { FieldValues, UseFieldArrayReturn, UseFormRegister } from "react-hook-form";
import { Box, controlProps, FieldError } from "@/components/field";
import { problem } from "@/lib/validation";
import type { Component } from "../lib";
import { blankLine, isBlank, type Line } from "./fields";

/** Row rules. A blank row passes; it is dropped when saving. */
const line = (i: number, check: (row: Line, all: Line[]) => string | undefined) => ({
  validate: (_: unknown, values: FieldValues) => {
    const all = values.components as Line[];
    return (all[i] && !isBlank(all[i]) && check(all[i], all)) || true;
  },
});
const lineRules = (i: number) => ({
  componentId: line(i, (row, all) =>
    !row.componentId ? "Select a component." : all.findIndex((x) => x.componentId === row.componentId) !== i ? "Each component can be added once." : undefined),
  unit: line(i, (row) => problem({ type: "decimal", required: true }, row.unit)),
  rate: line(i, (row) => problem({ type: "decimal", required: true }, row.rate)),
});

export type LineErrors = Record<string, { message?: string }> & { root?: { message?: string } };

export function SalaryRows({ rows, register, errors, components }: {
  rows: UseFieldArrayReturn<FieldValues, "components">; register: UseFormRegister<FieldValues>; errors?: LineErrors; components: Component[];
}) {
  return (
    <>
      <p className="muted">Monthly amounts in rupees. Each line is unit × rate; Basic Salary is required.</p>
      {rows.fields.map((row, n) => {
        const id = (field: string) => `components.${n}.${field}`;
        const bad = (field: string) => errors?.[n] && (errors[n] as unknown as Record<string, { message?: string }>)[field]?.message;
        const rules = lineRules(n);
        return (
          <div key={row.id} className="grid items-start gap-2 sm:grid-cols-[1fr_6rem_10rem_auto]">
            <Box id={id("componentId")} label="Component" required error={bad("componentId")}>
              <select className="input" {...register(`components.${n}.componentId`, rules.componentId)} {...controlProps(id("componentId"), bad("componentId"), true)}>
                <option value="">Select…</option>
                {components.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind.toLowerCase()})</option>)}
              </select>
            </Box>
            <Box id={id("unit")} label="Unit" required error={bad("unit")}>
              <input className="input" inputMode="decimal" {...register(`components.${n}.unit`, rules.unit)} {...controlProps(id("unit"), bad("unit"), true)} />
            </Box>
            <Box id={id("rate")} label="Rate (PKR)" required error={bad("rate")}>
              <input className="input" inputMode="decimal" {...register(`components.${n}.rate`, rules.rate)} {...controlProps(id("rate"), bad("rate"), true)} />
            </Box>
            <button type="button" className="btn btn-danger sm:mt-[1.45rem]" disabled={rows.fields.length === 1} onClick={() => rows.remove(n)}>Remove</button>
          </div>
        );
      })}
      <FieldError id="components" error={errors?.root?.message} />
      <button type="button" className="btn" onClick={() => rows.append(blankLine(), { shouldFocus: false })}>Add another component</button>
    </>
  );
}
