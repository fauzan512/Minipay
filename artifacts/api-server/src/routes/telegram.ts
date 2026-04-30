import { Router, type IRouter } from "express";
import { handleTelegramUpdate, getWebhookSecret } from "../lib/telegram.js";

const router: IRouter = Router();

router.post("/telegram/webhook", async (req, res) => {
  const incomingSecret = req.header("X-Telegram-Bot-Api-Secret-Token");
  if (incomingSecret !== getWebhookSecret()) {
    console.warn(
      `[Telegram webhook] 401 unauthorized — bad/missing secret token from ${req.ip}`,
    );
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const update = req.body as { message?: { text?: string; chat?: { id?: number } } };
  const text = update?.message?.text;
  const chatId = update?.message?.chat?.id;
  if (text) {
    console.log(`[Telegram webhook] received: chat=${chatId} text="${text}"`);
  }

  res.status(200).json({ ok: true });

  try {
    await handleTelegramUpdate(req.body);
  } catch (err) {
    console.error("[Telegram webhook] Handler error:", err);
  }
});

export default router;
