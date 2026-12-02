import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { service } = vi.hoisted(() => ({
  service: {
    createProtocol: vi.fn(),
    listMine: vi.fn(),
    listQueue: vi.fn(),
    findMineById: vi.fn(),
    findQueuedById: vi.fn(),
    findDocumentMine: vi.fn(),
    findQueuedDocument: vi.fn(),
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
import { LicenseNotFoundError } from "./license.errors";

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
    service.listQueue.mockResolvedValue([licenseRecord]);
    service.findMineById.mockResolvedValue(licenseRecord);
    service.findQueuedById.mockResolvedValue(licenseRecord);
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
});
