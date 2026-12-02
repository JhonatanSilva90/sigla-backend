import { Readable } from "node:stream";
import type { Express } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { repository, storage } = vi.hoisted(() => ({
  repository: {
    createProtocol: vi.fn(),
    findAllByOwner: vi.fn(),
    findAllForManagers: vi.fn(),
    findAllAssignedToAnalyst: vi.fn(),
    findQueue: vi.fn(),
    findById: vi.fn(),
    findByIdAndOwner: vi.fn(),
    findVisibleDocumentById: vi.fn(),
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
    findIssuanceQueue: vi.fn(),
    findReadyForIssuanceById: vi.fn(),
    issueLicense: vi.fn(),
    findIssuedLicenseByIdAndOwner: vi.fn(),
    updateLicense: vi.fn(),
    registerAdministrativeTramitation: vi.fn(),
    setArchived: vi.fn(),
  },
  storage: {
    mkdir: vi.fn(),
    writeFile: vi.fn(),
    unlink: vi.fn(),
    generateLicensePdf: vi.fn(),
  },
}));

vi.mock("./license.repository", () => ({
  LicenseRepository: class {
    constructor() {
      Object.assign(this, repository);
    }
  },
}));

vi.mock("node:fs/promises", () => ({
  mkdir: storage.mkdir,
  writeFile: storage.writeFile,
  unlink: storage.unlink,
}));

vi.mock("./license.pdf", () => ({
  generateLicensePdf: storage.generateLicensePdf,
}));

import { UserRole } from "@prisma/client";
import {
  LicenseConflictError,
  LicenseInputError,
  LicenseNotFoundError,
} from "./license.errors";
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
    repository.findAllForManagers.mockResolvedValue([]);
    repository.findAllAssignedToAnalyst.mockResolvedValue([]);
    repository.findQueue.mockResolvedValue([]);
    repository.findById.mockResolvedValue({ id: "license-1" });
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
    repository.findIssuanceQueue.mockResolvedValue([]);
    repository.findReadyForIssuanceById.mockResolvedValue({
      id: "license-1",
      processo: "SIGLA-2026-AB12CD34",
      empreendimento: "Atividade de teste",
      tipoLicenca: "Licença Prévia",
      protocolOwner: { name: "Ana Teipal" },
    });
    repository.issueLicense.mockResolvedValue({
      id: "license-1",
      status: "LICENCIADA",
    });
    repository.findIssuedLicenseByIdAndOwner.mockResolvedValue({
      id: "issuance-1",
    });
    repository.updateLicense.mockResolvedValue({ id: "license-1" });
    repository.registerAdministrativeTramitation.mockResolvedValue({
      id: "license-1",
    });
    repository.setArchived.mockResolvedValue({ id: "license-1" });
    storage.generateLicensePdf.mockResolvedValue(Buffer.from("%PDF test"));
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

  it("regenerates an issued PDF when a coordinator updates its validity", async () => {
    repository.findById.mockResolvedValueOnce({
      id: "license-1",
      archivedAt: null,
      processo: "SIGLA-2026-AB12CD34",
      empreendimento: "Atividade atual",
      tipoLicenca: "Licença Prévia",
      protocolOwner: { name: "Ana Teipal" },
      issuance: {
        numeroControle: "SIGLA-LIC-2026-ABCDEF012345",
        dataEmissao: new Date("2026-12-10T00:00:00.000Z"),
        validade: new Date("2027-12-10T00:00:00.000Z"),
        storageKey: "old-license.pdf",
        fileName: "licenca.pdf",
      },
    });
    repository.updateLicense.mockResolvedValueOnce({ id: "license-1" });

    await service.updateLicense(
      "license-1",
      "coordinator-1",
      UserRole.COORDINATOR,
      {
        empreendimento: "Atividade revisada",
        validade: "2028-12-10",
      },
    );

    expect(storage.generateLicensePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        numeroControle: "SIGLA-LIC-2026-ABCDEF012345",
        empreendimento: "Atividade revisada",
        dataEmissao: "2026-12-10",
        validade: "2028-12-10",
      }),
    );
    expect(repository.updateLicense).toHaveBeenCalledWith(
      "license-1",
      "coordinator-1",
      "Coordenação",
      { empreendimento: "Atividade revisada", validade: "2028-12-10" },
      undefined,
      expect.objectContaining({
        validade: "2028-12-10",
        storageKey: expect.stringMatching(/\.pdf$/),
        fileName: "licenca.pdf",
        fileSize: Buffer.byteLength("%PDF test"),
      }),
    );
    expect(storage.unlink).toHaveBeenCalledWith(
      expect.stringContaining("old-license.pdf"),
    );
  });

  it("rejects validity updates for licenses that have not been issued", async () => {
    await expect(
      service.updateLicense(
        "license-1",
        "coordinator-1",
        UserRole.COORDINATOR,
        { validade: "2028-12-10" },
      ),
    ).rejects.toBeInstanceOf(LicenseConflictError);
    expect(repository.updateLicense).not.toHaveBeenCalled();
  });

  it("scopes general license lists and details to the authenticated role", async () => {
    await service.listVisible("coordinator-1", UserRole.COORDINATOR);
    await service.listVisible("owner-1", UserRole.TECHNICAL_RESPONSIBLE, true);
    await service.listVisible("analyst-1", UserRole.ANALYST);

    expect(repository.findAllForManagers).toHaveBeenCalledWith(false);
    expect(repository.findAllByOwner).toHaveBeenLastCalledWith("owner-1", true);
    expect(repository.findAllAssignedToAnalyst).toHaveBeenLastCalledWith(
      "analyst-1",
      false,
    );

    await service.findVisibleById(
      "license-1",
      "analyst-1",
      UserRole.ANALYST,
    );
    expect(repository.findAssignedByIdAndAnalyst).toHaveBeenLastCalledWith(
      "license-1",
      "analyst-1",
    );
  });

  it("limits owner edits and prevents administrative updates from changing status", async () => {
    await service.updateLicense(
      "license-1",
      "owner-1",
      UserRole.TECHNICAL_RESPONSIBLE,
      { empreendimento: "Novo nome", descricao: "Descrição atualizada" },
    );

    expect(repository.updateLicense).toHaveBeenCalledWith(
      "license-1",
      "owner-1",
      "Responsável Técnico",
      { empreendimento: "Novo nome", descricao: "Descrição atualizada" },
      "owner-1",
      undefined,
    );
    await expect(
      service.updateLicense(
        "license-1",
        "owner-1",
        UserRole.TECHNICAL_RESPONSIBLE,
        { validade: "2028-12-10" },
      ),
    ).rejects.toBeInstanceOf(LicenseInputError);
  });

  it("records administrative tramitation and supports reversible archiving", async () => {
    await service.registerAdministrativeTramitation(
      "license-1",
      "coordinator-1",
      UserRole.COORDINATOR,
      {
        data: "2026-12-10",
        orgao: "Coordenação",
        descricao: "Documentação conferida.",
      },
    );
    expect(repository.registerAdministrativeTramitation).toHaveBeenCalledWith(
      "license-1",
      "coordinator-1",
      {
        data: "2026-12-10",
        orgao: "Coordenação",
        descricao: "Documentação conferida.",
      },
    );

    await service.setArchived(
      "license-1",
      "owner-1",
      UserRole.TECHNICAL_RESPONSIBLE,
      true,
    );
    expect(repository.setArchived).toHaveBeenCalledWith(
      "license-1",
      "owner-1",
      true,
      "owner-1",
    );

    repository.setArchived.mockResolvedValueOnce(null);
    await expect(
      service.setArchived(
        "license-1",
        "coordinator-1",
        UserRole.COORDINATOR,
        true,
      ),
    ).rejects.toBeInstanceOf(LicenseConflictError);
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

  it("lists and resolves only licenses ready for issuance", async () => {
    await service.listIssuanceQueue();
    expect(repository.findIssuanceQueue).toHaveBeenCalledOnce();

    await service.findReadyForIssuanceById("license-1");
    repository.findReadyForIssuanceById.mockResolvedValue(null);
    await expect(
      service.findReadyForIssuanceById("license-1"),
    ).rejects.toBeInstanceOf(LicenseNotFoundError);
  });

  it("generates and persists a license PDF with coordinator-selected validity", async () => {
    const issued = await service.issueLicense("license-1", "coordinator-1", {
      dataEmissao: "2026-12-10",
      validade: "2028-12-10",
    });

    expect(storage.generateLicensePdf).toHaveBeenCalledWith(
      expect.objectContaining({
        processo: "SIGLA-2026-AB12CD34",
        empreendimento: "Atividade de teste",
        tipoLicenca: "Licença Prévia",
        responsavelTecnico: "Ana Teipal",
        dataEmissao: "2026-12-10",
        validade: "2028-12-10",
      }),
    );
    expect(storage.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/\.pdf$/),
      Buffer.from("%PDF test"),
      { flag: "wx" },
    );
    expect(repository.issueLicense).toHaveBeenCalledWith(
      "license-1",
      expect.objectContaining({
        issuedById: "coordinator-1",
        numeroControle: expect.stringMatching(/^SIGLA-LIC-2026-[A-F0-9]{12}$/),
        dataEmissao: "2026-12-10",
        validade: "2028-12-10",
        fileSize: Buffer.byteLength("%PDF test"),
      }),
    );
    expect(issued.status).toBe("LICENCIADA");
  });

  it("rejects invalid validity dates before generating or persisting a PDF", async () => {
    await expect(
      service.issueLicense("license-1", "coordinator-1", {
        dataEmissao: "2026-12-10",
        validade: "2026-12-10",
      }),
    ).rejects.toBeInstanceOf(LicenseInputError);

    expect(storage.generateLicensePdf).not.toHaveBeenCalled();
    expect(repository.issueLicense).not.toHaveBeenCalled();
  });

  it("removes the generated PDF when the process is no longer ready for issuance", async () => {
    repository.issueLicense.mockResolvedValue(null);

    await expect(
      service.issueLicense("license-1", "coordinator-1", {
        dataEmissao: "2026-12-10",
        validade: "2028-12-10",
      }),
    ).rejects.toThrow("License is no longer ready for issuance");

    expect(storage.unlink).toHaveBeenCalledOnce();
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
