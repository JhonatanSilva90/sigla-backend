import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    license: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    licenseDocument: {
      findFirst: vi.fn(),
    },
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
    prismaMock.licenseDocument.findFirst.mockResolvedValue(null);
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
});
