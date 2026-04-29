import React, { useEffect, useRef, useState } from "react";
import {
  useGetRecentTransactions,
  getGetRecentTransactionsQueryKey,
  useGetWalletBalances,
  getGetWalletBalancesQueryKey,
} from "@workspace/api-client-react";
import type { Transaction } from "@workspace/api-client-react";
import { AnimatePresence, motion } from "framer-motion";
import { Volume2, VolumeX, DollarSign, AlertTriangle } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface AudioNotifierProps {
  hasInteracted: boolean;
}

type WalletKey = "usa" | "eropa" | "depo" | "depoUsdc";

type NotifKind = "topup" | "low";

interface Notification {
  id: string;
  kind: NotifKind;
  wallet: WalletKey;
  amountUSD: number;
  hash?: string;
  audioSrc: string;
  title: string;
  subtitle: string;
  theme: "blue" | "green" | "purple" | "pink" | "amber";
}

const WALLET_TITLES: Record<WalletKey, string> = {
  usa: "USA Wallet",
  eropa: "Eropa Wallet",
  depo: "Depo USDT",
  depoUsdc: "Depo USDC",
};

const TOPUP_AUDIO: Record<WalletKey, string> = {
  usa: "USA.mp3",
  eropa: "EROPA.mp3",
  depo: "USDT_mengisi.mp3",
  depoUsdc: "USDC_mengisi.mp3",
};

const LOW_AUDIO: Record<WalletKey, string> = {
  usa: "USA_dibawah_500.mp3",
  eropa: "EROPA_dibawah_500.mp3",
  depo: "DEPO_USDT_dibawah_1000.mp3",
  depoUsdc: "DEPO_USDC_dibawah_1000.mp3",
};

const LOW_THRESHOLD: Record<WalletKey, number> = {
  usa: 500,
  eropa: 500,
  depo: 1000,
  depoUsdc: 1000,
};

const TOPUP_THRESHOLD = 1000;

const TOPUP_THEME: Record<WalletKey, Notification["theme"]> = {
  usa: "blue",
  eropa: "green",
  depo: "purple",
  depoUsdc: "pink",
};

function themeClasses(theme: Notification["theme"]) {
  switch (theme) {
    case "blue":
      return {
        card: "bg-blue-950/40 border-blue-500/30 shadow-blue-900/20",
        glow: "from-blue-500/30 to-transparent",
        ping: "bg-blue-400",
        iconBg: "bg-blue-600/20 text-blue-400",
        amount: "text-blue-400",
        button:
          "bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border-blue-500/30",
      };
    case "green":
      return {
        card: "bg-green-950/40 border-green-500/30 shadow-green-900/20",
        glow: "from-green-500/30 to-transparent",
        ping: "bg-green-400",
        iconBg: "bg-green-600/20 text-green-400",
        amount: "text-green-400",
        button:
          "bg-green-500/10 hover:bg-green-500/20 text-green-300 border-green-500/30",
      };
    case "purple":
      return {
        card: "bg-purple-950/40 border-purple-500/30 shadow-purple-900/20",
        glow: "from-purple-500/30 to-transparent",
        ping: "bg-purple-400",
        iconBg: "bg-purple-600/20 text-purple-400",
        amount: "text-purple-400",
        button:
          "bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border-purple-500/30",
      };
    case "pink":
      return {
        card: "bg-pink-950/40 border-pink-500/30 shadow-pink-900/20",
        glow: "from-pink-500/30 to-transparent",
        ping: "bg-pink-400",
        iconBg: "bg-pink-600/20 text-pink-400",
        amount: "text-pink-400",
        button:
          "bg-pink-500/10 hover:bg-pink-500/20 text-pink-300 border-pink-500/30",
      };
    case "amber":
      return {
        card: "bg-amber-950/40 border-amber-500/30 shadow-amber-900/20",
        glow: "from-amber-500/30 to-transparent",
        ping: "bg-amber-400",
        iconBg: "bg-amber-600/20 text-amber-400",
        amount: "text-amber-400",
        button:
          "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30",
      };
  }
}

export function AudioNotifier({ hasInteracted }: AudioNotifierProps) {
  const { data: txData } = useGetRecentTransactions({
    query: {
      refetchInterval: 30000,
      queryKey: getGetRecentTransactionsQueryKey(),
    },
  });

  const { data: balanceData } = useGetWalletBalances({
    query: {
      refetchInterval: 30000,
      queryKey: getGetWalletBalancesQueryKey(),
    },
  });

  const seenHashes = useRef<Set<string>>(new Set());
  const lowAlertActive = useRef<Record<WalletKey, boolean>>({
    usa: false,
    eropa: false,
    depo: false,
    depoUsdc: false,
  });
  const initialBalanceLoaded = useRef(false);

  const [queue, setQueue] = useState<Notification[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 1. Detect new large incoming transactions for ALL 4 wallets
  useEffect(() => {
    if (!txData?.transactions) return;

    const newNotifs: Notification[] = [];

    txData.transactions.forEach((tx: Transaction) => {
      if (seenHashes.current.has(tx.hash)) return;
      seenHashes.current.add(tx.hash);

      if (tx.amountUSD < TOPUP_THRESHOLD) return;

      const w = tx.wallet.toLowerCase() as WalletKey;
      if (!(w in TOPUP_AUDIO)) return;

      newNotifs.push({
        id: `topup-${tx.hash}`,
        kind: "topup",
        wallet: w,
        amountUSD: tx.amountUSD,
        hash: tx.hash,
        audioSrc: `${import.meta.env.BASE_URL}${TOPUP_AUDIO[w]}`,
        title: WALLET_TITLES[w],
        subtitle: `Hash: ${tx.hash.slice(0, 8)}...${tx.hash.slice(-6)}`,
        theme: TOPUP_THEME[w],
      });
    });

    if (newNotifs.length > 0) {
      setQueue((prev) => [...prev, ...newNotifs]);
    }
  }, [txData]);

  // 2. Detect low balance crossings for ALL 4 wallets
  useEffect(() => {
    if (!balanceData) return;

    const wallets: WalletKey[] = ["usa", "eropa", "depo", "depoUsdc"];
    const newNotifs: Notification[] = [];

    wallets.forEach((w) => {
      const info = balanceData[w];
      if (!info) return;

      const threshold = LOW_THRESHOLD[w];
      const isLow = info.balanceUSD < threshold;

      if (isLow && !lowAlertActive.current[w]) {
        // Skip the very first poll so we don't blast all alarms on page load
        // unless the balance genuinely just crossed below the threshold.
        // We always honor the low state once initial snapshot is taken.
        if (initialBalanceLoaded.current) {
          newNotifs.push({
            id: `low-${w}-${Date.now()}`,
            kind: "low",
            wallet: w,
            amountUSD: info.balanceUSD,
            audioSrc: `${import.meta.env.BASE_URL}${LOW_AUDIO[w]}`,
            title: WALLET_TITLES[w],
            subtitle: `Saldo di bawah ${formatCurrency(threshold)}`,
            theme: "amber",
          });
        }
        lowAlertActive.current[w] = true;
      } else if (!isLow && lowAlertActive.current[w]) {
        // Balance recovered — reset so future drops can re-trigger
        lowAlertActive.current[w] = false;
      }
    });

    if (!initialBalanceLoaded.current) {
      initialBalanceLoaded.current = true;
      // On first load, fire alerts for any wallets that are already low
      wallets.forEach((w) => {
        const info = balanceData[w];
        if (!info) return;
        if (info.balanceUSD < LOW_THRESHOLD[w]) {
          newNotifs.push({
            id: `low-${w}-${Date.now()}`,
            kind: "low",
            wallet: w,
            amountUSD: info.balanceUSD,
            audioSrc: `${import.meta.env.BASE_URL}${LOW_AUDIO[w]}`,
            title: WALLET_TITLES[w],
            subtitle: `Saldo di bawah ${formatCurrency(LOW_THRESHOLD[w])}`,
            theme: "amber",
          });
        }
      });
    }

    if (newNotifs.length > 0) {
      setQueue((prev) => {
        // Avoid stacking duplicates of the same low-wallet alert if one already queued
        const existingLowWallets = new Set(
          prev.filter((n) => n.kind === "low").map((n) => n.wallet),
        );
        const filtered = newNotifs.filter(
          (n) => n.kind !== "low" || !existingLowWallets.has(n.wallet),
        );
        return filtered.length > 0 ? [...prev, ...filtered] : prev;
      });
    }
  }, [balanceData]);

  // 3. Audio playback driver
  useEffect(() => {
    if (hasInteracted && !playingId && queue.length > 0) {
      const next = queue[0];
      setPlayingId(next.id);

      const audio = new Audio(next.audioSrc);
      audio.loop = true;
      audio.volume = 0.8;

      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch((e) =>
          console.error("[AudioNotifier] Auto-play prevented:", e),
        );
      }

      audioRef.current = audio;
    }
  }, [queue, playingId, hasInteracted]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const handleStop = (id: string) => {
    if (playingId === id && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
      setPlayingId(null);
    }
    setQueue((prev) => prev.filter((n) => n.id !== id));
  };

  const handleDismissAll = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
    setQueue([]);
  };

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col items-end gap-3 pointer-events-none">
      {queue.length > 1 && (
        <motion.button
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="pointer-events-auto text-xs font-semibold text-muted-foreground hover:text-foreground bg-background/50 backdrop-blur-md px-3 py-1.5 rounded-full border border-border transition-colors mr-1 mb-1"
          onClick={handleDismissAll}
        >
          Dismiss All
        </motion.button>
      )}

      <AnimatePresence>
        {queue.map((notif) => {
          const isPlaying = playingId === notif.id;
          const t = themeClasses(notif.theme);
          const isLow = notif.kind === "low";

          return (
            <motion.div
              key={notif.id}
              layout
              initial={{ opacity: 0, x: 100, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, x: 50 }}
              transition={{ type: "spring", stiffness: 400, damping: 30 }}
              className="pointer-events-auto"
            >
              <div
                className={`
                  flex items-center gap-4 p-4 rounded-2xl shadow-2xl backdrop-blur-xl border-2
                  w-[380px] sm:w-[420px] max-w-[90vw] overflow-hidden relative group
                  ${t.card}
                `}
              >
                <div
                  className={`absolute inset-0 opacity-20 bg-gradient-to-r ${t.glow}`}
                />

                <div className="relative z-10 flex-shrink-0">
                  <div
                    className={`absolute inset-0 rounded-full animate-ping opacity-50 ${t.ping}`}
                  />
                  <div
                    className={`relative flex items-center justify-center w-12 h-12 rounded-full border border-white/10 ${t.iconBg}`}
                  >
                    {isLow ? (
                      <AlertTriangle className="w-6 h-6" />
                    ) : (
                      <DollarSign className="w-6 h-6" />
                    )}
                  </div>
                </div>

                <div className="flex-1 min-w-0 z-10">
                  <h4 className="font-display font-bold text-lg text-foreground truncate flex items-center gap-2">
                    {notif.title}
                    {isPlaying && (
                      <Volume2 className="w-4 h-4 text-foreground/70 animate-pulse" />
                    )}
                  </h4>
                  <p
                    className={`font-mono text-xl font-bold mt-1 tracking-tight ${t.amount}`}
                  >
                    {isLow ? "" : "+"}
                    {formatCurrency(notif.amountUSD)}
                  </p>
                  <p className="text-xs text-muted-foreground truncate mt-1">
                    {notif.subtitle}
                  </p>
                </div>

                <button
                  onClick={() => handleStop(notif.id)}
                  className={`
                    relative z-10 flex-shrink-0 flex items-center justify-center
                    w-12 h-12 rounded-xl border transition-all duration-200
                    hover:scale-105 active:scale-95
                    ${t.button}
                  `}
                  title="Stop Alarm"
                >
                  <VolumeX className="w-5 h-5" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
