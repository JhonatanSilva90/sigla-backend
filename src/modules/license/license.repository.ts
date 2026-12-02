import {
  LicenseStatus,
  Prisma,
  type LicenseDocument,
} from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { CreateProtocolMetadata } from "./license.types";

const licenseRelations = {
  protocolOwner: {
    select: {
      id: true,
      name: true,
      email: true,
      cpf: true,
    },
  },
  documentos: true,
} satisfies Prisma.LicenseInclude;

export type LicenseRecord = Prisma.LicenseGetPayload<{
  include: typeof licenseRelations;
}>;

export class LicenseRepository {
  async createProtocol(
    ownerId: string,
    processo: string,
    data: CreateProtocolMetadata,
    documents: Array<{
      categoryId: string;
      name: string;
      originalName: string;
      mimeType: string;
      size: number;
      storageKey: string;
    }>,
  ): Promise<LicenseRecord> {
    return prisma.license.create({
      data: {
        processo,
        activityId: data.activityId,
        empreendimento: data.activityName,
        tipoLicenca: data.licenseType,
        dataProtocolo: new Date(`${data.protocolDate}T00:00:00.000Z`),
        descricao: data.description,
        protocolOwner: { connect: { id: ownerId } },
        documentos: { create: documents },
      },
      include: licenseRelations,
    });
  }

  async findAllByOwner(ownerId: string): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: { protocolOwnerId: ownerId },
      include: licenseRelations,
      orderBy: { createdAt: "desc" },
    });
  }

  async findQueue(): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: { status: LicenseStatus.PROTOCOLADO },
      include: licenseRelations,
      orderBy: { createdAt: "desc" },
    });
  }

  async findByIdAndOwner(
    id: string,
    ownerId: string,
  ): Promise<LicenseRecord | null> {
    return prisma.license.findFirst({
      where: { id, protocolOwnerId: ownerId },
      include: licenseRelations,
    });
  }

  async findQueuedById(id: string): Promise<LicenseRecord | null> {
    return prisma.license.findFirst({
      where: { id, status: LicenseStatus.PROTOCOLADO },
      include: licenseRelations,
    });
  }

  async findDocumentByIdAndOwner(
    licenseId: string,
    documentId: string,
    ownerId: string,
  ): Promise<LicenseDocument | null> {
    return prisma.licenseDocument.findFirst({
      where: {
        id: documentId,
        licenseId,
        license: { protocolOwnerId: ownerId },
      },
    });
  }

  async findQueuedDocumentById(
    licenseId: string,
    documentId: string,
  ): Promise<LicenseDocument | null> {
    return prisma.licenseDocument.findFirst({
      where: {
        id: documentId,
        licenseId,
        license: { status: LicenseStatus.PROTOCOLADO },
      },
    });
  }
}
