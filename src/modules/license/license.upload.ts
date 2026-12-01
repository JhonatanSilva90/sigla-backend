import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import type { NextFunction, Request, RequestHandler, Response } from "express";

export const licenseUploadDirectory = path.resolve(
  process.cwd(),
  process.env.UPLOADS_DIR?.trim() || "uploads/licenses",
);

const allowedExtensions = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".jpg",
  ".jpeg",
  ".png",
  ".txt",
]);

class UnsupportedDocumentTypeError extends Error {}

function getUploadErrorMessage(error: unknown): string | undefined {
  if (error instanceof UnsupportedDocumentTypeError) return error.message;
  if (!(error instanceof multer.MulterError)) return undefined;

  switch (error.code) {
    case "LIMIT_FILE_SIZE":
      return "Each document must be no larger than 10 MB";
    case "LIMIT_FILE_COUNT":
    case "LIMIT_UNEXPECTED_FILE":
      return "A protocol may contain no more than 20 documents";
    case "LIMIT_FIELD_COUNT":
      return "Protocol metadata exceeded the allowed number of fields";
    case "LIMIT_FIELD_VALUE":
      return "Protocol metadata must be no larger than 64 KB";
    default:
      return error.message;
  }
}

const upload = multer({
  storage: multer.diskStorage({
    destination(_request, _file, callback) {
      mkdir(licenseUploadDirectory, { recursive: true })
        .then(() => callback(null, licenseUploadDirectory))
        .catch((error: unknown) =>
          callback(
            error instanceof Error
              ? error
              : new Error("Unable to create the upload directory"),
            licenseUploadDirectory,
          ),
        );
    },
    filename(_request, file, callback) {
      const extension = path.extname(file.originalname).toLowerCase();
      callback(null, `${randomUUID()}${extension}`);
    },
  }),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 20,
    fields: 1,
    fieldNameSize: 100,
    fieldSize: 64 * 1024,
  },
  fileFilter(_request, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.has(extension)) {
      callback(new UnsupportedDocumentTypeError("Unsupported document file type"));
      return;
    }

    callback(null, true);
  },
});

export const licenseDocumentsUpload: RequestHandler = (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  upload.array("documents", 20)(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    const message = getUploadErrorMessage(error);

    if (message) {
      response.status(400).json({ error: message });
      return;
    }

    console.error("Failed to process license document uploads", error);
    response.status(500).json({ error: "Unable to process uploaded documents" });
  });
};
