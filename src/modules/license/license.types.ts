import type { OpinionConclusion } from "@prisma/client";

export interface ProtocolDocumentMetadata {
  categoryId: string;
  name: string;
}

export interface CreateProtocolMetadata {
  activityId: string;
  activityName: string;
  licenseType: string;
  protocolDate: string;
  description: string;
  documents: ProtocolDocumentMetadata[];
}

export interface CreateTechnicalOpinionInput {
  requesterName: string;
  opinionDate: string;
  conclusion: OpinionConclusion;
  justification: string;
  observations: string;
}

export interface RequiredDocumentMetadata {
  categoryId: string;
  name: string;
}

export interface CreateInspectionInput {
  inspectionDate: string;
  approved: boolean;
  observations: string;
}

export interface CreateLicenseIssuanceInput {
  dataEmissao: string;
  validade: string;
}

export interface LicenseIssuanceFile {
  issuedById: string;
  numeroControle: string;
  dataEmissao: string;
  validade: string;
  storageKey: string;
  fileName: string;
  fileSize: number;
}
