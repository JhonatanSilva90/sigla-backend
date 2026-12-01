import { UserRole } from "@prisma/client";
import type { Request, Response, NextFunction } from "express";

const creatableRoles: UserRole[] = [
  UserRole.ANALYST,
  UserRole.ADMINISTRATIVE,
  UserRole.TECHNICAL_RESPONSIBLE,
];

export function canCreateUserRole(
  creatorRole: UserRole,
  targetRole: UserRole,
): boolean {
  if (creatorRole === UserRole.ADMINISTRATIVE) {
    return true;
  }

  return (
    (creatorRole === UserRole.SECRETARY ||
      creatorRole === UserRole.COORDINATOR) &&
    creatableRoles.includes(targetRole)
  );
}

export function userCreationPermission(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!req.user) {
    return res.status(401).json({ error: "User not authenticated" });
  }

  const requestedRole: unknown = req.body.role ?? UserRole.SECRETARY;
  const targetRole = Object.values(UserRole).find(
    (role) => role === requestedRole,
  );

  if (!targetRole) {
    return res.status(400).json({ error: "Invalid user role" });
  }

  if (!canCreateUserRole(req.user.role, targetRole)) {
    return res.status(403).json({ error: "User role is not allowed" });
  }

  return next();
}
