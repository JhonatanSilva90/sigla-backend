import { UserRole, type User } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { repository } = vi.hoisted(() => ({
  repository: {
    create: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
    findAll: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("./user.repository", () => ({
  UserRepository: class {
    constructor() {
      Object.assign(this, repository);
    }
  },
}));

vi.mock("../../utils/password", () => ({
  hashPassword: vi.fn(),
  comparePassword: vi.fn(),
}));

vi.mock("../../utils/jwt", () => ({
  generateToken: vi.fn(),
}));

import { UserService } from "./user.service";
import { comparePassword, hashPassword } from "../../utils/password";
import { generateToken } from "../../utils/jwt";

const userRecord: User = {
  id: "user-uuid",
  name: "Ana Teipal",
  email: "ana@example.com",
  password: "stored-hash",
  role: UserRole.COORDINATOR,
  cpf: "123.456.789-10",
  formacao: "Engenharia",
  numeroRegistro: "12345",
  dataValidadeCadastro: "2026-12-31",
  active: true,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-02T00:00:00.000Z"),
};

describe("UserService", () => {
  let service: UserService;

  beforeEach(() => {
    vi.clearAllMocks();
    repository.findByEmail.mockResolvedValue(null);
    repository.findById.mockResolvedValue(userRecord);
    repository.findAll.mockResolvedValue([userRecord]);
    repository.create.mockResolvedValue(userRecord);
    repository.update.mockResolvedValue(userRecord);
    repository.delete.mockResolvedValue(userRecord);
    vi.mocked(hashPassword).mockResolvedValue("new-stored-hash");
    vi.mocked(comparePassword).mockResolvedValue(true);
    vi.mocked(generateToken).mockReturnValue("signed-jwt");
    service = new UserService();
  });

  it("creates a user with a hashed password and returns only public fields", async () => {
    const result = await service.create({
      name: "New User",
      email: "new@example.com",
      password: "plain-password",
      role: UserRole.ANALYST,
    });

    expect(hashPassword).toHaveBeenCalledWith("plain-password");
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "New User",
        email: "new@example.com",
        password: "new-stored-hash",
        role: UserRole.ANALYST,
        active: true,
      }),
    );
    expect(result).not.toHaveProperty("password");
    expect(result).toMatchObject({
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      role: userRecord.role,
    });
  });

  it("rejects creating a user when the email already exists", async () => {
    repository.findByEmail.mockResolvedValue(userRecord);

    await expect(
      service.create({
        name: "Duplicate",
        email: userRecord.email,
        password: "plain-password",
      }),
    ).rejects.toThrow("User already exists");

    expect(hashPassword).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("returns public users from list and lookup operations", async () => {
    const [listedUser] = await service.findAll();
    const foundUser = await service.findById(userRecord.id);

    expect(listedUser).not.toHaveProperty("password");
    expect(foundUser).not.toHaveProperty("password");
    expect(repository.findById).toHaveBeenCalledWith(userRecord.id);
  });

  it("rejects looking up a user that does not exist", async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findById("missing-id")).rejects.toThrow(
      "User not found",
    );
  });

  it("rejects an update when the user does not exist", async () => {
    repository.findById.mockResolvedValue(null);

    await expect(
      service.update("missing-id", { name: "Updated" }),
    ).rejects.toThrow("User not found");

    expect(repository.update).not.toHaveBeenCalled();
  });

  it("rejects changing an email to one already in use", async () => {
    repository.findByEmail.mockResolvedValue({
      ...userRecord,
      id: "another-user-id",
    });

    await expect(
      service.update(userRecord.id, { email: "taken@example.com" }),
    ).rejects.toThrow("Email already in use");

    expect(repository.update).not.toHaveBeenCalled();
  });

  it("hashes a new password before updating the user", async () => {
    await service.update(userRecord.id, { password: "new-password" });

    expect(hashPassword).toHaveBeenCalledWith("new-password");
    expect(repository.update).toHaveBeenCalledWith(userRecord.id, {
      password: "new-stored-hash",
    });
  });

  it("deletes an existing user", async () => {
    await expect(service.delete(userRecord.id)).resolves.toEqual({
      message: "User deleted successfully",
    });
    expect(repository.delete).toHaveBeenCalledWith(userRecord.id);
  });

  it("does not delete a user that does not exist", async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.delete("missing-id")).rejects.toThrow("User not found");
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it("rejects login when the account does not exist or is inactive", async () => {
    repository.findByEmail.mockResolvedValue(null);
    await expect(
      service.login("missing@example.com", "password"),
    ).rejects.toThrow("Invalid email or password");

    repository.findByEmail.mockResolvedValue({ ...userRecord, active: false });
    await expect(
      service.login(userRecord.email, "password"),
    ).rejects.toThrow("User is inactive");
    expect(comparePassword).not.toHaveBeenCalled();
  });

  it("rejects login when the password does not match", async () => {
    vi.mocked(comparePassword).mockResolvedValue(false);
    repository.findByEmail.mockResolvedValue(userRecord);

    await expect(
      service.login(userRecord.email, "wrong-password"),
    ).rejects.toThrow("Invalid email or password");
    expect(generateToken).not.toHaveBeenCalled();
  });

  it("returns a token and public user after valid login", async () => {
    repository.findByEmail.mockResolvedValue(userRecord);

    const result = await service.login(userRecord.email, "correct-password");

    expect(comparePassword).toHaveBeenCalledWith(
      "correct-password",
      userRecord.password,
    );
    expect(generateToken).toHaveBeenCalledWith({
      id: userRecord.id,
      email: userRecord.email,
      role: userRecord.role,
    });
    expect(result).toMatchObject({
      token: "signed-jwt",
      user: {
        id: userRecord.id,
        email: userRecord.email,
        role: userRecord.role,
      },
    });
    expect(result.user).not.toHaveProperty("password");
  });
});
