import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

describe("license document upload middleware", () => {
  let server: Server;
  let uploadDirectory: string;
  let baseUrl: string;

  beforeAll(async () => {
    uploadDirectory = await mkdtemp(path.join(tmpdir(), "sigla-license-upload-"));
    vi.stubEnv("UPLOADS_DIR", uploadDirectory);
    const { licenseDocumentsUpload } = await import("./license.upload");
    const app = express();
    app.post("/upload", licenseDocumentsUpload, (request, response) => {
      const files = Array.isArray(request.files) ? request.files : [];
      return response.json(
        files.map((file) => ({ filename: file.filename, path: file.path })),
      );
    });

    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await rm(uploadDirectory, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("stores allowed documents under a generated filename", async () => {
    const form = new FormData();
    form.append(
      "documents",
      new Blob(["document contents"], { type: "application/pdf" }),
      "report.pdf",
    );

    const response = await fetch(`${baseUrl}/upload`, {
      method: "POST",
      body: form,
    });
    const [storedFile] = (await response.json()) as Array<{
      filename: string;
      path: string;
    }>;

    expect(response.status).toBe(200);
    expect(storedFile.filename).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(storedFile.path).toBe(
      path.join(uploadDirectory, storedFile.filename),
    );
    await expect(readFile(storedFile.path, "utf8")).resolves.toBe(
      "document contents",
    );
  });

  it("rejects unsupported file extensions", async () => {
    const form = new FormData();
    form.append(
      "documents",
      new Blob(["not allowed"], { type: "application/octet-stream" }),
      "program.exe",
    );

    const response = await fetch(`${baseUrl}/upload`, {
      method: "POST",
      body: form,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Unsupported document file type",
    });
  });
});
