import { Router, type Request } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { assertCan, can } from "../../shared/context";
import { approveOvertimeSchema, overtimeSchema, timeRequestsService as service, toilSchema, type Kind } from "./time-requests.service";

/** The body, refusing approved figures from someone who may only ask. */
function entry(req: Request, schema: typeof toilSchema | typeof overtimeSchema) {
  const input = parse(schema, req.body);
  if (("approvedHours" in input && input.approvedHours !== undefined) || ("approvedMinutes" in input && input.approvedMinutes !== undefined)) {
    assertCan(req, "time.approve");
  }
  return input;
}

function build(kind: Kind) {
  const schema = kind === "toil" ? toilSchema : overtimeSchema;
  const r = Router({ mergeParams: true });
  r.get("/", can("time.view"), handle(async (req, res) => send(res, await service.list(req.ctx!, kind))));
  r.post("/", can("time.add"), handle(async (req, res) => send(res, await service.create(req.ctx!, kind, entry(req, schema)), "Saved.", 201)));
  r.put("/:id", can("time.add"), handle(async (req, res) => send(res, await service.update(req.ctx!, kind, idParam(req), entry(req, schema)), "Saved.")));
  r.post("/:id/approve", can("time.approve"), handle(async (req, res) =>
    send(res, await service.decide(req.ctx!, kind, idParam(req), "APPROVED", parse(approveOvertimeSchema, req.body)), "Approved.")));
  r.post("/:id/reject", can("time.approve"), handle(async (req, res) => send(res, await service.decide(req.ctx!, kind, idParam(req), "REJECTED"), "Rejected.")));
  r.delete("/:id", can("time.delete"), handle(async (req, res) => send(res, await service.remove(req.ctx!, kind, idParam(req)), "Deleted.")));
  return r;
}

export const toilRouter = build("toil");
export const overtimeRouter = build("overtime");
