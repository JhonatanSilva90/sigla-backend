import { Router } from "express";
import { UserController } from "../user/user.controller";
import { authMiddleware } from "../../middlewares/auth";

const routes = Router();
const controller = new UserController();

routes.post("/login", controller.login.bind(controller));
routes.get("/me", authMiddleware, controller.me.bind(controller));

export default routes;
