import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import { controllers } from "./organisation.controller";
import type { Kind } from "./organisation.repository";

function build(kind: Kind) {
  const c = controllers(kind);
  const r = Router({ mergeParams: true });
  // Forms that only pick a department or designation need the list too.
  r.get("/", can(`${kind}s.access`, "employees.access", "leaves.access"), c.list);
  r.post("/", can(`${kind}s.add`), c.create);
  r.patch("/:id", can(`${kind}s.edit`), c.update);
  r.delete("/:id", can(`${kind}s.delete`), c.remove);
  return r;
}

export const departmentsRouter = build("department");
export const designationsRouter = build("designation");
