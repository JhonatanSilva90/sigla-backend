import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, transactionMock } = vi.hoisted(() => ({
  transactionMock: {
    license: { findFirst: vi.fn() },
    technicalOpinion: { create: vi.fn() },
    licenseTramitation: { create: vi.fn() },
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
    $transaction: vi.fn(),
  },
}));

vi.mock("../../config/prisma", () => ({ prisma: prismaMock }));

import { LicenseStatus } from "@prisma/client";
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
    transactionMock.license.findFirst.mockResolvedValue({ id: "license-1" });
    transactionMock.technicalOpinion.create.mockResolvedValue({
      id: "opinion-1",
    });
    transactionMock.licenseTramitation.create.mockResolvedValue({
      id: "tramitation-1",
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
        where: { status: LicenseStatus.PROTOCOLADO },
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  it("does not resolve queue details or documents after they leave the queue", async () => {
    await repository.findQueuedById("license-1");
    await repository.findQueuedDocumentById("license-1", "document-1");

    expect(prismaMock.license.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "license-1", status: LicenseStatus.PROTOCOLADO },
      }),
    );
    expect(prismaMock.licenseDocument.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "document-1",
          licenseId: "license-1",
          license: { status: LicenseStatus.PROTOCOLADO },
        },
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
        where: { assignedAnalystId: "analyst-1" },
        orderBy: { updatedAt: "desc" },
      }),
    );
    expect(prismaMock.license.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "license-1", assignedAnalystId: "analyst-1" },
      }),
    );
    expect(prismaMock.licenseDocument.findFirst).toHaveBeenCalledWith(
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
    prismaMock.license.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.license.findUnique.mockResolvedValue({ id: "license-1" });

    await repository.assignAnalystToQueuedLicense("license-1", "analyst-1");

    expect(prismaMock.license.updateMany).toHaveBeenCalledWith({
      where: { id: "license-1", status: LicenseStatus.PROTOCOLADO },
      data: {
        assignedAnalystId: "analyst-1",
        status: LicenseStatus.EM_ANDAMENTO,
      },
    });
    expect(prismaMock.license.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "license-1" } }),
    );
  });

  it("does not return a protocol if it was already moved out of the queue", async () => {
    await expect(
      repository.assignAnalystToQueuedLicense("license-1", "analyst-1"),
    ).resolves.toBeNull();

    expect(prismaMock.license.findUnique).not.toHaveBeenCalled();
  });

  it("creates an opinion and its tramitation only for the assigned analyst", async () => {
    const data = {
      requesterName: "Requerente",
      opinionDate: "2026-12-10",
      conclusion: "FAVORABLE" as const,
      justification: "Atende aos requisitos.",
      observations: "Sem ressalvas.",
    };

    await repository.createTechnicalOpinion(
      "license-1",
      "analyst-1",
      data,
    );

    expect(transactionMock.license.findFirst).toHaveBeenCalledWith({
      where: {
        id: "license-1",
        assignedAnalystId: "analyst-1",
        status: LicenseStatus.EM_ANDAMENTO,
      },
      select: { id: true },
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
      }),
    });
  });

  it("does not create an opinion or tramitation for a protocol outside the analyst's assignment", async () => {
    transactionMock.license.findFirst.mockResolvedValue(null);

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
});
