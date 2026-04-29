import { getBalances, getDefaultBalances, forceRefresh } from "./walletMonitor.js";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const WEBHOOK_SECRET = BOT_TOKEN ? BOT_TOKEN.split(":")[1]?.slice(0, 32) ?? "secret" : "secret";

const WALLET_LABELS: Record<string, string> = {
  depo: "Depo USDT",
  depoUsdc: "Depo USDC",
  usa: "Wallet USA",
  eropa: "Wallet Eropa",
};

const WALLET_EMOJI: Record<string, string> = {
  depo: "💜",
  depoUsdc: "💗",
  usa: "💙",
  eropa: "💚",
};

interface TopupPayload {
  wallet: string;
  tokenSymbol: string;
  amountUSD: number;
  hash: string;
  from: string;
  timestamp: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string };
    text?: string;
  };
}

function formatUSD(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function escapeHTML(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function isTelegramConfigured(): boolean {
  return Boolean(BOT_TOKEN && CHAT_ID);
}

export function getWebhookSecret(): string {
  return WEBHOOK_SECRET;
}

async function tgRequest(method: string, body: unknown): Promise<unknown> {
  if (!BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN not configured");
  const resp = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const json = await resp.json();
  if (!resp.ok) {
    console.error(`[Telegram] ${method} failed:`, json);
  }
  return json;
}

async function sendMessage(chatId: number | string, text: string): Promise<void> {
  if (!BOT_TOKEN) {
    console.warn("[Telegram] Not configured; skipping message");
    return;
  }
  try {
    await tgRequest("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });
  } catch (err) {
    console.error("[Telegram] sendMessage error:", err);
  }
}

export async function sendTopupNotification(tx: TopupPayload): Promise<void> {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.warn("[Telegram] Not configured; skipping notification");
    return;
  }

  const label = WALLET_LABELS[tx.wallet] ?? tx.wallet;
  const emoji = WALLET_EMOJI[tx.wallet] ?? "💰";
  const explorer = `https://celoscan.io/tx/${tx.hash}`;
  const when = new Date(tx.timestamp).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });

  const text =
    `${emoji} <b>Saldo Masuk — ${escapeHTML(label)}</b>\n\n` +
    `<b>Jumlah:</b> +${escapeHTML(formatUSD(tx.amountUSD))} ${escapeHTML(tx.tokenSymbol)}\n` +
    `<b>Waktu:</b> ${escapeHTML(when)} WIB\n` +
    `<b>Dari:</b> <code>${escapeHTML(tx.from)}</code>\n\n` +
    `<a href="${escapeHTML(explorer)}">Lihat di CeloScan</a>`;

  await sendMessage(CHAT_ID, text);
}

async function buildBalancesMessage(): Promise<string> {
  const balances = getBalances() ?? getDefaultBalances();
  const order: Array<keyof typeof balances> = ["depo", "depoUsdc", "usa", "eropa"];

  const lines: string[] = [`📊 <b>Cek Saldo Wallet</b>\n`];
  let total = 0;

  for (const key of order) {
    if (key === "lastPolled") continue;
    const w = balances[key];
    if (typeof w === "string") continue;
    const label = WALLET_LABELS[key as string] ?? w.name;
    const emoji = WALLET_EMOJI[key as string] ?? "•";
    lines.push(
      `${emoji} <b>${escapeHTML(label)}</b>\n   ${escapeHTML(formatUSD(w.balanceUSD))}`,
    );
    total += w.balanceUSD;
  }

  lines.push(`\n<b>Total:</b> ${escapeHTML(formatUSD(total))}`);
  const polled = new Date(balances.lastPolled).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });
  lines.push(`<i>Last poll: ${escapeHTML(polled)} WIB</i>`);

  return lines.join("\n");
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg || !msg.text) return;

  const fromChatId = msg.chat.id;

  // Restrict to the configured CHAT_ID for security
  if (CHAT_ID && String(fromChatId) !== String(CHAT_ID)) {
    await sendMessage(
      fromChatId,
      "⛔ Akses ditolak. Bot ini hanya untuk pemilik yang terdaftar.",
    );
    return;
  }

  const text = msg.text.trim().toLowerCase();
  const command = text.split(/[@\s]/)[0];

  switch (command) {
    case "/start":
      await sendMessage(
        fromChatId,
        "👋 <b>Selamat datang di CELO Watch Bot</b>\n\n" +
          "Perintah yang tersedia:\n" +
          "/check — Cek saldo semua wallet\n" +
          "/refresh — Paksa update saldo dari blockchain\n" +
          "/help — Lihat bantuan",
      );
      break;

    case "/help":
      await sendMessage(
        fromChatId,
        "<b>Bantuan</b>\n\n" +
          "/check — Tampilkan saldo terkini semua wallet (Depo USDT, Depo USDC, USA, Eropa)\n" +
          "/refresh — Paksa polling ulang ke blockchain, lalu tampilkan saldonya\n\n" +
          "Bot juga mengirim notifikasi otomatis setiap kali ada saldo masuk ≥ $1.000 ke salah satu wallet.",
      );
      break;

    case "/check":
    case "/saldo":
    case "/balance": {
      const text = await buildBalancesMessage();
      await sendMessage(fromChatId, text);
      break;
    }

    case "/refresh": {
      await sendMessage(fromChatId, "⏳ Memaksa polling ulang ke blockchain...");
      try {
        await forceRefresh();
        const text = await buildBalancesMessage();
        await sendMessage(fromChatId, text);
      } catch (err) {
        await sendMessage(fromChatId, `❌ Gagal refresh: ${escapeHTML(String(err))}`);
      }
      break;
    }

    default:
      await sendMessage(
        fromChatId,
        "❓ Perintah tidak dikenali. Coba /check, /refresh, atau /help.",
      );
  }
}

export async function registerWebhook(publicUrl: string): Promise<void> {
  if (!BOT_TOKEN) {
    console.warn("[Telegram] BOT_TOKEN not set, skipping webhook registration");
    return;
  }
  const webhookUrl = `${publicUrl.replace(/\/+$/, "")}/api/telegram/webhook`;
  try {
    const result = (await tgRequest("setWebhook", {
      url: webhookUrl,
      secret_token: WEBHOOK_SECRET,
      allowed_updates: ["message"],
    })) as { ok?: boolean; description?: string };
    if (result.ok) {
      console.log(`[Telegram] Webhook registered at ${webhookUrl}`);
    } else {
      console.error(`[Telegram] Webhook registration failed: ${result.description}`);
    }
  } catch (err) {
    console.error("[Telegram] Webhook registration error:", err);
  }
}
