import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, transactionMock } = vi.hoisted(() => ({
  transactionMock: {
    license: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
    technicalOpinion: { create: vi.fn() },
    licenseTramitation: { create: vi.fn() },
    licenseDocument: { createMany: vi.fn() },
    licenseInspection: { findUnique: vi.fn(), create: vi.fn() },
    licenseIssuance: { create: vi.fn(), update: vi.fn() },
  },
  prismaMock: {
    license: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
    user: { findFirst: vi.fn() },
    licenseDocument: {
      findFirst: vi.fn(),
    },
    licenseIssuance: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("../../config/prisma", () => ({ prisma: prismaMock }));

import { LicenseStatus, UserRole } from "@prisma/client";
import { LicenseRepository } from "./license.repository";

describe("LicenseRepository coordinator queue", () => {
  let repository: LicenseRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.license.findMany.mockResolvedValue([]);
    prismaMock.license.findFirst.mockResolvedValue(null);
    prismaMock.license.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.license.findUnique.mockResolvedValue(null);
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.licenseDocument.findFirst.mockResolvedValue(null);
    prismaMock.licenseIssuance.findFirst.mockResolvedValue(null);
    transactionMock.license.findFirst.mockResolvedValue({
      id: "license-1",
      technicalOpinions: [{ id: "opinion-1", conclusion: "FAVORABLE" }],
    });
    transactionMock.license.updateMany.mockResolvedValue({ count: 0 });
    transactionMock.license.findUnique.mockResolvedValue({ id: "license-1" });
    transactionMock.technicalOpinion.create.mockResolvedValue({
      id: "opinion-1",
    });
    transactionMock.licenseTramitation.create.mockResolvedValue({
      id: "tramitation-1",
    });
    transactionMock.licenseDocument.createMany.mockResolvedValue({ count: 1 });
    transactionMock.licenseInspection.findUnique.mockResolvedValue(null);
    transactionMock.licenseInspection.create.mockResolvedValue({
      id: "inspection-1",
      licenseId: "license-1",
      analystId: "analyst-1",
      technicalOpinionId: "opinion-1",
      inspectionDate: new Date("2026-12-10T00:00:00.000Z"),
      approved: true,
      observations: "",
      createdAt: new Date("2026-12-10T12:00:00.000Z"),
      analyst: { id: "analyst-1", name: "Analista" },
    });
    transactionMock.licenseIssuance.create.mockResolvedValue({
      id: "issuance-1",
    });
    prismaMock.$transaction.mockImplementation(
      (callback: (transaction: typeof transactionMock) => unknown) =>
        callback(transactionMock),
    );
    repository = new LicenseRepository();
  });

  it("lists only protocols waiting for triage in newest-first order", async () => {
    await repository.findQueue();

    expect(prismaMock.license.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: LicenseStatus.PROTOCOLADO, archivedAt: null },
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  it("lists archived licenses separately from active manager records", async () => {
    await repository.findAllForManagers(true);

    expect(prismaMock.license.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { archivedAt: { not: null } },
      }),
    );
  });

  it("does not resolve queue details or documents after they leave the queue", async () => {
    await repository.findQueuedById("license-1");
    await repository.findQueuedDocumentById("license-1", "document-1");

    expect(prismaMock.license.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "license-1",
          status: LicenseStatus.PROTOCOLADO,
          archivedAt: null,
        },
      }),
    );
    expect(prismaMock.licenseDocument.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "document-1",
          licenseId: "license-1",
          license: { status: LicenseStatus.PROTOCOLADO, archivedAt: null },
        },
      }),
    );
  });

  it("only lists licenses with an approved inspection awaiting issuance", async () => {
    await repository.findIssuanceQueue();
    await repository.findReadyForIssuanceById("license-1");

    const issuanceFilter = {
      status: LicenseStatus.VISTORIA,
      archivedAt: null,
      issuance: null,
      inspections: { some: { approved: true } },
    };
    expect(prismaMock.license.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: issuanceFilter }),
    );
    expect(prismaMock.license.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "license-1", ...issuanceFilter },
      }),
    );
  });

  it("only selects active analysts", async () => {
    await repository.findActiveAnalyst("analyst-1");

    expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
      where: {
        id: "analyst-1",
        role: "ANALYST",
        active: true,
      },
      select: { id: true, name: true },
    });
  });

  it("scopes assigned protocols and their documents to the analyst ID", async () => {
    await repository.findAllAssignedToAnalyst("analyst-1");
    await repository.findAssignedByIdAndAnalyst("license-1", "analyst-1");
    await repository.findAssignedDocumentById(
      "license-1",
      "document-1",
      "analyst-1",
    );

    expect(prismaMock.license.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignedAnalystId: "analyst-1", archivedAt: null },
        orderBy: { updatedAt: "desc" },
      }),
    );
    expect(prismaMock.license.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "license-1",
          assignedAnalystId: "analyst-1",
          archivedAt: null,
        },
      }),
    );
    expect(prismaMock.licenseDocument.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "document-1",
          licenseId: "license-1",
          license: { assignedAnalystId: "analyst-1", archivedAt: null },
        },
      }),
    );
  });

  it("scopes general document downloads to the owner or assigned analyst", async () => {
    await repository.findVisibleDocumentById(
      "license-1",
      "document-1",
      "owner-1",
      UserRole.TECHNICAL_RESPONSIBLE,
    );
    await repository.findVisibleDocumentById(
      "license-1",
      "document-1",
      "analyst-1",
      UserRole.ANALYST,
    );

    expect(prismaMock.licenseDocument.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          id: "document-1",
          licenseId: "license-1",
          license: { protocolOwnerId: "owner-1" },
        },
      }),
    );
    expect(prismaMock.licenseDocument.findFirst).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: {
          id: "document-1",
          licenseId: "license-1",
          license: { assignedAnalystId: "analyst-1" },
        },
      }),
    );
  });

  it("atomically assigns an analyst and advances a queued protocol", async () => {
    transactionMock.license.updateMany.mockResolvedValue({ count: 1 });

    await repository.assignAnalystToQueuedLicense(
      "license-1",
      "analyst-1",
      "coordinator-1",
    );

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: {
        id: "license-1",
        status: LicenseStatus.PROTOCOLADO,
        archivedAt: null,
      },
      data: {
        assignedAnalystId: "analyst-1",
        status: LicenseStatus.EM_ANDAMENTO,
      },
    });
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "coordinator-1",
        statusAnterior: LicenseStatus.PROTOCOLADO,
        statusNovo: LicenseStatus.EM_ANDAMENTO,
      }),
    });
    expect(transactionMock.license.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "license-1" } }),
    );
  });

  it("does not return a protocol if it was already moved out of the queue", async () => {
    await expect(
      repository.assignAnalystToQueuedLicense(
        "license-1",
        "analyst-1",
        "coordinator-1",
      ),
    ).resolves.toBeNull();

    expect(transactionMock.license.findUnique).not.toHaveBeenCalled();
  });

  it("persists an issuance and status transition atomically", async () => {
    transactionMock.license.updateMany.mockResolvedValue({ count: 1 });
    const issuance = {
      issuedById: "coordinator-1",
      numeroControle: "SIGLA-LIC-2026-ABCDEF012345",
      dataEmissao: "2026-12-10",
      validade: "2028-12-10",
      storageKey: "license.pdf",
      fileName: "licenca.pdf",
      fileSize: 1024,
    };

    await repository.issueLicense("license-1", issuance);

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: {
        id: "license-1",
        status: LicenseStatus.VISTORIA,
        archivedAt: null,
        issuance: null,
        inspections: { some: { approved: true } },
      },
      data: { status: LicenseStatus.LICENCIADA },
    });
    expect(transactionMock.licenseIssuance.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        licenseId: "license-1",
        issuedById: "coordinator-1",
        numeroControle: issuance.numeroControle,
        storageKey: "license.pdf",
      }),
    });
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "coordinator-1",
        statusAnterior: LicenseStatus.VISTORIA,
        statusNovo: LicenseStatus.LICENCIADA,
      }),
    });
  });

  it("limits issued-license downloads to the protocol owner", async () => {
    await repository.findIssuedLicenseByIdAndOwner("license-1", "owner-1");

    expect(prismaMock.licenseIssuance.findFirst).toHaveBeenCalledWith({
      where: {
        licenseId: "license-1",
        license: { protocolOwnerId: "owner-1" },
      },
    });
  });

  it("creates an opinion and its tramitation only for the assigned analyst", async () => {
    const data = {
      requesterName: "Requerente",
      opinionDate: "2026-12-10",
      conclusion: "FAVORABLE" as const,
      justification: "Atende aos requisitos.",
      observations: "Sem ressalvas.",
    };
    transactionMock.license.updateMany.mockResolvedValue({ count: 1 });

    await repository.createTechnicalOpinion(
      "license-1",
      "analyst-1",
      data,
    );

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: {
        id: "license-1",
        assignedAnalystId: "analyst-1",
        status: LicenseStatus.EM_ANDAMENTO,
        archivedAt: null,
      },
      data: { status: LicenseStatus.VISTORIA },
    });
    expect(transactionMock.technicalOpinion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          licenseId: "license-1",
          analystId: "analyst-1",
          opinionDate: new Date("2026-12-10T00:00:00.000Z"),
        }),
      }),
    );
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        licenseId: "license-1",
        actorId: "analyst-1",
        descricao: "Parecer técnico registrado: Favorável.",
        orgao: "Análise Técnica",
        statusAnterior: LicenseStatus.EM_ANDAMENTO,
        statusNovo: LicenseStatus.VISTORIA,
      }),
    });
  });

  it("does not create an opinion or tramitation for a protocol outside the analyst's assignment", async () => {
    transactionMock.license.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      repository.createTechnicalOpinion("license-1", "other-analyst", {
        requesterName: "Requerente",
        opinionDate: "2026-12-10",
        conclusion: "FAVORABLE",
        justification: "Atende aos requisitos.",
        observations: "",
      }),
    ).resolves.toBeNull();

    expect(transactionMock.technicalOpinion.create).not.toHaveBeenCalled();
    expect(transactionMock.licenseTramitation.create).not.toHaveBeenCalled();
  });

  it.each(["CONDITIONAL", "UNFAVORABLE"] as const)(
    "moves a %s opinion to notification pendencies",
    async (conclusion) => {
      transactionMock.license.updateMany.mockResolvedValueOnce({ count: 1 });

      await repository.createTechnicalOpinion("license-1", "analyst-1", {
        requesterName: "Requerente",
        opinionDate: "2026-12-10",
        conclusion,
        justification: "Requisitos não atendidos.",
        observations: "",
      });

      expect(transactionMock.license.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: LicenseStatus.NOTIFICACAO_PENDENCIAS },
        }),
      );
    },
  );

  it("returns a notified protocol to analysis after owner documents are added", async () => {
    transactionMock.license.updateMany.mockResolvedValueOnce({ count: 1 });

    await repository.addRequiredDocuments("license-1", "owner-1", [
      {
        categoryId: "COMPLEMENTACAO",
        name: "Complemento",
        originalName: "complemento.pdf",
        mimeType: "application/pdf",
        size: 1024,
        storageKey: "stored-complemento.pdf",
      },
    ]);

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: {
        id: "license-1",
        protocolOwnerId: "owner-1",
        status: LicenseStatus.NOTIFICACAO_PENDENCIAS,
        archivedAt: null,
      },
      data: { status: LicenseStatus.EM_ANDAMENTO },
    });
    expect(transactionMock.licenseDocument.createMany).toHaveBeenCalledOnce();
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "owner-1",
        statusAnterior: LicenseStatus.NOTIFICACAO_PENDENCIAS,
        statusNovo: LicenseStatus.EM_ANDAMENTO,
      }),
    });
  });

  it("records the inspection outcome and moves a rejected inspection to pendencies", async () => {
    transactionMock.license.updateMany.mockResolvedValueOnce({ count: 1 });

    await repository.recordInspection("license-1", "analyst-1", {
      inspectionDate: "2026-12-10",
      approved: false,
      observations: "Ajustar acesso.",
    });

    expect(transactionMock.license.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "license-1",
          assignedAnalystId: "analyst-1",
          status: LicenseStatus.VISTORIA,
          archivedAt: null,
        },
      }),
    );
    expect(transactionMock.licenseInspection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          technicalOpinionId: "opinion-1",
          approved: false,
        }),
      }),
    );
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        statusAnterior: LicenseStatus.VISTORIA,
        statusNovo: LicenseStatus.NOTIFICACAO_PENDENCIAS,
      }),
    });
  });

  it("keeps an approved inspection at VISTORIA until license issuance", async () => {
    transactionMock.license.updateMany.mockResolvedValueOnce({ count: 1 });

    await repository.recordInspection("license-1", "analyst-1", {
      inspectionDate: "2026-12-10",
      approved: true,
      observations: "Aprovada.",
    });

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: {
        id: "license-1",
        assignedAnalystId: "analyst-1",
        status: LicenseStatus.VISTORIA,
        archivedAt: null,
      },
      data: { status: LicenseStatus.VISTORIA },
    });
  });

  it("archives licenses reversibly and records a tramitation without changing status", async () => {
    transactionMock.license.findFirst.mockResolvedValueOnce({
      status: LicenseStatus.EM_ANDAMENTO,
    });
    transactionMock.license.updateMany.mockResolvedValueOnce({ count: 1 });

    await repository.setArchived("license-1", "coordinator-1", true);

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: { id: "license-1", archivedAt: null },
      data: {
        archivedAt: expect.any(Date),
        archivedById: "coordinator-1",
      },
    });
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        descricao: "Processo arquivado.",
        statusAnterior: LicenseStatus.EM_ANDAMENTO,
        statusNovo: LicenseStatus.EM_ANDAMENTO,
      }),
    });
  });

  it("restores only archived licenses and clears their archival metadata", async () => {
    transactionMock.license.findFirst.mockResolvedValueOnce({
      status: LicenseStatus.LICENCIADA,
    });
    transactionMock.license.updateMany.mockResolvedValueOnce({ count: 1 });

    await repository.setArchived("license-1", "coordinator-1", false);

    expect(transactionMock.license.updateMany).toHaveBeenCalledWith({
      where: { id: "license-1", archivedAt: { not: null } },
      data: { archivedAt: null, archivedById: null },
    });
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        descricao: "Processo restaurado.",
        statusAnterior: LicenseStatus.LICENCIADA,
        statusNovo: LicenseStatus.LICENCIADA,
      }),
    });
  });

  it("records administrative tramitation without changing the license status", async () => {
    transactionMock.license.findFirst.mockResolvedValueOnce({
      status: LicenseStatus.EM_ANDAMENTO,
    });

    await repository.registerAdministrativeTramitation(
      "license-1",
      "coordinator-1",
      {
        data: "2026-12-10",
        orgao: "Coordenação",
        descricao: "Documentação conferida.",
      },
    );

    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "coordinator-1",
        data: new Date("2026-12-10T00:00:00.000Z"),
        statusAnterior: LicenseStatus.EM_ANDAMENTO,
        statusNovo: LicenseStatus.EM_ANDAMENTO,
      }),
    });
    expect(transactionMock.license.updateMany).not.toHaveBeenCalled();
  });

  it("updates validity and the matching generated PDF metadata atomically", async () => {
    transactionMock.license.findFirst.mockResolvedValueOnce({
      status: LicenseStatus.LICENCIADA,
      issuance: {
        dataEmissao: new Date("2026-12-10T00:00:00.000Z"),
      },
    });

    await repository.updateLicense(
      "license-1",
      "coordinator-1",
      "Coordenação",
      { validade: "2028-12-10" },
      undefined,
      {
        validade: "2028-12-10",
        storageKey: "new-license.pdf",
        fileName: "licenca.pdf",
        fileSize: 2048,
      },
    );

    expect(transactionMock.licenseIssuance.update).toHaveBeenCalledWith({
      where: { licenseId: "license-1" },
      data: {
        validade: new Date("2028-12-10T00:00:00.000Z"),
        storageKey: "new-license.pdf",
        fileName: "licenca.pdf",
        fileSize: 2048,
      },
    });
    expect(transactionMock.licenseTramitation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        statusAnterior: LicenseStatus.LICENCIADA,
        statusNovo: LicenseStatus.LICENCIADA,
      }),
    });
  });
});
