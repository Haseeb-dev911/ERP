import { Router } from "express";
import * as c from "./printing.controller";

export const printingRouter = Router({ mergeParams: true });
printingRouter.get("/print-templates", c.templates);
printingRouter.get("/print-templates/defaults", c.defaults);
printingRouter.post("/print-templates/preview", c.preview);
printingRouter.get("/print-templates/:id", c.template);
printingRouter.post("/print-templates", c.create);
printingRouter.put("/print-templates/:id", c.update);
printingRouter.post("/print-templates/:id/copy", c.copy);
printingRouter.delete("/print-templates/:id", c.remove);
printingRouter.get("/runs/:id/payslips/:payslipId/pdf", c.payslip);
printingRouter.get("/runs/:id/pdf", c.allPayslips);
printingRouter.get("/signatures", c.signatures);
printingRouter.get("/signatures/:id/image", c.signatureImage);
printingRouter.post("/signatures", c.addSignature);
printingRouter.patch("/signatures/:id", c.updateSignature);
printingRouter.delete("/signatures/:id", c.removeSignature);
