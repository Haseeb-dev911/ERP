import { Router } from "express";
import { controllers } from "./organisation.controller";
import type { Kind } from "./organisation.repository";

function build(kind: Kind) {
  const c = controllers(kind);
  const r = Router({ mergeParams: true });
  // Forms that only pick a department or designation need the list too.
  r.get("/", c.list);
  r.post("/", c.create);
  r.patch("/:id", c.update);
  r.delete("/:id", c.remove);
  return r;
}

export const departmentsRouter = build("department");
export const designationsRouter = build("designation");
