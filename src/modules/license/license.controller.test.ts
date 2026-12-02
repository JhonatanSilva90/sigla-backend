import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { service } = vi.hoisted(() => ({
  service: {
    createProtocol: vi.fn(),
    listMine: vi.fn(),
    listAssigned: vi.fn(),
    listQueue: vi.fn(),
    findAssignedById: vi.fn(),
    findMineById: vi.fn(),
    findQueuedById: vi.fn(),
    findDocumentMine: vi.fn(),
    findQueuedDocument: vi.fn(),
    findAssignedDocument: vi.fn(),
    assignAnalyst: vi.fn(),
    createTechnicalOpinion: vi.fn(),
    addRequiredDocuments: vi.fn(),
    recordInspection: vi.fn(),
    listIssuanceQueue: vi.fn(),
    findReadyForIssuanceById: vi.fn(),
    issueLicense: vi.fn(),
    findIssuedLicenseForOwner: vi.fn(),
    findIssuanceQueueDocument: vi.fn(),
  },
}));

vi.mock("./license.service", () => ({
  LicenseService: class {
    constructor() {
      Object.assign(this, service);
    }
  },
}));

import { LicenseController } from "./license.controller";
import {
  LicenseConflictError,
  LicenseInputError,
  LicenseNotFoundError,
} from "./license.errors";

const licenseRecord = {
  id: "license-uuid",
  processo: "SIGLA-2026-AB12CD34",
  activityId: "activity-1",
  empreendimento: "Atividade de teste",
  tipoLicenca: "Licença Prévia",
  status: "PROTOCOLADO",
  dataProtocolo: new Date("2026-12-01T00:00:00.000Z"),
  descricao: "Descrição",
  protocolOwnerId: "owner-1",
  protocolOwner: {
    name: "Ana Teipal",
    email: "ana@example.com",
    cpf: "123.456.789-10",
  },
  documentos: [
    {
      id: "document-uuid",
      categoryId: "doc-1",
      name: "Documento obrigatório",
      mimeType: "application/pdf",
      createdAt: new Date("2026-12-01T12:00:00.000Z"),
    },
  ],
  assignedAnalystId: null,
  assignedAnalyst: null,
  technicalOpinions: [],
  tramitations: [],
  inspections: [],
  issuance: null,
};

function createRequest(overrides: Record<string, unknown> = {}) {
  return {
    body: {},
    params: {},
    ...overrides,
  } as Request;
}

function createResponse() {
  const response = {
    statusCode: 200,
    payload: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.payload = payload;
      return this;
    },
  };

  return response as Response & typeof response;
}

describe("LicenseController", () => {
  let controller: LicenseController;

  beforeEach(() => {
    vi.clearAllMocks();
    service.createProtocol.mockResolvedValue(licenseRecord);
    service.listMine.mockResolvedValue([licenseRecord]);
    service.listAssigned.mockResolvedValue([licenseRecord]);
    service.listQueue.mockResolvedValue([licenseRecord]);
    service.findAssignedById.mockResolvedValue(licenseRecord);
    service.findMineById.mockResolvedValue(licenseRecord);
    service.findQueuedById.mockResolvedValue(licenseRecord);
    service.createTechnicalOpinion.mockResolvedValue({
      id: "opinion-1",
      licenseId: "license-uuid",
      analystId: "analyst-1",
      analyst: { id: "analyst-1", name: "Analista" },
      license: {
        protocolOwnerId: "owner-1",
        protocolOwner: { id: "owner-1", name: "Ana Teipal" },
      },
      requesterName: "Requerente",
      opinionDate: new Date("2026-12-10T00:00:00.000Z"),
      conclusion: "FAVORABLE",
      justification: "Atende aos requisitos.",
      observations: "",
      createdAt: new Date("2026-12-10T12:00:00.000Z"),
    });
    service.assignAnalyst.mockResolvedValue({
      ...licenseRecord,
      assignedAnalystId: "analyst-1",
      assignedAnalyst: { id: "analyst-1", name: "Analista" },
      status: "EM_ANDAMENTO",
    });
    service.addRequiredDocuments.mockResolvedValue(licenseRecord);
    service.recordInspection.mockResolvedValue({
      id: "inspection-1",
      licenseId: "license-uuid",
      analystId: "analyst-1",
      technicalOpinionId: "opinion-1",
      inspectionDate: new Date("2026-12-10T00:00:00.000Z"),
      approved: false,
      observations: "Ajustar acesso.",
      createdAt: new Date("2026-12-10T12:00:00.000Z"),
      analyst: { id: "analyst-1", name: "Analista" },
    });
    service.listIssuanceQueue.mockResolvedValue([]);
    service.findReadyForIssuanceById.mockResolvedValue(licenseRecord);
    service.issueLicense.mockResolvedValue({
      ...licenseRecord,
      status: "LICENCIADA",
      issuance: {
        numeroControle: "SIGLA-LIC-2026-ABCDEF012345",
        dataEmissao: new Date("2026-12-10T00:00:00.000Z"),
        validade: new Date("2028-12-10T00:00:00.000Z"),
        fileName: "licenca.pdf",
        issuedBy: { name: "Coordenador" },
      },
    });
    controller = new LicenseController();
  });

  it("parses protocol metadata and derives ownership from the authenticated user", async () => {
    const request = createRequest({
      user: { id: "owner-1", email: "ana@example.com", role: "TECHNICAL_RESPONSIBLE" },
      body: {
        metadata: JSON.stringify({
          activityId: "activity-1",
          activityName: "Atividade de teste",
          licenseType: "Licença Prévia",
          protocolDate: "2026-12-01",
          description: "Descrição",
          protocolOwnerId: "different-owner",
          documents: [{ categoryId: "doc-1", name: "Documento obrigatório" }],
        }),
      },
      files: [],
    });
    const response = createResponse();

    await controller.create(request, response);

    expect(service.createProtocol).toHaveBeenCalledWith(
      "owner-1",
      {
        activityId: "activity-1",
        activityName: "Atividade de teste",
        licenseType: "Licença Prévia",
        protocolDate: "2026-12-01",
        description: "Descrição",
        documents: [{ categoryId: "doc-1", name: "Documento obrigatório" }],
      },
      [],
    );
    expect(response.statusCode).toBe(201);
    expect(response.payload).toMatchObject({
      id: "license-uuid",
      processo: "SIGLA-2026-AB12CD34",
      protocolOwnerId: "owner-1",
      protocolOwnerName: "Ana Teipal",
      documentos: [
        {
          id: "document-uuid",
          nome: "Documento obrigatório",
          tipo: "application/pdf",
        },
      ],
    });
    expect(response.payload).not.toHaveProperty("documentos[0].storageKey");
  });

  it("rejects unauthenticated protocol creation", async () => {
    const response = createResponse();

    await controller.create(createRequest(), response);

    expect(response.statusCode).toBe(401);
    expect(service.createProtocol).not.toHaveBeenCalled();
  });

  it("returns an error for invalid metadata", async () => {
    const response = createResponse();

    await controller.create(
      createRequest({
        user: { id: "owner-1" },
        body: { metadata: "invalid-json" },
      }),
      response,
    );

    expect(response.statusCode).toBe(400);
    expect(response.payload).toEqual({
      error: "Protocol metadata must be valid JSON",
    });
  });

  it("adds complementary documents using the authenticated protocol owner", async () => {
    const response = createResponse();

    await controller.addRequiredDocuments(
      createRequest({
        user: { id: "owner-1", role: "TECHNICAL_RESPONSIBLE" },
        params: { id: "license-uuid" },
        body: {
          metadata: JSON.stringify({
            documents: [
              { categoryId: "COMPLEMENTACAO", name: "Complemento" },
            ],
          }),
        },
        files: [],
      }),
      response,
    );

    expect(service.addRequiredDocuments).toHaveBeenCalledWith(
      "license-uuid",
      "owner-1",
      [{ categoryId: "COMPLEMENTACAO", name: "Complemento" }],
      [],
    );
    expect(response.statusCode).toBe(200);
  });

  it("lists protocols for the authenticated user", async () => {
    const response = createResponse();

    await controller.listMine(
      createRequest({ user: { id: "owner-1" } }),
      response,
    );

    expect(service.listMine).toHaveBeenCalledWith("owner-1");
    expect(response.statusCode).toBe(200);
    expect(response.payload).toHaveLength(1);
  });

  it("lists the coordinator queue for an authenticated coordinator", async () => {
    const response = createResponse();

    await controller.listQueue(
      createRequest({ user: { id: "coordinator-1", role: "COORDINATOR" } }),
      response,
    );

    expect(service.listQueue).toHaveBeenCalledOnce();
    expect(response.statusCode).toBe(200);
    expect(response.payload).toMatchObject([
      {
        id: "license-uuid",
        processo: "SIGLA-2026-AB12CD34",
        protocolOwnerName: "Ana Teipal",
      },
    ]);
    expect(response.payload).not.toHaveProperty("[0].protocolOwnerEmail");
    expect(response.payload).not.toHaveProperty("[0].protocolOwnerCpf");
  });

  it("lists processes waiting for license issuance", async () => {
    const response = createResponse();

    await controller.listIssuanceQueue(
      createRequest({ user: { id: "coordinator-1", role: "COORDINATOR" } }),
      response,
    );

    expect(service.listIssuanceQueue).toHaveBeenCalledOnce();
    expect(response.statusCode).toBe(200);
  });

  it("issues the license under the authenticated coordinator and returns its metadata", async () => {
    const response = createResponse();

    await controller.issueLicense(
      createRequest({
        user: { id: "coordinator-1", role: "COORDINATOR" },
        params: { id: "license-uuid" },
        body: { dataEmissao: "2026-12-10", validade: "2028-12-10" },
      }),
      response,
    );

    expect(service.issueLicense).toHaveBeenCalledWith(
      "license-uuid",
      "coordinator-1",
      { dataEmissao: "2026-12-10", validade: "2028-12-10" },
    );
    expect(response.statusCode).toBe(201);
    expect(response.payload).toMatchObject({
      status: "LICENCIADA",
      licencaEmitida: {
        numeroControle: "SIGLA-LIC-2026-ABCDEF012345",
        dataEmissao: "2026-12-10",
        validade: "2028-12-10",
        emitidaPor: "Coordenador",
      },
    });
  });

  it("lists assigned protocols using the authenticated analyst ID", async () => {
    const response = createResponse();

    await controller.listAssigned(
      createRequest({ user: { id: "analyst-1", role: "ANALYST" } }),
      response,
    );

    expect(service.listAssigned).toHaveBeenCalledWith("analyst-1");
    expect(response.statusCode).toBe(200);
    expect(response.payload).toMatchObject([
      { id: "license-uuid", processo: "SIGLA-2026-AB12CD34" },
    ]);
    expect(response.payload).not.toHaveProperty("[0].protocolOwnerEmail");
    expect(response.payload).not.toHaveProperty("[0].protocolOwnerCpf");
  });

  it("does not list assigned protocols without authentication", async () => {
    const response = createResponse();

    await controller.listAssigned(createRequest(), response);

    expect(response.statusCode).toBe(401);
    expect(service.listAssigned).not.toHaveBeenCalled();
  });

  it("does not list the coordinator queue without authentication", async () => {
    const response = createResponse();

    await controller.listQueue(createRequest(), response);

    expect(response.statusCode).toBe(401);
    expect(service.listQueue).not.toHaveBeenCalled();
  });

  it("looks up protocols using the authenticated owner and route ID", async () => {
    const response = createResponse();

    await controller.findMineById(
      createRequest({
        user: { id: "owner-1" },
        params: { id: "license-uuid" },
      }),
      response,
    );

    expect(service.findMineById).toHaveBeenCalledWith("license-uuid", "owner-1");
    expect(response.statusCode).toBe(200);
    expect(response.payload).toMatchObject({ id: "license-uuid" });
  });

  it("does not expose a protocol that the owner cannot access", async () => {
    service.findMineById.mockRejectedValue(new LicenseNotFoundError());
    const response = createResponse();

    await controller.findMineById(
      createRequest({
        user: { id: "owner-1" },
        params: { id: "other-owner-license" },
      }),
      response,
    );

    expect(service.findMineById).toHaveBeenCalledWith(
      "other-owner-license",
      "owner-1",
    );
    expect(response.statusCode).toBe(404);
    expect(response.payload).toEqual({ error: "License not found" });
  });

  it("returns only protocols eligible for coordinator triage", async () => {
    const response = createResponse();

    await controller.findQueuedById(
      createRequest({
        user: { id: "coordinator-1", role: "COORDINATOR" },
        params: { id: "license-uuid" },
      }),
      response,
    );

    expect(service.findQueuedById).toHaveBeenCalledWith("license-uuid");
    expect(response.statusCode).toBe(200);
    expect(response.payload).toMatchObject({ id: "license-uuid" });
  });

  it("assigns an analyst from the request and returns the advanced protocol", async () => {
    const response = createResponse();

    await controller.assignAnalyst(
      createRequest({
        user: { id: "coordinator-1", role: "COORDINATOR" },
        params: { id: "license-uuid" },
        body: { analystId: "analyst-1" },
      }),
      response,
    );

    expect(service.assignAnalyst).toHaveBeenCalledWith(
      "license-uuid",
      "analyst-1",
      "coordinator-1",
    );
    expect(response.statusCode).toBe(200);
    expect(response.payload).toMatchObject({
      assignedAnalystId: "analyst-1",
      assignedAnalystName: "Analista",
      status: "EM_ANDAMENTO",
    });
  });

  it("looks up assigned protocol details using the authenticated analyst ID", async () => {
    const response = createResponse();

    await controller.findAssignedById(
      createRequest({
        user: { id: "analyst-1", role: "ANALYST" },
        params: { id: "license-uuid" },
      }),
      response,
    );

    expect(service.findAssignedById).toHaveBeenCalledWith(
      "license-uuid",
      "analyst-1",
    );
    expect(response.statusCode).toBe(200);
    expect(response.payload).toMatchObject({
      id: "license-uuid",
      protocolOwnerName: "Ana Teipal",
    });
  });

  it("creates an opinion using the authenticated analyst rather than a body-supplied ID", async () => {
    const response = createResponse();
    const body = {
      requesterName: "Requerente",
      opinionDate: "2026-12-10",
      conclusion: "FAVORABLE",
      justification: "Atende aos requisitos.",
      observations: "",
      analystId: "spoofed-analyst",
    };

    await controller.createTechnicalOpinion(
      createRequest({
        user: { id: "analyst-1", role: "ANALYST" },
        params: { id: "license-uuid" },
        body,
      }),
      response,
    );

    expect(service.createTechnicalOpinion).toHaveBeenCalledWith(
      "license-uuid",
      "analyst-1",
      body,
    );
    expect(response.statusCode).toBe(201);
    expect(response.payload).toMatchObject({
      id: "opinion-1",
      analystId: "analyst-1",
      technicalResponsibleId: "owner-1",
      opinionDate: "2026-12-10",
    });
  });

  it("records an inspection using the authenticated analyst", async () => {
    const response = createResponse();

    await controller.recordInspection(
      createRequest({
        user: { id: "analyst-1", role: "ANALYST" },
        params: { id: "license-uuid" },
        body: {
          inspectionDate: "2026-12-10",
          approved: false,
          observations: "Ajustar acesso.",
        },
      }),
      response,
    );

    expect(service.recordInspection).toHaveBeenCalledWith(
      "license-uuid",
      "analyst-1",
      {
        inspectionDate: "2026-12-10",
        approved: false,
        observations: "Ajustar acesso.",
      },
    );
    expect(response.statusCode).toBe(201);
    expect(response.payload).toMatchObject({
      analystId: "analyst-1",
      approved: false,
      technicalOpinionId: "opinion-1",
    });
  });

  it("rejects assignment requests without an analyst", async () => {
    service.assignAnalyst.mockRejectedValue(
      new LicenseInputError("A valid analyst ID is required"),
    );
    const response = createResponse();

    await controller.assignAnalyst(
      createRequest({
        user: { id: "coordinator-1", role: "COORDINATOR" },
        params: { id: "license-uuid" },
        body: {},
      }),
      response,
    );

    expect(response.statusCode).toBe(400);
    expect(response.payload).toEqual({
      error: "A valid analyst ID is required",
    });
  });

  it("reports a conflict if another request already moved the protocol", async () => {
    service.assignAnalyst.mockRejectedValue(new LicenseConflictError());
    const response = createResponse();

    await controller.assignAnalyst(
      createRequest({
        user: { id: "coordinator-1", role: "COORDINATOR" },
        params: { id: "license-uuid" },
        body: { analystId: "analyst-1" },
      }),
      response,
    );

    expect(response.statusCode).toBe(409);
    expect(response.payload).toEqual({
      error: "Protocol is no longer awaiting triage",
    });
  });
});
