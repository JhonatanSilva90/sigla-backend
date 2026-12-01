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
