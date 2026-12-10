"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { t } from "@/ui/i18n/core";
import {
  LogOut,
  Play,
  Loader2,
  Trash2,
  TriangleAlert,
  Pause,
  Home,
} from "lucide-react";
import { LobbyActionsProps } from "../types";

const lobbyI18n = t("lobby");

type ConfirmAction = "start" | "discard" | "leave" | null;

export function LobbyActions({
  isLeaving,
  isStarting,
  onLeave,
  onStart,
  isResuming,
  isDiscarding,
  onDiscard,
  disableStart,
  discardMode = "paused",
  status = "WAITING",
  isPausing,
  onPause,
  onExitHome,
}: LobbyActionsProps) {
  const busy = isLeaving || isStarting || isDiscarding || isPausing;
  const [confirming, setConfirming] = useState<ConfirmAction>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(null), 5000);
    const onPointerDown = (event: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) {
        setConfirming(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [confirming]);

  useEffect(() => {
    queueMicrotask(() => setConfirming(null));
  }, [status]);

  const isWaiting = status === "WAITING";
  const isPaused = status === "PAUSED";
  const isDisconnecting = status === "DISCONNECTING";
  const isFinished = status === "FINISHED";
  const showDiscardMain = (isPaused || isFinished) && Boolean(onDiscard);
  const startDisabled = busy || Boolean(disableStart) || isDisconnecting;

  const handleStartClick = () => {
    if (startDisabled) return;
    if (confirming !== "start") {
      setConfirming("start");
      return;
    }
    setConfirming(null);
    onStart();
  };

  const handleDiscardClick = () => {
    if (!onDiscard || busy) return;
    if (confirming !== "discard") {
      setConfirming("discard");
      return;
    }
    setConfirming(null);
    onDiscard();
  };

  const handleLeaveClick = () => {
    if (busy) return;
    if (confirming !== "leave") {
      setConfirming("leave");
      return;
    }
    setConfirming(null);
    onLeave();
  };

  const startShortLabel = isResuming
    ? lobbyI18n.actions.resumeGame
    : lobbyI18n.actions.startGame;
  const startConfirmLabel = isResuming
    ? lobbyI18n.actions.confirmResume
    : lobbyI18n.actions.confirmStart;
  const discardConfirmLabel =
    discardMode === "finished"
      ? lobbyI18n.actions.discardFinished
      : lobbyI18n.actions.discardPaused;

  const isConfirmingStart = confirming === "start";
  const isConfirmingDiscard = confirming === "discard";
  const isConfirmingLeave = confirming === "leave";

  return (
    <div className="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-3 pointer-events-none">
      <motion.div
        ref={dockRef}
        layout
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-zinc-700/80 bg-zinc-950/92 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.75)] backdrop-blur-md max-w-full"
      >
        {/* Secondary FAB (left): Discard / Leave / Home */}
        {showDiscardMain ? (
          <motion.button
            layout
            type="button"
            disabled={busy}
            onClick={handleDiscardClick}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className={`inline-flex items-center justify-center gap-2 h-11 rounded-full font-bold text-sm cursor-pointer transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
              isConfirmingDiscard
                ? "px-5 bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)]"
                : confirming !== null
                  ? "w-11 px-0 bg-zinc-900 border border-zinc-700 text-rose-400 hover:bg-zinc-800"
                  : "px-4 bg-zinc-900 border border-zinc-700/80 text-rose-400 hover:bg-zinc-800"
            }`}
            title={lobbyI18n.actions.discardShort}
          >
            {isDiscarding ? (
              <Loader2 className="size-4.5 animate-spin shrink-0" />
            ) : isConfirmingDiscard ? (
              <TriangleAlert className="size-4.5 shrink-0" />
            ) : (
              <Trash2 className="size-4.5 shrink-0" />
            )}
            {isDiscarding ? (
              <span>{lobbyI18n.actions.discarding}</span>
            ) : isConfirmingDiscard ? (
              <span>{discardConfirmLabel}</span>
            ) : confirming === null ? (
              <span>{lobbyI18n.actions.discardShort}</span>
            ) : null}
          </motion.button>
        ) : isWaiting ? (
          <motion.button
            layout
            type="button"
            disabled={busy}
            onClick={handleLeaveClick}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className={`inline-flex items-center justify-center gap-2 h-11 rounded-full font-bold text-sm cursor-pointer transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
              isConfirmingLeave
                ? "px-5 bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)]"
                : confirming !== null
                  ? "w-11 px-0 bg-zinc-900 border border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                  : "px-4 bg-zinc-900 border border-zinc-700/80 text-zinc-200 hover:bg-zinc-800"
            }`}
            title={lobbyI18n.actions.leave}
          >
            {isLeaving ? (
              <Loader2 className="size-4.5 animate-spin shrink-0" />
            ) : (
              <LogOut className="size-4.5 shrink-0" />
            )}
            {isLeaving ? (
              <span>{lobbyI18n.actions.leaving}</span>
            ) : isConfirmingLeave ? (
              <span>{lobbyI18n.actions.confirmLeave}</span>
            ) : confirming === null ? (
              <span>{lobbyI18n.actions.leave}</span>
            ) : null}
          </motion.button>
        ) : (
          onExitHome && (
            <motion.button
              layout
              type="button"
              disabled={busy}
              onClick={onExitHome}
              transition={{ type: "spring", stiffness: 440, damping: 32 }}
              className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-full border border-zinc-700/80 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 font-bold text-sm cursor-pointer transition-colors whitespace-nowrap disabled:opacity-45"
              title={lobbyI18n.actions.exitHome}
            >
              <Home className="size-4.5 shrink-0" />
              {confirming === null && <span>{lobbyI18n.actions.exitHome}</span>}
            </motion.button>
          )
        )}

        {/* Primary FAB (right): Start / Resume */}
        {!isFinished && (
          <motion.button
            layout
            type="button"
            disabled={startDisabled}
            onClick={handleStartClick}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className={`inline-flex items-center justify-center gap-2 h-11 rounded-full font-bold text-sm cursor-pointer transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
              isConfirmingStart
                ? "px-5 bg-emerald-400 text-zinc-950 shadow-[0_0_20px_rgba(52,211,153,0.45)]"
                : confirming !== null
                  ? "w-11 px-0 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                  : "px-4 bg-white text-zinc-950 hover:bg-zinc-200"
            }`}
            title={startShortLabel}
          >
            {isStarting ? (
              <Loader2 className="size-4.5 animate-spin shrink-0" />
            ) : (
              <Play className="size-4.5 fill-current shrink-0" />
            )}
            {confirming === null && <span>{startShortLabel}</span>}
            {isConfirmingStart && <span>{startConfirmLabel}</span>}
          </motion.button>
        )}

        {/* Pause FAB when disconnecting */}
        {isDisconnecting && onPause && (
          <motion.button
            layout
            type="button"
            disabled={busy}
            onClick={onPause}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-full border border-amber-500/60 bg-amber-950/60 text-amber-300 hover:bg-amber-900/50 font-bold text-sm cursor-pointer transition-colors whitespace-nowrap disabled:opacity-45"
          >
            {isPausing ? (
              <Loader2 className="size-4.5 animate-spin shrink-0" />
            ) : (
              <Pause className="size-4.5 shrink-0" />
            )}
            <span>
              {isPausing
                ? lobbyI18n.actions.pausing
                : lobbyI18n.actions.pauseGame}
            </span>
          </motion.button>
        )}
      </motion.div>
    </div>
  );
}
