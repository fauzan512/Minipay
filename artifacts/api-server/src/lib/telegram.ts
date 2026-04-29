const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

const WALLET_LABELS: Record<string, string> = {
  depo: "Depo USDT",
  depoUsdc: "Depo USDC",
  usa: "Wallet USA",
  eropa: "Wallet Eropa",
};

interface TopupPayload {
  wallet: string;
  tokenSymbol: string;
  amountUSD: number;
  hash: string;
  from: string;
  timestamp: string;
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

export async function sendTopupNotification(tx: TopupPayload): Promise<void> {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.warn("[Telegram] Not configured; skipping notification");
    return;
  }

  const label = WALLET_LABELS[tx.wallet] ?? tx.wallet;
  const explorer = `https://celoscan.io/tx/${tx.hash}`;
  const when = new Date(tx.timestamp).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour12: false,
  });

  const text =
    `<b>💰 Saldo Masuk — ${escapeHTML(label)}</b>\n\n` +
    `<b>Jumlah:</b> +${escapeHTML(formatUSD(tx.amountUSD))} ${escapeHTML(tx.tokenSymbol)}\n` +
    `<b>Waktu:</b> ${escapeHTML(when)} WIB\n` +
    `<b>Dari:</b> <code>${escapeHTML(tx.from)}</code>\n\n` +
    `<a href="${escapeHTML(explorer)}">Lihat di CeloScan</a>`;

  try {
    const resp = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: CHAT_ID,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!resp.ok) {
      const body = await resp.text();
      console.error(
        `[Telegram] sendMessage failed ${resp.status}: ${body.slice(0, 300)}`,
      );
    }
  } catch (err) {
    console.error("[Telegram] sendMessage error:", err);
  }
}
