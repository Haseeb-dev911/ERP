import { z } from "zod";
import { handle, parse, send } from "../../../../src/shared/http";
import { overviewService as service } from "./overview.service";

const logQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  user: z.string().max(100).optional(),
  event: z.enum(["Created", "Updated", "Deleted", "Action"]).optional(),
  record: z.string().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
export type LogQuery = z.output<typeof logQuery>;

export const dashboard = handle(async (req, res) => send(res, await service.dashboard(req.ctx!)));
export const logs = handle(async (req, res) =>
  send(res, await service.logs(req.ctx!, parse(logQuery, req.query))));
