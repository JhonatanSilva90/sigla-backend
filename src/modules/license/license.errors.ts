export class LicenseInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LicenseInputError";
  }
}

export class LicenseNotFoundError extends Error {
  constructor() {
    super("License not found");
    this.name = "LicenseNotFoundError";
  }
}

export class LicenseConflictError extends Error {
  constructor(message = "Protocol is no longer awaiting triage") {
    super(message);
    this.name = "LicenseConflictError";
  }
}

export class LicenseForbiddenError extends Error {
  constructor() {
    super("User is not allowed to perform this operation");
    this.name = "LicenseForbiddenError";
  }
}
