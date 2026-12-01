import { Router } from "express";
import { UserRole } from "@prisma/client";
import { UserController } from "./user.controller";
import { authMiddleware } from "../../middlewares/auth";
import { roleMiddleware } from "../../middlewares/role";
import { userCreationPermission } from "./user.permissions";

const routes = Router();
const controller = new UserController();

const userReadRoles = [
  UserRole.SECRETARY,
  UserRole.COORDINATOR,
  UserRole.ANALYST,
  UserRole.ADMINISTRATIVE,
];

routes.post(
  "/",
  authMiddleware,
  userCreationPermission,
  controller.create.bind(controller),
);
// Compatibilidade temporária; prefira POST /auth/login.
routes.post("/login", controller.login.bind(controller));

routes.get(
  "/",
  authMiddleware,
  roleMiddleware(...userReadRoles),
  controller.list.bind(controller),
);
routes.get(
  "/:id",
  authMiddleware,
  roleMiddleware(...userReadRoles),
  controller.findAll.bind(controller),
);
routes.put(
  "/:id",
  authMiddleware,
  roleMiddleware(UserRole.ADMINISTRATIVE),
  controller.update.bind(controller),
);
routes.delete(
  "/:id",
  authMiddleware,
  roleMiddleware(UserRole.ADMINISTRATIVE),
  controller.delete.bind(controller),
);

export default routes;
