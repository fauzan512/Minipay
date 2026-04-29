import express, { type Express } from "express";
import cors from "cors";
import router from "./routes/index.js";
import { startMonitoring } from "./lib/walletMonitor.js";
import { registerWebhook, isTelegramConfigured } from "./lib/telegram.js";

const app: Express = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

startMonitoring(30000);

// Register Telegram webhook on startup (production only — avoids overriding
// the production webhook with a transient dev URL on every restart).
if (isTelegramConfigured() && process.env.NODE_ENV === "production") {
  const domains = (process.env.REPLIT_DOMAINS ?? "").split(",").map((d) => d.trim()).filter(Boolean);
  const publicDomain = domains.find((d) => d.endsWith(".replit.app")) ?? domains[0];
  if (publicDomain) {
    const publicUrl = `https://${publicDomain}`;
    registerWebhook(publicUrl).catch((err) =>
      console.error("[Startup] Telegram webhook registration error:", err),
    );
  } else {
    console.warn("[Startup] No public domain found; Telegram webhook not registered");
  }
}

export default app;
