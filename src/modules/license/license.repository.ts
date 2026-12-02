import {
  LicenseStatus,
  Prisma,
  UserRole,
  type LicenseDocument,
} from "@prisma/client";
import { prisma } from "../../config/prisma";
import type {
  CreateInspectionInput,
  RegisterAdministrativeTramitationInput,
  LicenseIssuanceFile,
  UpdatedLicenseIssuanceFile,
  UpdateLicenseInput,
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
  inspections: {
    orderBy: { createdAt: "desc" },
    include: {
      analyst: {
        select: { id: true, name: true },
      },
    },
  },
  issuance: {
    include: {
      issuedBy: {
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

const inspectionRelations = {
  analyst: { select: { id: true, name: true } },
} satisfies Prisma.LicenseInspectionInclude;

export type LicenseInspectionRecord = Prisma.LicenseInspectionGetPayload<{
  include: typeof inspectionRelations;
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

  async findAllByOwner(
    ownerId: string,
    archived = false,
  ): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: {
        protocolOwnerId: ownerId,
        archivedAt: archived ? { not: null } : null,
      },
      include: licenseRelations,
      orderBy: { createdAt: "desc" },
    });
  }

  async findAllForManagers(archived = false): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: { archivedAt: archived ? { not: null } : null },
      include: licenseRelations,
      orderBy: { createdAt: "desc" },
    });
  }

  async findQueue(): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: { status: LicenseStatus.PROTOCOLADO, archivedAt: null },
      include: licenseRelations,
      orderBy: { createdAt: "desc" },
    });
  }

  async findIssuanceQueue(): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: {
        status: LicenseStatus.VISTORIA,
        archivedAt: null,
        issuance: null,
        inspections: { some: { approved: true } },
      },
      include: licenseRelations,
      orderBy: { updatedAt: "desc" },
    });
  }

  async findAllAssignedToAnalyst(
    analystId: string,
    archived = false,
  ): Promise<LicenseRecord[]> {
    return prisma.license.findMany({
      where: {
        assignedAnalystId: analystId,
        archivedAt: archived ? { not: null } : null,
      },
      include: licenseRelations,
      orderBy: { updatedAt: "desc" },
    });
  }

  async findById(id: string): Promise<LicenseRecord | null> {
    return prisma.license.findUnique({
      where: { id },
      include: licenseRelations,
    });
  }

  async findVisibleDocumentById(
    licenseId: string,
    documentId: string,
    userId: string,
    role: UserRole,
  ): Promise<LicenseDocument | null> {
    let licenseFilter: Prisma.LicenseWhereInput = {};
    switch (role) {
      case UserRole.TECHNICAL_RESPONSIBLE:
        licenseFilter = { protocolOwnerId: userId };
        break;
      case UserRole.ANALYST:
        licenseFilter = { assignedAnalystId: userId };
        break;
      case UserRole.COORDINATOR:
      case UserRole.SECRETARY:
        break;
      default:
        return null;
    }

    return prisma.licenseDocument.findFirst({
      where: {
        id: documentId,
        licenseId,
        license: licenseFilter,
      },
    });
  }

  async updateLicense(
    id: string,
    actorId: string,
    orgao: string,
    input: UpdateLicenseInput,
    ownerId?: string,
    updatedIssuance?: UpdatedLicenseIssuanceFile,
  ): Promise<LicenseRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const where: Prisma.LicenseWhereInput = {
        id,
        archivedAt: null,
        ...(ownerId
          ? {
              protocolOwnerId: ownerId,
              status: LicenseStatus.PROTOCOLADO,
            }
          : {}),
      };
      const current = await transaction.license.findFirst({
        where,
        include: { issuance: true },
      });
      if (!current) return null;

      const issuanceValidity = input.validade
        ? new Date(`${input.validade}T00:00:00.000Z`)
        : null;
      if (
        issuanceValidity &&
        (!current.issuance ||
          issuanceValidity <= current.issuance.dataEmissao ||
          !updatedIssuance)
      ) {
        return null;
      }
      const updatedIssuanceValidity = updatedIssuance
        ? new Date(`${updatedIssuance.validade}T00:00:00.000Z`)
        : null;
      if (
        updatedIssuanceValidity &&
        (!current.issuance ||
          updatedIssuanceValidity <= current.issuance.dataEmissao)
      ) {
        return null;
      }

      const licenseData: Prisma.LicenseUpdateInput = {};
      if (input.empreendimento !== undefined) {
        licenseData.empreendimento = input.empreendimento;
      }
      if (input.tipoLicenca !== undefined) {
        licenseData.tipoLicenca = input.tipoLicenca;
      }
      if (input.descricao !== undefined) licenseData.descricao = input.descricao;

      if (Object.keys(licenseData).length > 0) {
        await transaction.license.update({
          where: { id },
          data: licenseData,
        });
      }
      if (updatedIssuance && updatedIssuanceValidity) {
        await transaction.licenseIssuance.update({
          where: { licenseId: id },
          data: {
            validade: updatedIssuanceValidity,
            storageKey: updatedIssuance.storageKey,
            fileName: updatedIssuance.fileName,
            fileSize: updatedIssuance.fileSize,
          },
        });
      }

      await transaction.licenseTramitation.create({
        data: {
          licenseId: id,
          actorId,
          data: new Date(),
          descricao: ownerId
            ? "Dados do protocolo atualizados pelo responsável técnico."
            : "Dados administrativos da licença atualizados.",
          orgao,
          statusAnterior: current.status,
          statusNovo: current.status,
        },
      });

      return transaction.license.findUnique({
        where: { id },
        include: licenseRelations,
      });
    });
  }

  async registerAdministrativeTramitation(
    licenseId: string,
    actorId: string,
    input: RegisterAdministrativeTramitationInput,
  ): Promise<LicenseRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const license = await transaction.license.findFirst({
        where: { id: licenseId, archivedAt: null },
        select: { status: true },
      });
      if (!license) return null;

      await transaction.licenseTramitation.create({
        data: {
          licenseId,
          actorId,
          data: new Date(`${input.data}T00:00:00.000Z`),
          orgao: input.orgao,
          descricao: input.descricao,
          statusAnterior: license.status,
          statusNovo: license.status,
        },
      });

      return transaction.license.findUnique({
        where: { id: licenseId },
        include: licenseRelations,
      });
    });
  }

  async setArchived(
    id: string,
    actorId: string,
    archived: boolean,
    ownerId?: string,
  ): Promise<LicenseRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const where: Prisma.LicenseWhereInput = {
        id,
        archivedAt: archived ? null : { not: null },
        ...(ownerId ? { protocolOwnerId: ownerId } : {}),
      };
      const current = await transaction.license.findFirst({
        where,
        select: { status: true },
      });
      if (!current) return null;

      const result = await transaction.license.updateMany({
        where,
        data: archived
          ? { archivedAt: new Date(), archivedById: actorId }
          : { archivedAt: null, archivedById: null },
      });
      if (result.count === 0) return null;

      await transaction.licenseTramitation.create({
        data: {
          licenseId: id,
          actorId,
          data: new Date(),
          descricao: archived ? "Processo arquivado." : "Processo restaurado.",
          orgao: ownerId ? "Responsável Técnico" : "Coordenação",
          statusAnterior: current.status,
          statusNovo: current.status,
        },
      });

      return transaction.license.findUnique({
        where: { id },
        include: licenseRelations,
      });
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
    coordinatorId: string,
  ): Promise<LicenseRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const result = await transaction.license.updateMany({
        where: {
          id: licenseId,
          status: LicenseStatus.PROTOCOLADO,
          archivedAt: null,
        },
        data: {
          assignedAnalystId: analystId,
          status: LicenseStatus.EM_ANDAMENTO,
        },
      });

      if (result.count === 0) return null;

      await transaction.licenseTramitation.create({
        data: {
          licenseId,
          actorId: coordinatorId,
          data: new Date(),
          descricao: "Protocolo atribuído ao analista para análise técnica.",
          orgao: "Coordenação",
          statusAnterior: LicenseStatus.PROTOCOLADO,
          statusNovo: LicenseStatus.EM_ANDAMENTO,
        },
      });

      return transaction.license.findUnique({
        where: { id: licenseId },
        include: licenseRelations,
      });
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
      where: { id, status: LicenseStatus.PROTOCOLADO, archivedAt: null },
      include: licenseRelations,
    });
  }

  async findReadyForIssuanceById(id: string): Promise<LicenseRecord | null> {
    return prisma.license.findFirst({
      where: {
        id,
        status: LicenseStatus.VISTORIA,
        archivedAt: null,
        issuance: null,
        inspections: { some: { approved: true } },
      },
      include: licenseRelations,
    });
  }

  async findAssignedByIdAndAnalyst(
    id: string,
    analystId: string,
  ): Promise<LicenseRecord | null> {
    return prisma.license.findFirst({
      where: { id, assignedAnalystId: analystId, archivedAt: null },
      include: licenseRelations,
    });
  }

  async createTechnicalOpinion(
    licenseId: string,
    analystId: string,
    data: CreateTechnicalOpinionInput,
  ): Promise<TechnicalOpinionRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const nextStatus =
        data.conclusion === "FAVORABLE"
          ? LicenseStatus.VISTORIA
          : LicenseStatus.NOTIFICACAO_PENDENCIAS;
      const update = await transaction.license.updateMany({
        where: {
          id: licenseId,
          assignedAnalystId: analystId,
          status: LicenseStatus.EM_ANDAMENTO,
          archivedAt: null,
        },
        data: { status: nextStatus },
      });

      if (update.count === 0) return null;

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
          statusAnterior: LicenseStatus.EM_ANDAMENTO,
          statusNovo: nextStatus,
        },
      });

      return opinion;
    });
  }

  async addRequiredDocuments(
    licenseId: string,
    ownerId: string,
    documents: Array<{
      categoryId: string;
      name: string;
      originalName: string;
      mimeType: string;
      size: number;
      storageKey: string;
    }>,
  ): Promise<LicenseRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const update = await transaction.license.updateMany({
        where: {
          id: licenseId,
          protocolOwnerId: ownerId,
          status: LicenseStatus.NOTIFICACAO_PENDENCIAS,
          archivedAt: null,
        },
        data: { status: LicenseStatus.EM_ANDAMENTO },
      });
      if (update.count === 0) return null;

      await transaction.licenseDocument.createMany({
        data: documents.map((document) => ({ ...document, licenseId })),
      });
      await transaction.licenseTramitation.create({
        data: {
          licenseId,
          actorId: ownerId,
          data: new Date(),
          descricao: "Documentos complementares enviados pelo responsável técnico.",
          orgao: "Responsável Técnico",
          statusAnterior: LicenseStatus.NOTIFICACAO_PENDENCIAS,
          statusNovo: LicenseStatus.EM_ANDAMENTO,
        },
      });

      return transaction.license.findUnique({
        where: { id: licenseId },
        include: licenseRelations,
      });
    });
  }

  async recordInspection(
    licenseId: string,
    analystId: string,
    data: CreateInspectionInput,
  ): Promise<LicenseInspectionRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const license = await transaction.license.findFirst({
        where: {
          id: licenseId,
          assignedAnalystId: analystId,
          status: LicenseStatus.VISTORIA,
          archivedAt: null,
        },
        select: {
          id: true,
          technicalOpinions: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, conclusion: true },
          },
        },
      });
      const latestOpinion = license?.technicalOpinions[0];
      if (!latestOpinion || latestOpinion.conclusion !== "FAVORABLE") {
        return null;
      }

      const priorInspection = await transaction.licenseInspection.findUnique({
        where: { technicalOpinionId: latestOpinion.id },
        select: { id: true },
      });
      if (priorInspection) return null;

      const nextStatus = data.approved
        ? LicenseStatus.VISTORIA
        : LicenseStatus.NOTIFICACAO_PENDENCIAS;
      const update = await transaction.license.updateMany({
        where: {
          id: licenseId,
          assignedAnalystId: analystId,
          status: LicenseStatus.VISTORIA,
          archivedAt: null,
        },
        data: { status: nextStatus },
      });
      if (update.count === 0) return null;

      const inspection = await transaction.licenseInspection.create({
        data: {
          licenseId,
          analystId,
          technicalOpinionId: latestOpinion.id,
          inspectionDate: new Date(`${data.inspectionDate}T00:00:00.000Z`),
          approved: data.approved,
          observations: data.observations,
        },
        include: inspectionRelations,
      });

      await transaction.licenseTramitation.create({
        data: {
          licenseId,
          actorId: analystId,
          data: new Date(`${data.inspectionDate}T00:00:00.000Z`),
          descricao: data.approved
            ? `Vistoria aprovada. ${data.observations}`.trim()
            : `Vistoria reprovada; documentos complementares solicitados. ${data.observations}`.trim(),
          orgao: "Análise Técnica",
          statusAnterior: LicenseStatus.VISTORIA,
          statusNovo: nextStatus,
        },
      });

      return inspection;
    });
  }

  async issueLicense(
    licenseId: string,
    issuance: LicenseIssuanceFile,
  ): Promise<LicenseRecord | null> {
    return prisma.$transaction(async (transaction) => {
      const update = await transaction.license.updateMany({
        where: {
          id: licenseId,
          status: LicenseStatus.VISTORIA,
          archivedAt: null,
          issuance: null,
          inspections: { some: { approved: true } },
        },
        data: { status: LicenseStatus.LICENCIADA },
      });
      if (update.count === 0) return null;

      await transaction.licenseIssuance.create({
        data: {
          licenseId,
          issuedById: issuance.issuedById,
          numeroControle: issuance.numeroControle,
          dataEmissao: new Date(`${issuance.dataEmissao}T00:00:00.000Z`),
          validade: new Date(`${issuance.validade}T00:00:00.000Z`),
          storageKey: issuance.storageKey,
          fileName: issuance.fileName,
          fileSize: issuance.fileSize,
        },
      });
      await transaction.licenseTramitation.create({
        data: {
          licenseId,
          actorId: issuance.issuedById,
          data: new Date(`${issuance.dataEmissao}T00:00:00.000Z`),
          descricao: `Licença ${issuance.numeroControle} emitida; validade até ${issuance.validade}.`,
          orgao: "Coordenação",
          statusAnterior: LicenseStatus.VISTORIA,
          statusNovo: LicenseStatus.LICENCIADA,
        },
      });

      return transaction.license.findUnique({
        where: { id: licenseId },
        include: licenseRelations,
      });
    });
  }

  async findIssuedLicenseByIdAndOwner(
    licenseId: string,
    ownerId: string,
  ) {
    return prisma.licenseIssuance.findFirst({
      where: {
        licenseId,
        license: { protocolOwnerId: ownerId },
      },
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
        license: { status: LicenseStatus.PROTOCOLADO, archivedAt: null },
      },
    });
  }

  async findIssuanceQueueDocumentById(
    licenseId: string,
    documentId: string,
  ): Promise<LicenseDocument | null> {
    return prisma.licenseDocument.findFirst({
      where: {
        id: documentId,
        licenseId,
        license: {
          status: LicenseStatus.VISTORIA,
          archivedAt: null,
          issuance: null,
          inspections: { some: { approved: true } },
        },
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
        license: { assignedAnalystId: analystId, archivedAt: null },
      },
    });
  }
}
