import { getBalances, getDefaultBalances, forceRefresh } from "./walletMonitor.js";
import {
  addSubscriber,
  removeSubscriber,
  isSubscribed,
  listSubscribers,
  countSubscribers,
} from "./subscribers.js";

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
    from?: { id: number; first_name?: string; username?: string };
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
  if (!BOT_TOKEN) {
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

  // Build recipient list: owner + all subscribers (deduplicated)
  const recipients = new Set<string>();
  if (CHAT_ID) recipients.add(String(CHAT_ID));

  try {
    const subs = await listSubscribers();
    for (const sub of subs) recipients.add(sub.chatId);
  } catch (err) {
    console.error("[Telegram] Failed to load subscribers:", err);
  }

  if (recipients.size === 0) {
    console.warn("[Telegram] No recipients configured for topup notification");
    return;
  }

  // Send to all in parallel; failures for individual recipients shouldn't block others
  await Promise.allSettled(
    Array.from(recipients).map((chatId) => sendMessage(chatId, text)),
  );
  console.log(`[Telegram] Topup notification sent to ${recipients.size} recipient(s)`);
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

function isOwner(chatId: number | string): boolean {
  return Boolean(CHAT_ID) && String(chatId) === String(CHAT_ID);
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg || !msg.text) return;

  const fromChatId = msg.chat.id;
  const fromUser = msg.from;
  const text = msg.text.trim().toLowerCase();
  const command = text.split(/[@\s]/)[0];

  switch (command) {
    case "/start":
      await sendMessage(
        fromChatId,
        "👋 <b>Selamat datang di CELO Wallet Watch Bot</b>\n\n" +
          "Bot ini memantau 4 wallet developer di jaringan CELO.\n\n" +
          "Perintah yang tersedia:\n" +
          "/check — Cek saldo semua wallet\n" +
          "/subscribe — Berlangganan notifikasi saldo masuk\n" +
          "/unsubscribe — Berhenti berlangganan\n" +
          "/myid — Lihat Chat ID Anda\n" +
          "/help — Lihat bantuan",
      );
      break;

    case "/help":
      await sendMessage(
        fromChatId,
        "<b>Bantuan</b>\n\n" +
          "/check (atau /saldo, /balance) — Tampilkan saldo terkini semua wallet (Depo USDT, Depo USDC, USA, Eropa)\n" +
          "/subscribe — Daftarkan diri untuk dapat notifikasi otomatis setiap kali ada saldo masuk ≥ $1.000\n" +
          "/unsubscribe — Berhenti dapat notifikasi\n" +
          "/status — Cek status langganan Anda\n" +
          "/myid — Tampilkan Chat ID Telegram Anda\n" +
          "/refresh — (khusus owner) Paksa polling ulang ke blockchain\n" +
          "/subs — (khusus owner) Lihat jumlah subscriber",
      );
      break;

    case "/myid":
      await sendMessage(
        fromChatId,
        `🆔 Chat ID Anda: <code>${escapeHTML(String(fromChatId))}</code>`,
      );
      break;

    case "/check":
    case "/saldo":
    case "/balance": {
      const reply = await buildBalancesMessage();
      await sendMessage(fromChatId, reply);
      break;
    }

    case "/subscribe":
    case "/sub": {
      try {
        const result = await addSubscriber({
          chatId: String(fromChatId),
          firstName: fromUser?.first_name,
          username: fromUser?.username,
        });
        if (result.added) {
          await sendMessage(
            fromChatId,
            "✅ <b>Berhasil berlangganan!</b>\n\n" +
              "Anda akan menerima notifikasi otomatis setiap kali ada saldo masuk ≥ $1.000 ke salah satu wallet.\n\n" +
              "Ketik /unsubscribe kapan saja untuk berhenti.",
          );
        } else {
          await sendMessage(
            fromChatId,
            "ℹ️ Anda sudah berlangganan. Ketik /unsubscribe untuk berhenti.",
          );
        }
      } catch (err) {
        console.error("[Telegram] subscribe error:", err);
        await sendMessage(fromChatId, "❌ Gagal mendaftar. Coba lagi nanti.");
      }
      break;
    }

    case "/unsubscribe":
    case "/unsub": {
      try {
        const result = await removeSubscriber(String(fromChatId));
        if (result.removed) {
          await sendMessage(
            fromChatId,
            "👋 Anda telah berhenti berlangganan. Ketik /subscribe kapan saja untuk daftar lagi.",
          );
        } else {
          await sendMessage(
            fromChatId,
            "ℹ️ Anda belum berlangganan. Ketik /subscribe untuk daftar.",
          );
        }
      } catch (err) {
        console.error("[Telegram] unsubscribe error:", err);
        await sendMessage(fromChatId, "❌ Gagal memproses. Coba lagi nanti.");
      }
      break;
    }

    case "/status": {
      try {
        const subscribed = await isSubscribed(String(fromChatId));
        await sendMessage(
          fromChatId,
          subscribed
            ? "✅ Status: <b>Berlangganan</b>\n\nAnda akan dapat notifikasi saldo masuk. Ketik /unsubscribe untuk berhenti."
            : "❌ Status: <b>Tidak berlangganan</b>\n\nKetik /subscribe untuk dapat notifikasi otomatis.",
        );
      } catch (err) {
        console.error("[Telegram] status error:", err);
        await sendMessage(fromChatId, "❌ Gagal cek status. Coba lagi nanti.");
      }
      break;
    }

    case "/subs": {
      if (!isOwner(fromChatId)) {
        await sendMessage(fromChatId, "⛔ Perintah ini hanya untuk pemilik bot.");
        return;
      }
      try {
        const total = await countSubscribers();
        await sendMessage(
          fromChatId,
          `📋 <b>Total subscriber:</b> ${total} orang`,
        );
      } catch (err) {
        await sendMessage(fromChatId, `❌ Gagal: ${escapeHTML(String(err))}`);
      }
      break;
    }

    case "/refresh": {
      if (!isOwner(fromChatId)) {
        await sendMessage(
          fromChatId,
          "⛔ Perintah /refresh hanya untuk pemilik bot. Gunakan /check untuk lihat saldo terkini.",
        );
        return;
      }
      await sendMessage(fromChatId, "⏳ Memaksa polling ulang ke blockchain...");
      try {
        await forceRefresh();
        const reply = await buildBalancesMessage();
        await sendMessage(fromChatId, reply);
      } catch (err) {
        await sendMessage(fromChatId, `❌ Gagal refresh: ${escapeHTML(String(err))}`);
      }
      break;
    }

    default:
      await sendMessage(
        fromChatId,
        "❓ Perintah tidak dikenali. Coba /check, /subscribe, /myid, atau /help.",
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
