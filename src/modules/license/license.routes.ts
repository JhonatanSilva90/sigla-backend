import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth";
import { roleMiddleware } from "../../middlewares/role";
import { LicenseController } from "./license.controller";
import { licenseDocumentsUpload } from "./license.upload";

const routes = Router();
const controller = new LicenseController();
const technicalResponsibleOnly = [
  authMiddleware,
  roleMiddleware(UserRole.TECHNICAL_RESPONSIBLE),
];

routes.post(
  "/",
  ...technicalResponsibleOnly,
  licenseDocumentsUpload,
  controller.create.bind(controller),
);
routes.get(
  "/mine",
  ...technicalResponsibleOnly,
  controller.listMine.bind(controller),
);
routes.get(
  "/mine/:id",
  ...technicalResponsibleOnly,
  controller.findMineById.bind(controller),
);
routes.get(
  "/mine/:id/documents/:documentId",
  ...technicalResponsibleOnly,
  controller.downloadDocument.bind(controller),
);

export default routes;
