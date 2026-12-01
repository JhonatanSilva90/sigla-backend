import { Router } from "express";
import userRoutes from "../modules/user/user.routes";
import authRoutes from "../modules/auth/auth.routes";
import licenseRoutes from "../modules/license/license.routes";

const routes = Router();

routes.get("/health", (_req, res) => {
  return res.json({ status: "ok" });
});

routes.use("/auth", authRoutes);
routes.use("/users", userRoutes);
routes.use("/licenses", licenseRoutes);

export default routes;
