import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import walletsRouter from "./wallets.js";
import telegramRouter from "./telegram.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(walletsRouter);
router.use(telegramRouter);

export default router;
