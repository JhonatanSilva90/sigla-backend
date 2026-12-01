import { Request, Response, NextFunction } from "express";
import { UserRole } from "@prisma/client";

export function roleMiddleware(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: "User not authenticated" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "User role is not allowed" });
    }

    return next();
  };
}
