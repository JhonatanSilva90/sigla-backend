import { UserRole } from "@prisma/client";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { roleMiddleware } from "./role";

function runMiddleware(
  allowedRoles: UserRole[],
  role: UserRole | undefined,
) {
  const request = {
    user: role
      ? { id: "user-id", email: "user@example.com", role }
      : undefined,
  } as Request;
  let statusCode = 200;
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json: vi.fn(),
  } as unknown as Response;
  const next = vi.fn();

  roleMiddleware(...allowedRoles)(request, response, next);

  return { statusCode, next, response };
}

describe("roleMiddleware", () => {
  it.each([
    UserRole.SECRETARY,
    UserRole.COORDINATOR,
    UserRole.ANALYST,
    UserRole.ADMINISTRATIVE,
  ])("allows %s to read users", (role) => {
    const result = runMiddleware(
      [
        UserRole.SECRETARY,
        UserRole.COORDINATOR,
        UserRole.ANALYST,
        UserRole.ADMINISTRATIVE,
      ],
      role,
    );

    expect(result.next).toHaveBeenCalledOnce();
  });

  it("rejects Technical Responsible from user-read routes", () => {
    const result = runMiddleware(
      [
        UserRole.SECRETARY,
        UserRole.COORDINATOR,
        UserRole.ANALYST,
        UserRole.ADMINISTRATIVE,
      ],
      UserRole.TECHNICAL_RESPONSIBLE,
    );

    expect(result.statusCode).toBe(403);
    expect(result.response.json).toHaveBeenCalledWith({
      error: "User role is not allowed",
    });
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects authenticated non-administrative users from management routes", () => {
    const result = runMiddleware(
      [UserRole.ADMINISTRATIVE],
      UserRole.COORDINATOR,
    );

    expect(result.statusCode).toBe(403);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests", () => {
    const result = runMiddleware([UserRole.ADMINISTRATIVE], undefined);

    expect(result.statusCode).toBe(401);
    expect(result.response.json).toHaveBeenCalledWith({
      error: "User not authenticated",
    });
    expect(result.next).not.toHaveBeenCalled();
  });
});
