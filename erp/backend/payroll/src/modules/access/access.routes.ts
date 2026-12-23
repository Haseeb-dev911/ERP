import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./access.controller";

export const accessRouter = Router({ mergeParams: true });
accessRouter.get("/me", c.me);
accessRouter.get("/permissions", can("roles.access"), c.catalogue);
accessRouter.get("/users", can("users.access"), c.users);
accessRouter.post("/users", can("users.add"), c.addUser);
accessRouter.patch("/users/:id", can("users.edit"), c.updateUser);
accessRouter.delete("/users/:id", can("users.delete"), c.removeUser);
accessRouter.post("/users/:id/invite", can("users.add"), c.resendInvite);
accessRouter.get("/roles", can("roles.access", "users.access"), c.roles);
accessRouter.post("/roles", can("roles.add"), c.addRole);
accessRouter.put("/roles/:id", can("roles.edit"), c.updateRole);
accessRouter.delete("/roles/:id", can("roles.delete"), c.removeRole);
