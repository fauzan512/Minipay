import { Router, type IRouter } from "express";
import { handleTelegramUpdate, getWebhookSecret } from "../lib/telegram.js";

const router: IRouter = Router();

router.post("/telegram/webhook", async (req, res) => {
  const incomingSecret = req.header("X-Telegram-Bot-Api-Secret-Token");
  if (incomingSecret !== getWebhookSecret()) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  res.status(200).json({ ok: true });

  try {
    await handleTelegramUpdate(req.body);
  } catch (err) {
    console.error("[Telegram webhook] Handler error:", err);
  }
});

export default router;
