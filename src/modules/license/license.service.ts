import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import type { Express } from "express";
import { OpinionConclusion, UserRole } from "@prisma/client";
import path from "node:path";
import {
  LicenseConflictError,
  LicenseForbiddenError,
  LicenseInputError,
  LicenseNotFoundError,
} from "./license.errors";
import { generateLicensePdf } from "./license.pdf";
import {
  LicenseRepository,
  type LicenseRecord,
} from "./license.repository";
import { licenseUploadDirectory } from "./license.upload";
import type {
  CreateInspectionInput,
  CreateLicenseIssuanceInput,
  CreateProtocolMetadata,
  CreateTechnicalOpinionInput,
  LicenseIssuanceFile,
  RegisterAdministrativeTramitationInput,
  RequiredDocumentMetadata,
  UpdatedLicenseIssuanceFile,
  UpdateLicenseInput,
} from "./license.types";

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isMissingFileError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

async function removeGeneratedFile(
  filePath: string,
  operation: string,
  originalError: unknown,
): Promise<void> {
  try {
    await unlink(filePath);
  } catch (cleanupError) {
    if (isMissingFileError(cleanupError)) return;
    console.error(operation, { error: originalError, cleanupError });
    throw new Error("Unable to clean up a generated license file");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOpinionConclusion(value: unknown): value is OpinionConclusion {
  return Object.values(OpinionConclusion).some((conclusion) => conclusion === value);
}

function validateTechnicalOpinion(value: unknown): CreateTechnicalOpinionInput {
  if (!isRecord(value)) {
    throw new LicenseInputError("Technical opinion data is invalid");
  }

  const { requesterName, opinionDate, conclusion, justification } = value;
  const observations = value.observations ?? "";

  if (
    typeof requesterName !== "string" ||
    !requesterName.trim() ||
    requesterName.length > 200 ||
    typeof opinionDate !== "string" ||
    !isValidDate(opinionDate) ||
    !isOpinionConclusion(conclusion) ||
    typeof justification !== "string" ||
    !justification.trim() ||
    justification.length > 10000 ||
    typeof observations !== "string" ||
    observations.length > 5000
  ) {
    throw new LicenseInputError("Technical opinion data is invalid");
  }

  return {
    requesterName: requesterName.trim(),
    opinionDate,
    conclusion,
    justification: justification.trim(),
    observations: observations.trim(),
  };
}

function validateInspection(value: unknown): CreateInspectionInput {
  if (!isRecord(value)) {
    throw new LicenseInputError("Inspection data is invalid");
  }
  const { inspectionDate, approved } = value;
  const observations = value.observations ?? "";
  if (
    typeof inspectionDate !== "string" ||
    !isValidDate(inspectionDate) ||
    typeof approved !== "boolean" ||
    typeof observations !== "string" ||
    observations.length > 5000
  ) {
    throw new LicenseInputError("Inspection data is invalid");
  }

  return {
    inspectionDate,
    approved,
    observations: observations.trim(),
  };
}

function validateLicenseIssuance(value: unknown): CreateLicenseIssuanceInput {
  if (!isRecord(value)) {
    throw new LicenseInputError("License issuance data is invalid");
  }

  const { dataEmissao, validade } = value;
  if (
    typeof dataEmissao !== "string" ||
    !isValidDate(dataEmissao) ||
    typeof validade !== "string" ||
    !isValidDate(validade) ||
    validade <= dataEmissao
  ) {
    throw new LicenseInputError(
      "A valid expiration date after the issue date is required",
    );
  }

  return { dataEmissao, validade };
}

function validateLicenseUpdate(
  value: unknown,
  role: UserRole,
): UpdateLicenseInput {
  if (!isRecord(value)) {
    throw new LicenseInputError("License update data is invalid");
  }

  const allowedFields =
    role === UserRole.TECHNICAL_RESPONSIBLE
      ? ["empreendimento", "tipoLicenca", "descricao"]
      : ["empreendimento", "tipoLicenca", "descricao", "validade"];
  const keys = Object.keys(value);
  if (
    keys.length === 0 ||
    keys.some((key) => !allowedFields.includes(key))
  ) {
    throw new LicenseInputError("License update data is invalid");
  }

  const result: UpdateLicenseInput = {};
  for (const field of ["empreendimento", "tipoLicenca", "descricao"] as const) {
    const fieldValue = value[field];
    if (fieldValue === undefined) continue;
    const maxLength = field === "descricao" ? 5000 : 200;
    if (
      typeof fieldValue !== "string" ||
      fieldValue.length > maxLength ||
      (field !== "descricao" && !fieldValue.trim())
    ) {
      throw new LicenseInputError("License update data is invalid");
    }
    result[field] = fieldValue.trim();
  }

  if (value.validade !== undefined) {
    if (
      role !== UserRole.COORDINATOR ||
      typeof value.validade !== "string" ||
      !isValidDate(value.validade)
    ) {
      throw new LicenseInputError("A valid issuance expiration date is required");
    }
    result.validade = value.validade;
  }

  return result;
}

function validateAdministrativeTramitation(
  value: unknown,
): RegisterAdministrativeTramitationInput {
  if (!isRecord(value)) {
    throw new LicenseInputError("Administrative tramitation data is invalid");
  }
  const { data, orgao, descricao } = value;
  if (
    typeof data !== "string" ||
    !isValidDate(data) ||
    typeof orgao !== "string" ||
    !orgao.trim() ||
    orgao.length > 100 ||
    typeof descricao !== "string" ||
    !descricao.trim() ||
    descricao.length > 5000
  ) {
    throw new LicenseInputError("Administrative tramitation data is invalid");
  }
  return { data, orgao: orgao.trim(), descricao: descricao.trim() };
}

function validateProtocol(
  metadata: CreateProtocolMetadata,
  files: Express.Multer.File[],
): void {
  if (
    !metadata.activityId.trim() ||
    metadata.activityId.length > 100 ||
    !metadata.activityName.trim() ||
    metadata.activityName.length > 200 ||
    !metadata.licenseType.trim() ||
    metadata.licenseType.length > 100
  ) {
    throw new LicenseInputError("Activity and license type are required");
  }

  if (!isValidDate(metadata.protocolDate)) {
    throw new LicenseInputError("A valid protocol date is required");
  }

  if (metadata.description.length > 5000) {
    throw new LicenseInputError("Description must be no longer than 5000 characters");
  }

  if (
    metadata.documents.length !== files.length ||
    metadata.documents.length > 20 ||
    metadata.documents.some(
      (document) =>
        !document.categoryId.trim() ||
        document.categoryId.length > 100 ||
        !document.name.trim() ||
        document.name.length > 200,
    )
  ) {
    throw new LicenseInputError("Uploaded document metadata is invalid");
  }

  const categories = metadata.documents.map((document) => document.categoryId);
  if (new Set(categories).size !== categories.length) {
    throw new LicenseInputError("Document categories must be unique");
  }
}

export class LicenseService {
  constructor(
    private readonly repository: LicenseRepository = new LicenseRepository(),
  ) {}

  async createProtocol(
    ownerId: string,
    metadata: CreateProtocolMetadata,
    files: Express.Multer.File[],
  ) {
    validateProtocol(metadata, files);
    const processCode = `SIGLA-${metadata.protocolDate.slice(0, 4)}-${randomUUID()
      .replace(/-/g, "")
      .slice(0, 16)
      .toUpperCase()}`;

    return this.repository.createProtocol(
      ownerId,
      processCode,
      metadata,
      files.map((file, index) => ({
        categoryId: metadata.documents[index].categoryId,
        name: metadata.documents[index].name,
        originalName: path.basename(file.originalname.replace(/\\/g, "/")),
        mimeType: file.mimetype,
        size: file.size,
        storageKey: file.filename,
      })),
    );
  }

  async listMine(ownerId: string) {
    return this.repository.findAllByOwner(ownerId);
  }

  async listVisible(userId: string, role: UserRole, archived = false) {
    switch (role) {
      case UserRole.COORDINATOR:
      case UserRole.SECRETARY:
        return this.repository.findAllForManagers(archived);
      case UserRole.TECHNICAL_RESPONSIBLE:
        return this.repository.findAllByOwner(userId, archived);
      case UserRole.ANALYST:
        return this.repository.findAllAssignedToAnalyst(userId, archived);
      default:
        throw new LicenseForbiddenError();
    }
  }

  async findVisibleById(id: string, userId: string, role: UserRole) {
    let license: Awaited<ReturnType<LicenseRepository["findById"]>>;
    switch (role) {
      case UserRole.COORDINATOR:
      case UserRole.SECRETARY:
        license = await this.repository.findById(id);
        break;
      case UserRole.TECHNICAL_RESPONSIBLE:
        license = await this.repository.findByIdAndOwner(id, userId);
        break;
      case UserRole.ANALYST:
        license = await this.repository.findAssignedByIdAndAnalyst(id, userId);
        break;
      default:
        throw new LicenseForbiddenError();
    }
    if (!license) throw new LicenseNotFoundError();
    return license;
  }

  async updateLicense(
    id: string,
    actorId: string,
    role: UserRole,
    input: unknown,
  ) {
    if (
      role !== UserRole.COORDINATOR &&
      role !== UserRole.TECHNICAL_RESPONSIBLE
    ) {
      throw new LicenseForbiddenError();
    }
    const data = validateLicenseUpdate(input, role);
    let updatedIssuance: UpdatedLicenseIssuanceFile | undefined;
    let currentStorageKey: string | undefined;
    let newFilePath: string | undefined;
    const current =
      role === UserRole.COORDINATOR
        ? await this.repository.findById(id)
        : null;

    if (role === UserRole.COORDINATOR && (!current || current.archivedAt)) {
      throw new LicenseConflictError("License cannot be updated in its current state");
    }
    if (data.validade && !current?.issuance) {
      throw new LicenseConflictError(
        "Only an active issued license can have its validity updated",
      );
    }

    const shouldRegenerateIssuance =
      role === UserRole.COORDINATOR &&
      current?.issuance !== null &&
      current?.issuance !== undefined &&
      (data.validade !== undefined ||
        data.empreendimento !== undefined ||
        data.tipoLicenca !== undefined);

    if (shouldRegenerateIssuance && current?.issuance) {
      const validity =
        data.validade ??
        current.issuance.validade.toISOString().slice(0, 10);
      if (
        validity <=
        current.issuance.dataEmissao.toISOString().slice(0, 10)
      ) {
        throw new LicenseInputError(
          "A valid expiration date after the issue date is required",
        );
      }

      const storageKey = `${randomUUID()}.pdf`;
      const fileName = current.issuance.fileName;
      newFilePath = path.join(licenseUploadDirectory, storageKey);
      const file = await generateLicensePdf({
        numeroControle: current.issuance.numeroControle,
        processo: current.processo,
        empreendimento: data.empreendimento ?? current.empreendimento,
        tipoLicenca: data.tipoLicenca ?? current.tipoLicenca,
        responsavelTecnico: current.protocolOwner.name,
        dataEmissao: current.issuance.dataEmissao.toISOString().slice(0, 10),
        validade: validity,
      });

      await mkdir(licenseUploadDirectory, { recursive: true });
      try {
        await writeFile(newFilePath, file, { flag: "wx" });
      } catch (error) {
        await removeGeneratedFile(
          newFilePath,
          "Failed to clean up generated license after validity update error",
          error,
        );
        throw error;
      }
      updatedIssuance = {
        validade: validity,
        storageKey,
        fileName,
        fileSize: file.byteLength,
      };
      currentStorageKey = current.issuance.storageKey;
    }

    if (data.validade && !shouldRegenerateIssuance) {
      throw new LicenseConflictError(
        "Only an active issued license can have its validity updated",
      );
    }

    let license: LicenseRecord | null;
    try {
      license = await this.repository.updateLicense(
        id,
        actorId,
        role === UserRole.COORDINATOR ? "Coordenação" : "Responsável Técnico",
        data,
        role === UserRole.TECHNICAL_RESPONSIBLE ? actorId : undefined,
        updatedIssuance,
      );
    } catch (error) {
      if (newFilePath) {
        await removeGeneratedFile(
          newFilePath,
          "Failed to clean up generated license after metadata update error",
          error,
        );
      }
      throw error;
    }

    if (!license) {
      if (newFilePath) {
        await removeGeneratedFile(
          newFilePath,
          "Failed to clean up generated license after metadata update conflict",
          new LicenseConflictError(),
        );
      }
      throw new LicenseConflictError("License cannot be updated in its current state");
    }
    if (currentStorageKey) {
      const previousFilePath = path.resolve(
        licenseUploadDirectory,
        currentStorageKey,
      );
      const directoryPrefix = `${licenseUploadDirectory}${path.sep}`;
      if (previousFilePath.startsWith(directoryPrefix)) {
        try {
          await unlink(previousFilePath);
        } catch (error) {
          if (!isMissingFileError(error)) {
            console.error("Failed to remove the superseded license PDF", error);
          }
        }
      }
    }
    return license;
  }

  async registerAdministrativeTramitation(
    licenseId: string,
    actorId: string,
    role: UserRole,
    input: unknown,
  ) {
    if (role !== UserRole.COORDINATOR) throw new LicenseForbiddenError();
    const data = validateAdministrativeTramitation(input);
    const license = await this.repository.registerAdministrativeTramitation(
      licenseId,
      actorId,
      data,
    );
    if (!license) throw new LicenseNotFoundError();
    return license;
  }

  async setArchived(
    id: string,
    actorId: string,
    role: UserRole,
    archived: boolean,
  ) {
    if (
      role !== UserRole.COORDINATOR &&
      role !== UserRole.TECHNICAL_RESPONSIBLE
    ) {
      throw new LicenseForbiddenError();
    }
    const license = await this.repository.setArchived(
      id,
      actorId,
      archived,
      role === UserRole.TECHNICAL_RESPONSIBLE ? actorId : undefined,
    );
    if (!license) {
      throw new LicenseConflictError(
        archived ? "License is already archived" : "License is not archived",
      );
    }
    return license;
  }

  async listQueue() {
    return this.repository.findQueue();
  }

  async listIssuanceQueue() {
    return this.repository.findIssuanceQueue();
  }

  async listAssigned(analystId: string) {
    return this.repository.findAllAssignedToAnalyst(analystId);
  }

  async findMineById(id: string, ownerId: string) {
    const license = await this.repository.findByIdAndOwner(id, ownerId);
    if (!license) throw new LicenseNotFoundError();
    return license;
  }

  async findQueuedById(id: string) {
    const license = await this.repository.findQueuedById(id);
    if (!license) throw new LicenseNotFoundError();
    return license;
  }

  async findReadyForIssuanceById(id: string) {
    const license = await this.repository.findReadyForIssuanceById(id);
    if (!license) {
      throw new LicenseNotFoundError();
    }
    return license;
  }

  async findAssignedById(id: string, analystId: string) {
    const license = await this.repository.findAssignedByIdAndAnalyst(
      id,
      analystId,
    );
    if (!license) throw new LicenseNotFoundError();
    return license;
  }

  async createTechnicalOpinion(
    licenseId: string,
    analystId: string,
    input: unknown,
  ) {
    const data = validateTechnicalOpinion(input);
    const opinion = await this.repository.createTechnicalOpinion(
      licenseId,
      analystId,
      data,
    );
    if (!opinion) throw new LicenseNotFoundError();
    return opinion;
  }

  async addRequiredDocuments(
    licenseId: string,
    ownerId: string,
    metadata: RequiredDocumentMetadata[],
    files: Express.Multer.File[],
  ) {
    if (
      metadata.length === 0 ||
      metadata.length !== files.length ||
      metadata.length > 20 ||
      metadata.some(
        (document) =>
          !document.categoryId.trim() ||
          document.categoryId.length > 100 ||
          !document.name.trim() ||
          document.name.length > 200,
      )
    ) {
      throw new LicenseInputError("Uploaded document metadata is invalid");
    }

    const license = await this.repository.addRequiredDocuments(
      licenseId,
      ownerId,
      files.map((file, index) => ({
        categoryId: metadata[index].categoryId,
        name: metadata[index].name,
        originalName: path.basename(file.originalname.replace(/\\/g, "/")),
        mimeType: file.mimetype,
        size: file.size,
        storageKey: file.filename,
      })),
    );
    if (!license) throw new LicenseNotFoundError();
    return license;
  }

  async recordInspection(
    licenseId: string,
    analystId: string,
    input: unknown,
  ) {
    const data = validateInspection(input);
    const inspection = await this.repository.recordInspection(
      licenseId,
      analystId,
      data,
    );
    if (!inspection) throw new LicenseNotFoundError();
    return inspection;
  }

  async issueLicense(licenseId: string, issuedById: string, input: unknown) {
    const issuance = validateLicenseIssuance(input);
    const license = await this.repository.findReadyForIssuanceById(licenseId);
    if (!license) {
      throw new LicenseConflictError("License is not ready for issuance");
    }

    const numeroControle = `SIGLA-LIC-${issuance.dataEmissao.slice(0, 4)}-${randomUUID()
      .replace(/-/g, "")
      .slice(0, 12)
      .toUpperCase()}`;
    const storageKey = `${randomUUID()}.pdf`;
    const fileName = `licenca-${numeroControle}.pdf`;
    const filePath = path.join(licenseUploadDirectory, storageKey);
    const file = await generateLicensePdf({
      numeroControle,
      processo: license.processo,
      empreendimento: license.empreendimento,
      tipoLicenca: license.tipoLicenca,
      responsavelTecnico: license.protocolOwner.name,
      dataEmissao: issuance.dataEmissao,
      validade: issuance.validade,
    });

    await mkdir(licenseUploadDirectory, { recursive: true });

    const record: LicenseIssuanceFile = {
      issuedById,
      numeroControle,
      dataEmissao: issuance.dataEmissao,
      validade: issuance.validade,
      storageKey,
      fileName,
      fileSize: file.byteLength,
    };

    try {
      await writeFile(filePath, file, { flag: "wx" });
      const updatedLicense = await this.repository.issueLicense(
        licenseId,
        record,
      );
      if (!updatedLicense) {
        throw new LicenseConflictError("License is no longer ready for issuance");
      }
      return updatedLicense;
    } catch (error) {
      try {
        await unlink(filePath);
      } catch (cleanupError) {
        if (
          !(cleanupError instanceof Error) ||
          !("code" in cleanupError) ||
          cleanupError.code !== "ENOENT"
        ) {
          console.error(
            "Failed to remove generated license after issuance error",
            { error, cleanupError },
          );
          throw new Error(
            "Unable to save the license issuance and clean up its generated file",
          );
        }
      }
      throw error;
    }
  }

  async findDocumentMine(
    licenseId: string,
    documentId: string,
    ownerId: string,
  ) {
    const document = await this.repository.findDocumentByIdAndOwner(
      licenseId,
      documentId,
      ownerId,
    );
    if (!document) throw new LicenseNotFoundError();
    return document;
  }

  async findVisibleDocument(
    licenseId: string,
    documentId: string,
    userId: string,
    role: UserRole,
  ) {
    if (
      role !== UserRole.TECHNICAL_RESPONSIBLE &&
      role !== UserRole.COORDINATOR &&
      role !== UserRole.SECRETARY &&
      role !== UserRole.ANALYST
    ) {
      throw new LicenseForbiddenError();
    }
    const document = await this.repository.findVisibleDocumentById(
      licenseId,
      documentId,
      userId,
      role,
    );
    if (!document) throw new LicenseNotFoundError();
    return document;
  }

  async findQueuedDocument(licenseId: string, documentId: string) {
    const document = await this.repository.findQueuedDocumentById(
      licenseId,
      documentId,
    );
    if (!document) throw new LicenseNotFoundError();
    return document;
  }

  async findIssuanceQueueDocument(licenseId: string, documentId: string) {
    const document = await this.repository.findIssuanceQueueDocumentById(
      licenseId,
      documentId,
    );
    if (!document) throw new LicenseNotFoundError();
    return document;
  }

  async findAssignedDocument(
    licenseId: string,
    documentId: string,
    analystId: string,
  ) {
    const document = await this.repository.findAssignedDocumentById(
      licenseId,
      documentId,
      analystId,
    );
    if (!document) throw new LicenseNotFoundError();
    return document;
  }

  async findIssuedLicenseForOwner(licenseId: string, ownerId: string) {
    const issuance = await this.repository.findIssuedLicenseByIdAndOwner(
      licenseId,
      ownerId,
    );
    if (!issuance) throw new LicenseNotFoundError();
    return issuance;
  }

  async assignAnalyst(
    licenseId: string,
    analystId: unknown,
    coordinatorId: string,
  ) {
    if (typeof analystId !== "string" || !analystId.trim()) {
      throw new LicenseInputError("A valid analyst ID is required");
    }

    const analyst = await this.repository.findActiveAnalyst(analystId);
    if (!analyst) {
      throw new LicenseInputError("Selected user is not an active analyst");
    }

    const license = await this.repository.assignAnalystToQueuedLicense(
      licenseId,
      analyst.id,
      coordinatorId,
    );
    if (!license) throw new LicenseConflictError();

    return license;
  }
}
