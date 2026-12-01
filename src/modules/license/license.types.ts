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
