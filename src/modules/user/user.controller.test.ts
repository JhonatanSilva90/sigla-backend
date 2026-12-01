import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { userServiceMock } = vi.hoisted(() => ({
  userServiceMock: {
    create: vi.fn(),
    findById: vi.fn(),
    findAll: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    login: vi.fn(),
  },
}));

vi.mock("./user.service", () => ({
  UserService: class {
    constructor() {
      Object.assign(this, userServiceMock);
    }
  },
}));

import { UserController } from "./user.controller";

const publicUser = {
  id: "c345e4a4-a28c-4c46-9e55-bde14a3df457",
  name: "Ana Teipal",
  email: "ana@example.com",
  role: "COORDINATOR",
};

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

function createRequest(overrides: Record<string, unknown> = {}) {
  return {
    body: {},
    params: {},
    ...overrides,
  } as Request;
}

describe("UserController", () => {
  let controller: UserController;

  beforeEach(() => {
    vi.clearAllMocks();
    userServiceMock.create.mockResolvedValue(publicUser);
    userServiceMock.findById.mockResolvedValue(publicUser);
    userServiceMock.findAll.mockResolvedValue([publicUser]);
    userServiceMock.update.mockResolvedValue(publicUser);
    userServiceMock.delete.mockResolvedValue({
      message: "User deleted successfully",
    });
    userServiceMock.login.mockResolvedValue({ token: "signed-jwt" });
    controller = new UserController();
  });

  it("validates required fields before creating a user", async () => {
    const response = createResponse();

    await controller.create(
      createRequest({ body: { name: " ", email: "ana@example.com" } }),
      response,
    );

    expect(response.statusCode).toBe(400);
    expect(response.payload).toEqual({
      error: "Name, email, and password are required",
    });
    expect(userServiceMock.create).not.toHaveBeenCalled();
  });

  it("passes user fields to the service and returns the created user", async () => {
    const body = {
      name: "Ana Teipal",
      email: "ana@example.com",
      password: "initial-password",
      role: "COORDINATOR",
      cpf: "123.456.789-10",
      formacao: "Engenharia",
      numeroRegistro: "12345",
      dataValidadeCadastro: "2026-12-31",
      active: true,
    };
    const response = createResponse();

    await controller.create(createRequest({ body }), response);

    expect(userServiceMock.create).toHaveBeenCalledWith(body);
    expect(response.statusCode).toBe(201);
    expect(response.payload).toEqual(publicUser);
  });

  it("returns all users from the list endpoint", async () => {
    const response = createResponse();

    await controller.list(createRequest(), response);

    expect(userServiceMock.findAll).toHaveBeenCalledOnce();
    expect(response.statusCode).toBe(200);
    expect(response.payload).toEqual([publicUser]);
  });

  it("returns an error when listing users fails", async () => {
    userServiceMock.findAll.mockRejectedValue(new Error("Database unavailable"));
    const response = createResponse();

    await controller.list(createRequest(), response);

    expect(response.statusCode).toBe(400);
    expect(response.payload).toEqual({ error: "Database unavailable" });
  });

  it("looks up a user by ID", async () => {
    const response = createResponse();

    await controller.findAll(
      createRequest({ params: { id: publicUser.id } }),
      response,
    );

    expect(userServiceMock.findById).toHaveBeenCalledWith(publicUser.id);
    expect(response.statusCode).toBe(200);
    expect(response.payload).toEqual(publicUser);
  });

  it("passes provided fields to the update service", async () => {
    const body = { name: "Updated Name", active: false };
    const response = createResponse();

    await controller.update(
      createRequest({ params: { id: publicUser.id }, body }),
      response,
    );

    expect(userServiceMock.update).toHaveBeenCalledWith(publicUser.id, {
      name: body.name,
      email: undefined,
      password: undefined,
      role: undefined,
      cpf: undefined,
      formacao: undefined,
      numeroRegistro: undefined,
      dataValidadeCadastro: undefined,
      active: false,
    });
    expect(response.statusCode).toBe(200);
    expect(response.payload).toEqual(publicUser);
  });

  it("deletes a user by ID", async () => {
    const response = createResponse();

    await controller.delete(
      createRequest({ params: { id: publicUser.id } }),
      response,
    );

    expect(userServiceMock.delete).toHaveBeenCalledWith(publicUser.id);
    expect(response.statusCode).toBe(200);
    expect(response.payload).toEqual({ message: "User deleted successfully" });
  });

  it("returns the authenticated user's profile", async () => {
    const response = createResponse();

    await controller.me(
      createRequest({
        user: { id: publicUser.id, email: publicUser.email, role: publicUser.role },
      }),
      response,
    );

    expect(userServiceMock.findById).toHaveBeenCalledWith(publicUser.id);
    expect(response.statusCode).toBe(200);
    expect(response.payload).toEqual({ user: publicUser });
  });

  it("rejects profile requests without an authenticated user", async () => {
    const response = createResponse();

    await controller.me(createRequest(), response);

    expect(response.statusCode).toBe(401);
    expect(response.payload).toEqual({ error: "User not authenticated" });
    expect(userServiceMock.findById).not.toHaveBeenCalled();
  });

  it("validates and delegates login credentials", async () => {
    const invalidResponse = createResponse();
    await controller.login(createRequest({ body: { email: "ana@example.com" } }), invalidResponse);

    expect(invalidResponse.statusCode).toBe(400);
    expect(userServiceMock.login).not.toHaveBeenCalled();

    const response = createResponse();
    await controller.login(
      createRequest({
        body: { email: "ana@example.com", password: "secret" },
      }),
      response,
    );

    expect(userServiceMock.login).toHaveBeenCalledWith(
      "ana@example.com",
      "secret",
    );
    expect(response.statusCode).toBe(200);
    expect(response.payload).toEqual({ token: "signed-jwt" });
  });

  it("returns unauthorized when login fails", async () => {
    userServiceMock.login.mockRejectedValue(new Error("Invalid credentials"));
    const response = createResponse();

    await controller.login(
      createRequest({
        body: { email: "ana@example.com", password: "wrong" },
      }),
      response,
    );

    expect(response.statusCode).toBe(401);
    expect(response.payload).toEqual({ error: "Invalid credentials" });
  });
});
