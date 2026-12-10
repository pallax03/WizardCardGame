"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Loader2, WifiOff } from "lucide-react";
import { t } from "@/ui/i18n/core";

const lobbyI18n = t("lobby");

export function CountdownRing({
  durationSeconds,
  colorClass = "stroke-rose-500",
  size = 36,
  children,
}: {
  durationSeconds: number;
  colorClass?: string;
  size?: number;
  children?: ReactNode;
}) {
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const safeDuration =
    Number.isFinite(durationSeconds) && durationSeconds > 0
      ? durationSeconds
      : 1;

  return (
    <div
      className="relative grid place-items-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          strokeWidth="3"
          className="stroke-white/10"
        />
        <motion.circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          className={colorClass}
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: 0 }}
          animate={{ strokeDashoffset: circumference }}
          transition={{ duration: safeDuration, ease: "linear" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

interface DisconnectOverlayProps {
  timerSeconds: number;
  offlineNames: string;
  isWorking: boolean;
  onBackToLobby: () => void;
}

/**
 * Compact non-blocking banner shown above the hand when the lobby is
 * DISCONNECTING, matching the Trick Won banner style so the table stays visible.
 */
export function DisconnectOverlay({
  timerSeconds,
  offlineNames,
  isWorking,
  onBackToLobby,
}: DisconnectOverlayProps) {
  const total =
    Number.isFinite(timerSeconds) && timerSeconds > 0 ? timerSeconds : 30;
  const [secondsLeft, setSecondsLeft] = useState(total);

  useEffect(() => {
    const next = total;
    queueMicrotask(() => setSecondsLeft(next));
  }, [total]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setTimeout(
      () => setSecondsLeft((s) => Math.max(0, s - 1)),
      1000,
    );
    return () => clearTimeout(id);
  }, [secondsLeft]);

  return (
    <motion.div
      role="alert"
      aria-label={lobbyI18n.disconnectOverlay.title}
      initial={{ opacity: 0, y: 16, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className="w-full flex justify-center px-2"
    >
      <div className="flex items-center gap-2.5 sm:gap-3.5 max-w-full rounded-full border border-rose-500/60 bg-zinc-950/95 px-3 py-1.5 sm:px-4 sm:py-2 shadow-[0_0_30px_rgba(0,0,0,0.65)] backdrop-blur-md">
        <CountdownRing
          key={total}
          durationSeconds={total}
          colorClass="stroke-rose-500"
          size={36}
        >
          <span className="font-mono text-xs font-black text-rose-300">
            {secondsLeft}
          </span>
        </CountdownRing>

        <div className="flex flex-col min-w-0">
          <span className="flex items-center gap-1 text-[11px] sm:text-xs font-black text-rose-300 truncate max-w-48 sm:max-w-64">
            <WifiOff className="size-3 shrink-0" />
            <span className="truncate">{offlineNames}</span>
          </span>
          <span className="text-[10px] sm:text-[11px] font-semibold text-zinc-300 truncate max-w-48 sm:max-w-64">
            {secondsLeft > 0
              ? lobbyI18n.disconnectingTimer(secondsLeft)
              : lobbyI18n.disconnectOverlay.expired}
          </span>
        </div>

        <button
          type="button"
          disabled={isWorking}
          onClick={onBackToLobby}
          className="flex items-center gap-1 rounded-full border border-zinc-600/60 bg-zinc-800/90 px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-zinc-100 transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 shrink-0 whitespace-nowrap"
        >
          {isWorking ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ArrowLeft className="size-3.5" />
          )}
          <span className="hidden sm:inline">
            {lobbyI18n.disconnectOverlay.backToLobby}
          </span>
          <span className="sm:hidden">Lobby</span>
        </button>
      </div>
    </motion.div>
  );
}
