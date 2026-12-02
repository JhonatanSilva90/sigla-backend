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
const coordinatorOnly = [
  authMiddleware,
  roleMiddleware(UserRole.COORDINATOR),
];
const analystOnly = [authMiddleware, roleMiddleware(UserRole.ANALYST)];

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
routes.post(
  "/mine/:id/required-documents",
  ...technicalResponsibleOnly,
  licenseDocumentsUpload,
  controller.addRequiredDocuments.bind(controller),
);
routes.get(
  "/mine/:id/documents/:documentId",
  ...technicalResponsibleOnly,
  controller.downloadDocument.bind(controller),
);
routes.get(
  "/mine/:id/issuance/document",
  ...technicalResponsibleOnly,
  controller.downloadIssuedLicense.bind(controller),
);
routes.get(
  "/queue",
  ...coordinatorOnly,
  controller.listQueue.bind(controller),
);
routes.get(
  "/issuance-queue",
  ...coordinatorOnly,
  controller.listIssuanceQueue.bind(controller),
);
routes.get(
  "/issuance-queue/:id",
  ...coordinatorOnly,
  controller.findReadyForIssuanceById.bind(controller),
);
routes.post(
  "/issuance-queue/:id/issuance",
  ...coordinatorOnly,
  controller.issueLicense.bind(controller),
);
routes.get(
  "/issuance-queue/:id/documents/:documentId",
  ...coordinatorOnly,
  controller.downloadIssuanceQueueDocument.bind(controller),
);
routes.get(
  "/queue/:id",
  ...coordinatorOnly,
  controller.findQueuedById.bind(controller),
);
routes.patch(
  "/queue/:id/assignment",
  ...coordinatorOnly,
  controller.assignAnalyst.bind(controller),
);
routes.get(
  "/queue/:id/documents/:documentId",
  ...coordinatorOnly,
  controller.downloadQueuedDocument.bind(controller),
);
routes.get(
  "/assigned",
  ...analystOnly,
  controller.listAssigned.bind(controller),
);
routes.get(
  "/assigned/:id",
  ...analystOnly,
  controller.findAssignedById.bind(controller),
);
routes.post(
  "/assigned/:id/opinions",
  ...analystOnly,
  controller.createTechnicalOpinion.bind(controller),
);
routes.post(
  "/assigned/:id/inspections",
  ...analystOnly,
  controller.recordInspection.bind(controller),
);
routes.get(
  "/assigned/:id/documents/:documentId",
  ...analystOnly,
  controller.downloadAssignedDocument.bind(controller),
);

export default routes;
