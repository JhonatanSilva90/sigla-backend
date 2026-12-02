import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { OpinionConclusion } from "@prisma/client";
import path from "node:path";
import {
  LicenseConflictError,
  LicenseInputError,
  LicenseNotFoundError,
} from "./license.errors";
import { LicenseRepository } from "./license.repository";
import type {
  CreateInspectionInput,
  CreateProtocolMetadata,
  CreateTechnicalOpinionInput,
  RequiredDocumentMetadata,
} from "./license.types";

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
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

  async listQueue() {
    return this.repository.findQueue();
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

  async findQueuedDocument(licenseId: string, documentId: string) {
    const document = await this.repository.findQueuedDocumentById(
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
