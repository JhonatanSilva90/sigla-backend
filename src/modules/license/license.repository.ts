import {
  LicenseStatus,
  Prisma,
  UserRole,
  type LicenseDocument,
} from "@prisma/client";
import { prisma } from "../../config/prisma";
import type {
  CreateProtocolMetadata,
  CreateTechnicalOpinionInput,
} from "./license.types";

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
  assignedAnalyst: {
    select: {
      id: true,
      name: true,
    },
  },
  technicalOpinions: {
    orderBy: { createdAt: "desc" },
    include: {
      analyst: {
        select: { id: true, name: true },
      },
    },
  },
  tramitations: {
    orderBy: { createdAt: "asc" },
    include: {
      actor: {
        select: { id: true, name: true },
      },
    },
  },
} satisfies Prisma.LicenseInclude;

export type LicenseRecord = Prisma.LicenseGetPayload<{
  include: typeof licenseRelations;
}>;

const technicalOpinionRelations = {
  analyst: { select: { id: true, name: true } },
  license: {
    select: {
      protocolOwnerId: true,
      protocolOwner: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.TechnicalOpinionInclude;

export type TechnicalOpinionRecord = Prisma.TechnicalOpinionGetPayload<{
  include: typeof technicalOpinionRelations;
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

  async findAllAssignedToAnalyst(
    analystId: string,
  ): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: { assignedAnalystId: analystId },
      include: licenseRelations,
      orderBy: { updatedAt: "desc" },
    });
  }

  async findActiveAnalyst(
    analystId: string,
  ): Promise<{ id: string; name: string } | null> {
    return prisma.user.findFirst({
      where: {
        id: analystId,
        role: UserRole.ANALYST,
        active: true,
      },
      select: { id: true, name: true },
    });
  }

  async assignAnalystToQueuedLicense(
    licenseId: string,
    analystId: string,
  ): Promise<LicenseRecord | null> {
    const result = await prisma.license.updateMany({
      where: { id: licenseId, status: LicenseStatus.PROTOCOLADO },
      data: {
        assignedAnalystId: analystId,
        status: LicenseStatus.EM_ANDAMENTO,
      },
    });

    if (result.count === 0) return null;

    return prisma.license.findUnique({
      where: { id: licenseId },
      include: licenseRelations,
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

  async findAssignedByIdAndAnalyst(
    id: string,
    analystId: string,
  ): Promise<LicenseRecord | null> {
    return prisma.license.findFirst({
      where: { id, assignedAnalystId: analystId },
      include: licenseRelations,
    });
  }

  async createTechnicalOpinion(
    licenseId: string,
    analystId: string,
    data: CreateTechnicalOpinionInput,
  ): Promise<TechnicalOpinionRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const license = await transaction.license.findFirst({
        where: {
          id: licenseId,
          assignedAnalystId: analystId,
          status: LicenseStatus.EM_ANDAMENTO,
        },
        select: { id: true },
      });

      if (!license) return null;

      const opinion = await transaction.technicalOpinion.create({
        data: {
          licenseId,
          analystId,
          requesterName: data.requesterName,
          opinionDate: new Date(`${data.opinionDate}T00:00:00.000Z`),
          conclusion: data.conclusion,
          justification: data.justification,
          observations: data.observations,
        },
        include: technicalOpinionRelations,
      });

      const conclusionLabel = {
        FAVORABLE: "Favorável",
        UNFAVORABLE: "Desfavorável",
        CONDITIONAL: "Condicionado",
      }[data.conclusion];

      await transaction.licenseTramitation.create({
        data: {
          licenseId,
          actorId: analystId,
          data: new Date(`${data.opinionDate}T00:00:00.000Z`),
          descricao: `Parecer técnico registrado: ${conclusionLabel}.`,
          orgao: "Análise Técnica",
        },
      });

      return opinion;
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

  async findAssignedDocumentById(
    licenseId: string,
    documentId: string,
    analystId: string,
  ): Promise<LicenseDocument | null> {
    return prisma.licenseDocument.findFirst({
      where: {
        id: documentId,
        licenseId,
        license: { assignedAnalystId: analystId },
      },
    });
  }
}
