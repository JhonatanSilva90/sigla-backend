import { Readable } from "node:stream";
import type { Express } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { repository } = vi.hoisted(() => ({
  repository: {
    createProtocol: vi.fn(),
    findAllByOwner: vi.fn(),
    findAllAssignedToAnalyst: vi.fn(),
    findQueue: vi.fn(),
    findByIdAndOwner: vi.fn(),
    findAssignedByIdAndAnalyst: vi.fn(),
    findQueuedById: vi.fn(),
    findDocumentByIdAndOwner: vi.fn(),
    findAssignedDocumentById: vi.fn(),
    findQueuedDocumentById: vi.fn(),
    findActiveAnalyst: vi.fn(),
    assignAnalystToQueuedLicense: vi.fn(),
    createTechnicalOpinion: vi.fn(),
    addRequiredDocuments: vi.fn(),
    recordInspection: vi.fn(),
  },
}));

vi.mock("./license.repository", () => ({
  LicenseRepository: class {
    constructor() {
      Object.assign(this, repository);
    }
  },
}));

import { LicenseInputError, LicenseNotFoundError } from "./license.errors";
import { LicenseService } from "./license.service";
import type { CreateProtocolMetadata } from "./license.types";

const metadata: CreateProtocolMetadata = {
  activityId: "activity-1",
  activityName: "Atividade de teste",
  licenseType: "Licença Prévia",
  protocolDate: "2026-12-01",
  description: "Descrição do protocolo",
  documents: [{ categoryId: "doc-1", name: "Documento obrigatório" }],
};

function uploadedFile(): Express.Multer.File {
  return {
    fieldname: "documents",
    originalname: "documento.pdf",
    encoding: "7bit",
    mimetype: "application/pdf",
    size: 1024,
    destination: "/tmp/uploads",
    filename: "stored-file.pdf",
    path: "/tmp/uploads/stored-file.pdf",
    stream: Readable.from([]),
  };
}

describe("LicenseService", () => {
  let service: LicenseService;

  beforeEach(() => {
    vi.clearAllMocks();
    repository.createProtocol.mockResolvedValue({ id: "license-1" });
    repository.findAllByOwner.mockResolvedValue([]);
    repository.findAllAssignedToAnalyst.mockResolvedValue([]);
    repository.findQueue.mockResolvedValue([]);
    repository.findByIdAndOwner.mockResolvedValue({ id: "license-1" });
    repository.findAssignedByIdAndAnalyst.mockResolvedValue({
      id: "license-1",
    });
    repository.findQueuedById.mockResolvedValue({ id: "license-1" });
    repository.findDocumentByIdAndOwner.mockResolvedValue({
      id: "document-1",
    });
    repository.findQueuedDocumentById.mockResolvedValue({ id: "document-1" });
    repository.findAssignedDocumentById.mockResolvedValue({
      id: "document-1",
    });
    repository.findActiveAnalyst.mockResolvedValue({
      id: "analyst-1",
      name: "Analista",
    });
    repository.assignAnalystToQueuedLicense.mockResolvedValue({
      id: "license-1",
      status: "EM_ANDAMENTO",
    });
    repository.createTechnicalOpinion.mockResolvedValue({ id: "opinion-1" });
    repository.addRequiredDocuments.mockResolvedValue({ id: "license-1" });
    repository.recordInspection.mockResolvedValue({ id: "inspection-1" });
    service = new LicenseService();
  });

  it("creates a uniquely numbered protocol under the authenticated owner", async () => {
    const file = uploadedFile();

    await service.createProtocol("owner-1", metadata, [file]);

    expect(repository.createProtocol).toHaveBeenCalledWith(
      "owner-1",
      expect.stringMatching(/^SIGLA-2026-[A-F0-9]{16}$/),
      metadata,
      [
        {
          categoryId: "doc-1",
          name: "Documento obrigatório",
          originalName: "documento.pdf",
          mimeType: "application/pdf",
          size: 1024,
          storageKey: "stored-file.pdf",
        },
      ],
    );
  });

  it("rejects malformed dates and mismatched document metadata", async () => {
    await expect(
      service.createProtocol(
        "owner-1",
        { ...metadata, protocolDate: "2026-02-30" },
        [uploadedFile()],
      ),
    ).rejects.toBeInstanceOf(LicenseInputError);

    await expect(
      service.createProtocol("owner-1", metadata, []),
    ).rejects.toBeInstanceOf(LicenseInputError);

    expect(repository.createProtocol).not.toHaveBeenCalled();
  });

  it("lists protocols only for the authenticated owner", async () => {
    await service.listMine("owner-1");

    expect(repository.findAllByOwner).toHaveBeenCalledWith("owner-1");
  });

  it("lists and resolves only protocols assigned to the authenticated analyst", async () => {
    await service.listAssigned("analyst-1");
    expect(repository.findAllAssignedToAnalyst).toHaveBeenCalledWith(
      "analyst-1",
    );

    repository.findAssignedByIdAndAnalyst.mockResolvedValue(null);
    await expect(
      service.findAssignedById("license-1", "other-analyst"),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);

    repository.findAssignedDocumentById.mockResolvedValue(null);
    await expect(
      service.findAssignedDocument(
        "license-1",
        "document-1",
        "other-analyst",
      ),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);
  });

  it("lists the coordinator queue and only resolves protocols still awaiting triage", async () => {
    await service.listQueue();
    expect(repository.findQueue).toHaveBeenCalledOnce();

    repository.findQueuedById.mockResolvedValue(null);
    await expect(service.findQueuedById("license-1")).rejects.toBeInstanceOf(
      LicenseNotFoundError,
    );
    repository.findQueuedDocumentById.mockResolvedValue(null);
    await expect(
      service.findQueuedDocument("license-1", "document-1"),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);
  });

  it("assigns an active analyst and rejects invalid analysts or protocols outside the queue", async () => {
    await service.assignAnalyst("license-1", "analyst-1", "coordinator-1");

    expect(repository.findActiveAnalyst).toHaveBeenCalledWith("analyst-1");
    expect(repository.assignAnalystToQueuedLicense).toHaveBeenCalledWith(
      "license-1",
      "analyst-1",
      "coordinator-1",
    );

    await expect(
      service.assignAnalyst("license-1", "  ", "coordinator-1"),
    ).rejects.toBeInstanceOf(LicenseInputError);
    expect(repository.findActiveAnalyst).toHaveBeenCalledTimes(1);

    repository.findActiveAnalyst.mockResolvedValue(null);
    await expect(
      service.assignAnalyst(
        "license-1",
        "inactive-analyst",
        "coordinator-1",
      ),
    ).rejects.toBeInstanceOf(LicenseInputError);

    repository.findActiveAnalyst.mockResolvedValue({
      id: "analyst-1",
      name: "Analista",
    });
    repository.assignAnalystToQueuedLicense.mockResolvedValue(null);
    await expect(
      service.assignAnalyst("license-1", "analyst-1", "coordinator-1"),
    ).rejects.toThrow("Protocol is no longer awaiting triage");
  });

  it("validates document responses and inspection outcomes", async () => {
    const file = uploadedFile();
    await service.addRequiredDocuments(
      "license-1",
      "owner-1",
      [{ categoryId: "COMPLEMENTACAO", name: "Complemento" }],
      [file],
    );
    expect(repository.addRequiredDocuments).toHaveBeenCalledWith(
      "license-1",
      "owner-1",
      [
        {
          categoryId: "COMPLEMENTACAO",
          name: "Complemento",
          originalName: "documento.pdf",
          mimeType: "application/pdf",
          size: 1024,
          storageKey: "stored-file.pdf",
        },
      ],
    );

    await expect(
      service.addRequiredDocuments("license-1", "owner-1", [], []),
    ).rejects.toBeInstanceOf(LicenseInputError);

    await service.recordInspection("license-1", "analyst-1", {
      inspectionDate: "2026-12-10",
      approved: true,
      observations: "",
    });
    expect(repository.recordInspection).toHaveBeenCalledWith(
      "license-1",
      "analyst-1",
      {
        inspectionDate: "2026-12-10",
        approved: true,
        observations: "",
      },
    );

    await expect(
      service.recordInspection("license-1", "analyst-1", {
        inspectionDate: "2026-02-30",
        approved: true,
      }),
    ).rejects.toBeInstanceOf(LicenseInputError);
  });

  it("validates and stores a technical opinion for the authenticated analyst", async () => {
    const input = {
      requesterName: "  Requerente  ",
      opinionDate: "2026-12-10",
      conclusion: "FAVORABLE",
      justification: "  Atende aos requisitos.  ",
      observations: "  Sem ressalvas.  ",
    };

    await service.createTechnicalOpinion("license-1", "analyst-1", input);

    expect(repository.createTechnicalOpinion).toHaveBeenCalledWith(
      "license-1",
      "analyst-1",
      {
        requesterName: "Requerente",
        opinionDate: "2026-12-10",
        conclusion: "FAVORABLE",
        justification: "Atende aos requisitos.",
        observations: "Sem ressalvas.",
      },
    );
  });

  it("rejects malformed technical opinions and protocols not assigned to the analyst", async () => {
    await expect(
      service.createTechnicalOpinion("license-1", "analyst-1", {
        requesterName: "Requerente",
        opinionDate: "2026-02-30",
        conclusion: "FAVORABLE",
        justification: "Justificativa",
      }),
    ).rejects.toBeInstanceOf(LicenseInputError);

    await expect(
      service.createTechnicalOpinion("license-1", "analyst-1", {
        requesterName: "Requerente",
        opinionDate: "2026-12-10",
        conclusion: "UNKNOWN",
        justification: "Justificativa",
      }),
    ).rejects.toBeInstanceOf(LicenseInputError);

    expect(repository.createTechnicalOpinion).not.toHaveBeenCalled();

    repository.createTechnicalOpinion.mockResolvedValue(null);
    await expect(
      service.createTechnicalOpinion("license-1", "other-analyst", {
        requesterName: "Requerente",
        opinionDate: "2026-12-10",
        conclusion: "FAVORABLE",
        justification: "Justificativa",
      }),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);
  });

  it("reports protocols and documents that do not belong to the requested owner", async () => {
    repository.findByIdAndOwner.mockResolvedValue(null);
    repository.findDocumentByIdAndOwner.mockResolvedValue(null);

    await expect(
      service.findMineById("license-1", "other-owner"),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);
    await expect(
      service.findDocumentMine("license-1", "document-1", "other-owner"),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);

    expect(repository.findByIdAndOwner).toHaveBeenCalledWith(
      "license-1",
      "other-owner",
    );
    expect(repository.findDocumentByIdAndOwner).toHaveBeenCalledWith(
      "license-1",
      "document-1",
      "other-owner",
    );
  });
});
