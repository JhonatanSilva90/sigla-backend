import { access, unlink } from "node:fs/promises";
import path from "node:path";
import { UserRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import {
  LicenseConflictError,
  LicenseForbiddenError,
  LicenseInputError,
  LicenseNotFoundError,
} from "./license.errors";
import { LicenseService } from "./license.service";
import { licenseUploadDirectory } from "./license.upload";
import type {
  CreateProtocolMetadata,
  ProtocolDocumentMetadata,
  RequiredDocumentMetadata,
} from "./license.types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMetadata(value: unknown): CreateProtocolMetadata {
  if (typeof value !== "string") {
    throw new LicenseInputError("Protocol metadata is required");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new LicenseInputError("Protocol metadata must be valid JSON");
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.documents)) {
    throw new LicenseInputError("Protocol metadata is invalid");
  }

  const documents: ProtocolDocumentMetadata[] = parsed.documents.map(
    (document: unknown) => {
      if (
        !isRecord(document) ||
        typeof document.categoryId !== "string" ||
        typeof document.name !== "string"
      ) {
        throw new LicenseInputError("Document metadata is invalid");
      }

      return {
        categoryId: document.categoryId,
        name: document.name,
      };
    },
  );

  if (
    typeof parsed.activityId !== "string" ||
    typeof parsed.activityName !== "string" ||
    typeof parsed.licenseType !== "string" ||
    typeof parsed.protocolDate !== "string" ||
    typeof parsed.description !== "string"
  ) {
    throw new LicenseInputError("Protocol metadata is invalid");
  }

  return {
    activityId: parsed.activityId,
    activityName: parsed.activityName,
    licenseType: parsed.licenseType,
    protocolDate: parsed.protocolDate,
    description: parsed.description,
    documents,
  };
}

function canSeeOwnerContact(role: UserRole): boolean {
  return (
    role === UserRole.TECHNICAL_RESPONSIBLE ||
    role === UserRole.COORDINATOR
  );
}

function toProtocolDto(
  license: Awaited<ReturnType<LicenseService["findMineById"]>>,
  includeOwnerContact = true,
) {
  const protocolDate = license.dataProtocolo.toISOString().slice(0, 10);
  return {
    id: license.id,
    processo: license.processo,
    activityId: license.activityId,
    empreendimento: license.empreendimento,
    tipoLicenca: license.tipoLicenca,
    status: license.status,
    dataProtocolo: protocolDate,
    descricao: license.descricao,
    protocolOwnerId: license.protocolOwnerId,
    protocolOwnerName: license.protocolOwner.name,
    archivedAt: license.archivedAt?.toISOString() ?? null,
    archivedById: license.archivedById,
    assignedAnalystId: license.assignedAnalystId,
    assignedAnalystName: license.assignedAnalyst?.name ?? null,
    ...(includeOwnerContact && {
      protocolOwnerEmail: license.protocolOwner.email,
      protocolOwnerCpf: license.protocolOwner.cpf,
    }),
    documentos: license.documentos.map((document) => ({
      id: document.id,
      categoryId: document.categoryId,
      nome: document.name,
      nomeArquivo: document.originalName,
      tipo: document.mimeType,
      dataUpload: document.createdAt.toISOString(),
    })),
    pareceresTecnicos: license.technicalOpinions.map((opinion) => ({
      id: opinion.id,
      analystId: opinion.analystId,
      analystName: opinion.analyst.name,
      requesterName: opinion.requesterName,
      opinionDate: opinion.opinionDate.toISOString().slice(0, 10),
      conclusion: opinion.conclusion,
      justification: opinion.justification,
      observations: opinion.observations,
      createdAt: opinion.createdAt.toISOString(),
    })),
    tramitacoes: license.tramitations.map((tramitation) => ({
      data: tramitation.data.toISOString().slice(0, 10),
      descricao: tramitation.descricao,
      orgao: tramitation.orgao,
      actorName: tramitation.actor.name,
      createdAt: tramitation.createdAt.toISOString(),
      statusAnterior: tramitation.statusAnterior,
      statusNovo: tramitation.statusNovo,
    })),
    vistorias: license.inspections.map((inspection) => ({
      id: inspection.id,
      analystId: inspection.analystId,
      analystName: inspection.analyst.name,
      technicalOpinionId: inspection.technicalOpinionId,
      inspectionDate: inspection.inspectionDate.toISOString().slice(0, 10),
      approved: inspection.approved,
      observations: inspection.observations,
      createdAt: inspection.createdAt.toISOString(),
    })),
    licencaEmitida: license.issuance
      ? {
          numeroControle: license.issuance.numeroControle,
          dataEmissao: license.issuance.dataEmissao.toISOString().slice(0, 10),
          validade: license.issuance.validade.toISOString().slice(0, 10),
          nomeArquivo: license.issuance.fileName,
          emitidaPor: license.issuance.issuedBy.name,
        }
      : null,
  };
}

function parseRequiredDocumentMetadata(value: unknown): RequiredDocumentMetadata[] {
  if (typeof value !== "string") {
    throw new LicenseInputError("Document metadata is required");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new LicenseInputError("Document metadata must be valid JSON");
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.documents)) {
    throw new LicenseInputError("Document metadata is invalid");
  }

  return parsed.documents.map((document: unknown) => {
    if (
      !isRecord(document) ||
      typeof document.categoryId !== "string" ||
      typeof document.name !== "string"
    ) {
      throw new LicenseInputError("Document metadata is invalid");
    }

    return {
      categoryId: document.categoryId,
      name: document.name,
    };
  });
}

function toTechnicalOpinionDto(
  opinion: Awaited<ReturnType<LicenseService["createTechnicalOpinion"]>>,
) {
  return {
    id: opinion.id,
    licenseId: opinion.licenseId,
    analystId: opinion.analystId,
    analystName: opinion.analyst.name,
    technicalResponsibleId: opinion.license.protocolOwnerId,
    technicalResponsibleName: opinion.license.protocolOwner.name,
    requesterName: opinion.requesterName,
    opinionDate: opinion.opinionDate.toISOString().slice(0, 10),
    conclusion: opinion.conclusion,
    justification: opinion.justification,
    observations: opinion.observations,
    createdAt: opinion.createdAt.toISOString(),
  };
}

function respondError(response: Response, error: unknown, operation: string) {
  if (error instanceof LicenseInputError) {
    return response.status(400).json({ error: error.message });
  }

  if (error instanceof LicenseNotFoundError) {
    return response.status(404).json({ error: error.message });
  }

  if (error instanceof LicenseConflictError) {
    return response.status(409).json({ error: error.message });
  }

  if (error instanceof LicenseForbiddenError) {
    return response.status(403).json({ error: error.message });
  }

  console.error(`Failed to ${operation}`, error);
  return response.status(500).json({ error: "Internal server error" });
}

export class LicenseController {
  constructor(private readonly service: LicenseService = new LicenseService()) {}

  async create(req: Request, res: Response) {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "User not authenticated" });

    const files = Array.isArray(req.files) ? req.files : [];
    try {
      const metadata = parseMetadata(req.body?.metadata);
      const license = await this.service.createProtocol(ownerId, metadata, files);
      return res.status(201).json(toProtocolDto(license));
    } catch (error) {
      try {
        await Promise.all(files.map((file) => unlink(file.path)));
      } catch (cleanupError) {
        console.error("Failed to remove uploaded documents after protocol error", {
          error,
          cleanupError,
        });
        return res.status(500).json({
          error: "Unable to save the protocol and clean up its uploaded documents",
        });
      }
      return respondError(res, error, "create a protocol");
    }
  }

  async listMine(req: Request, res: Response) {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenses = await this.service.listMine(ownerId);
      return res
        .status(200)
        .json(licenses.map((license) => toProtocolDto(license)));
    } catch (error) {
      return respondError(res, error, "list protocols");
    }
  }

  async listVisible(req: Request, res: Response) {
    const user = req.user;
    if (!user?.id) return res.status(401).json({ error: "User not authenticated" });

    const archivedParameter = req.query.archived;
    if (
      archivedParameter !== undefined &&
      archivedParameter !== "true" &&
      archivedParameter !== "false"
    ) {
      return respondError(
        res,
        new LicenseInputError("Archived filter must be true or false"),
        "list licenses",
      );
    }

    try {
      const licenses = await this.service.listVisible(
        user.id,
        user.role,
        archivedParameter === "true",
      );
      return res
        .status(200)
        .json(
          licenses.map((license) =>
            toProtocolDto(license, canSeeOwnerContact(user.role)),
          ),
        );
    } catch (error) {
      return respondError(res, error, "list licenses");
    }
  }

  async findVisibleById(req: Request, res: Response) {
    const user = req.user;
    if (!user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.findVisibleById(
        licenseId,
        user.id,
        user.role,
      );
      return res
        .status(200)
        .json(toProtocolDto(license, canSeeOwnerContact(user.role)));
    } catch (error) {
      return respondError(res, error, "find license");
    }
  }

  async updateLicense(req: Request, res: Response) {
    const user = req.user;
    if (!user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.updateLicense(
        licenseId,
        user.id,
        user.role,
        req.body,
      );
      return res
        .status(200)
        .json(toProtocolDto(license, canSeeOwnerContact(user.role)));
    } catch (error) {
      return respondError(res, error, "update license");
    }
  }

  async registerAdministrativeTramitation(req: Request, res: Response) {
    const user = req.user;
    if (!user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.registerAdministrativeTramitation(
        licenseId,
        user.id,
        user.role,
        req.body,
      );
      return res
        .status(201)
        .json(toProtocolDto(license, canSeeOwnerContact(user.role)));
    } catch (error) {
      return respondError(res, error, "register administrative tramitation");
    }
  }

  async archiveLicense(req: Request, res: Response) {
    return this.updateArchivedState(req, res, true);
  }

  async restoreLicense(req: Request, res: Response) {
    return this.updateArchivedState(req, res, false);
  }

  private async updateArchivedState(
    req: Request,
    res: Response,
    archived: boolean,
  ) {
    const user = req.user;
    if (!user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.setArchived(
        licenseId,
        user.id,
        user.role,
        archived,
      );
      return res
        .status(200)
        .json(toProtocolDto(license, canSeeOwnerContact(user.role)));
    } catch (error) {
      return respondError(
        res,
        error,
        archived ? "archive license" : "restore license",
      );
    }
  }

  async listQueue(req: Request, res: Response) {
    if (!req.user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenses = await this.service.listQueue();
      return res
        .status(200)
        .json(licenses.map((license) => toProtocolDto(license, false)));
    } catch (error) {
      return respondError(res, error, "list coordinator queue");
    }
  }

  async listIssuanceQueue(req: Request, res: Response) {
    if (!req.user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenses = await this.service.listIssuanceQueue();
      return res
        .status(200)
        .json(licenses.map((license) => toProtocolDto(license, false)));
    } catch (error) {
      return respondError(res, error, "list licenses awaiting issuance");
    }
  }

  async listAssigned(req: Request, res: Response) {
    const analystId = req.user?.id;
    if (!analystId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenses = await this.service.listAssigned(analystId);
      return res
        .status(200)
        .json(licenses.map((license) => toProtocolDto(license, false)));
    } catch (error) {
      return respondError(res, error, "list assigned protocols");
    }
  }

  async findMineById(req: Request, res: Response) {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.findMineById(licenseId, ownerId);
      return res.status(200).json(toProtocolDto(license));
    } catch (error) {
      return respondError(res, error, "find protocol");
    }
  }

  async addRequiredDocuments(req: Request, res: Response) {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "User not authenticated" });

    const files = Array.isArray(req.files) ? req.files : [];
    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const documents = parseRequiredDocumentMetadata(req.body?.metadata);
      const license = await this.service.addRequiredDocuments(
        licenseId,
        ownerId,
        documents,
        files,
      );
      return res.status(200).json(toProtocolDto(license));
    } catch (error) {
      try {
        await Promise.all(files.map((file) => unlink(file.path)));
      } catch (cleanupError) {
        console.error("Failed to remove uploaded documents after complement error", {
          error,
          cleanupError,
        });
        return res.status(500).json({
          error: "Unable to save the documents and clean up their files",
        });
      }
      return respondError(res, error, "add required protocol documents");
    }
  }

  async findQueuedById(req: Request, res: Response) {
    if (!req.user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.findQueuedById(licenseId);
      return res.status(200).json(toProtocolDto(license, false));
    } catch (error) {
      return respondError(res, error, "find queued protocol");
    }
  }

  async findReadyForIssuanceById(req: Request, res: Response) {
    if (!req.user?.id) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.findReadyForIssuanceById(licenseId);
      return res.status(200).json(toProtocolDto(license, false));
    } catch (error) {
      return respondError(res, error, "find license awaiting issuance");
    }
  }

  async issueLicense(req: Request, res: Response) {
    const coordinatorId = req.user?.id;
    if (!coordinatorId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.issueLicense(
        licenseId,
        coordinatorId,
        req.body,
      );
      return res.status(201).json(toProtocolDto(license, false));
    } catch (error) {
      return respondError(res, error, "issue a license");
    }
  }

  async findAssignedById(req: Request, res: Response) {
    const analystId = req.user?.id;
    if (!analystId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.findAssignedById(
        licenseId,
        analystId,
      );
      return res.status(200).json(toProtocolDto(license, false));
    } catch (error) {
      return respondError(res, error, "find assigned protocol");
    }
  }

  async createTechnicalOpinion(req: Request, res: Response) {
    const analystId = req.user?.id;
    if (!analystId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const opinion = await this.service.createTechnicalOpinion(
        licenseId,
        analystId,
        req.body,
      );
      return res.status(201).json(toTechnicalOpinionDto(opinion));
    } catch (error) {
      return respondError(res, error, "create a technical opinion");
    }
  }

  async recordInspection(req: Request, res: Response) {
    const analystId = req.user?.id;
    if (!analystId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const inspection = await this.service.recordInspection(
        licenseId,
        analystId,
        req.body,
      );
      return res.status(201).json({
        id: inspection.id,
        licenseId: inspection.licenseId,
        analystId: inspection.analystId,
        analystName: inspection.analyst.name,
        technicalOpinionId: inspection.technicalOpinionId,
        inspectionDate: inspection.inspectionDate.toISOString().slice(0, 10),
        approved: inspection.approved,
        observations: inspection.observations,
        createdAt: inspection.createdAt.toISOString(),
      });
    } catch (error) {
      return respondError(res, error, "record a license inspection");
    }
  }

  async assignAnalyst(req: Request, res: Response) {
    const coordinatorId = req.user?.id;
    if (!coordinatorId) return res.status(401).json({ error: "User not authenticated" });

    try {
      const licenseId = Array.isArray(req.params.id)
        ? req.params.id[0]
        : req.params.id;
      const license = await this.service.assignAnalyst(
        licenseId,
        req.body?.analystId,
        coordinatorId,
      );
      return res.status(200).json(toProtocolDto(license, false));
    } catch (error) {
      return respondError(res, error, "assign analyst to protocol");
    }
  }

  async downloadDocument(req: Request, res: Response, next: NextFunction) {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "User not authenticated" });

    const licenseId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const documentId = Array.isArray(req.params.documentId)
      ? req.params.documentId[0]
      : req.params.documentId;
    return this.downloadFile(
      res,
      next,
      () => this.service.findDocumentMine(licenseId, documentId, ownerId),
    );
  }

  async downloadVisibleDocument(req: Request, res: Response, next: NextFunction) {
    const user = req.user;
    if (!user?.id) return res.status(401).json({ error: "User not authenticated" });

    const licenseId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const documentId = Array.isArray(req.params.documentId)
      ? req.params.documentId[0]
      : req.params.documentId;
    return this.downloadFile(
      res,
      next,
      () =>
        this.service.findVisibleDocument(
          licenseId,
          documentId,
          user.id,
          user.role,
        ),
    );
  }

  async downloadQueuedDocument(req: Request, res: Response, next: NextFunction) {
    if (!req.user?.id) return res.status(401).json({ error: "User not authenticated" });

    const licenseId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const documentId = Array.isArray(req.params.documentId)
      ? req.params.documentId[0]
      : req.params.documentId;
    return this.downloadFile(
      res,
      next,
      () => this.service.findQueuedDocument(licenseId, documentId),
    );
  }

  async downloadIssuanceQueueDocument(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    if (!req.user?.id) return res.status(401).json({ error: "User not authenticated" });

    const licenseId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const documentId = Array.isArray(req.params.documentId)
      ? req.params.documentId[0]
      : req.params.documentId;
    return this.downloadFile(
      res,
      next,
      () =>
        this.service.findIssuanceQueueDocument(licenseId, documentId),
    );
  }

  async downloadAssignedDocument(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const analystId = req.user?.id;
    if (!analystId) return res.status(401).json({ error: "User not authenticated" });

    const licenseId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const documentId = Array.isArray(req.params.documentId)
      ? req.params.documentId[0]
      : req.params.documentId;
    return this.downloadFile(
      res,
      next,
      () =>
        this.service.findAssignedDocument(licenseId, documentId, analystId),
    );
  }

  async downloadIssuedLicense(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "User not authenticated" });

    const licenseId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    try {
      const issuance = await this.service.findIssuedLicenseForOwner(
        licenseId,
        ownerId,
      );
      const filePath = path.resolve(licenseUploadDirectory, issuance.storageKey);
      const directoryPrefix = `${licenseUploadDirectory}${path.sep}`;
      if (!filePath.startsWith(directoryPrefix)) {
        return res.status(404).json({ error: "License not found" });
      }
      await access(filePath);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Type", "application/pdf");
      return res.download(filePath, path.basename(issuance.fileName), (error) => {
        if (!error) return;
        if (!res.headersSent) {
          res.status(500).json({ error: "Unable to download license" });
          return;
        }
        next(error);
      });
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return res.status(404).json({ error: "License document not found" });
      }
      return respondError(res, error, "download issued license");
    }
  }

  private async downloadFile(
    res: Response,
    next: NextFunction,
    findDocument: () => ReturnType<LicenseService["findDocumentMine"]>,
  ) {
    try {
      const document = await findDocument();
      const filePath = path.resolve(licenseUploadDirectory, document.storageKey);
      const directoryPrefix = `${licenseUploadDirectory}${path.sep}`;
      if (!filePath.startsWith(directoryPrefix)) {
        return res.status(404).json({ error: "License not found" });
      }
      await access(filePath);
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.download(filePath, path.basename(document.originalName), (error) => {
        if (!error) return;
        if (!res.headersSent) {
          res.status(500).json({ error: "Unable to download document" });
          return;
        }
        next(error);
      });
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return res.status(404).json({ error: "Document not found" });
      }
      return respondError(res, error, "download protocol document");
    }
  }
}
