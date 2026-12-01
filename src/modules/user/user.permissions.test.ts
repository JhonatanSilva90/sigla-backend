import { UserRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  canCreateUserRole,
  userCreationPermission,
} from "./user.permissions";

const secretaryAndCoordinatorTargets = [
  UserRole.ANALYST,
  UserRole.ADMINISTRATIVE,
  UserRole.TECHNICAL_RESPONSIBLE,
];

describe("canCreateUserRole", () => {
  it.each([UserRole.SECRETARY, UserRole.COORDINATOR])(
    "%s can create only the allowed profiles",
    (creatorRole) => {
      for (const targetRole of secretaryAndCoordinatorTargets) {
        expect(canCreateUserRole(creatorRole, targetRole)).toBe(true);
      }

      expect(canCreateUserRole(creatorRole, UserRole.SECRETARY)).toBe(false);
      expect(canCreateUserRole(creatorRole, UserRole.COORDINATOR)).toBe(false);
    },
  );

  it("allows Administrative to create every profile", () => {
    for (const targetRole of Object.values(UserRole)) {
      expect(canCreateUserRole(UserRole.ADMINISTRATIVE, targetRole)).toBe(true);
    }
  });

  it.each([UserRole.ANALYST, UserRole.TECHNICAL_RESPONSIBLE])(
    "%s cannot create users",
    (creatorRole) => {
      expect(
        canCreateUserRole(creatorRole, UserRole.TECHNICAL_RESPONSIBLE),
      ).toBe(false);
    },
  );
});

describe("userCreationPermission", () => {
  function runMiddleware(
    role: UserRole | undefined,
    requestedRole: unknown,
  ) {
    const request = {
      user: role
        ? { id: "user-id", email: "user@example.com", role }
        : undefined,
      body: requestedRole === undefined ? {} : { role: requestedRole },
    } as Request;
    let statusCode = 200;
    const response = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn() as NextFunction;

    userCreationPermission(request, response, next);

    return { statusCode, next, response };
  }

  it("rejects unauthenticated requests", () => {
    const result = runMiddleware(undefined, UserRole.ANALYST);

    expect(result.statusCode).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects an invalid requested role", () => {
    const result = runMiddleware(UserRole.ADMINISTRATIVE, "UNKNOWN");

    expect(result.statusCode).toBe(400);
    expect(result.response.json).toHaveBeenCalledWith({
      error: "Invalid user role",
    });
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects a role assignment outside the creator's permissions", () => {
    const result = runMiddleware(
      UserRole.COORDINATOR,
      UserRole.SECRETARY,
    );

    expect(result.statusCode).toBe(403);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("allows a permitted role assignment to continue", () => {
    const result = runMiddleware(
      UserRole.SECRETARY,
      UserRole.TECHNICAL_RESPONSIBLE,
    );

    expect(result.next).toHaveBeenCalledOnce();
  });
});
