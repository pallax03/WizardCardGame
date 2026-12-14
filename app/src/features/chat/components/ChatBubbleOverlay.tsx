"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig } from "motion/react";
import { useLobbySession } from "@/features/lobby-session";
import { useMobileBubbleSlot } from "../model/mobileSlot";
import { useIsDesktop } from "../model/useIsDesktop";
import { useChatStore } from "../store";
import { BubbleToastCard } from "./BubbleToastCard";
import { QueuedToastsPill } from "./QueuedToastsPill";

interface ChatBubbleOverlayProps {
  translations?: Record<string, string>;
}

export function ChatBubbleOverlay({
  translations = {},
}: ChatBubbleOverlayProps) {
  const { lobby } = useLobbySession();
  const isOpen = useChatStore((s) => s.isOpen);
  const toasts = useChatStore((s) => s.toasts);
  const isDesktop = useIsDesktop();
  const mobileSlot = useMobileBubbleSlot();
  const [clearingAll, setClearingAll] = useState(false);

  const playersById = useMemo(
    () => new Map((lobby?.players ?? []).map((player) => [player.id, player])),
    [lobby?.players],
  );

  if (isOpen) return null;

  const maxVisible = isDesktop ? 3 : 1;
  const activeToasts = toasts.slice(0, maxVisible);
  const queuedToasts = toasts.slice(maxVisible);
  const isClearingAll = clearingAll && toasts.length > 1;

  const stackContent = (
    <>
      <QueuedToastsPill
        queuedToasts={queuedToasts}
        totalToasts={toasts.length}
        isClearingAll={isClearingAll}
        playersById={playersById}
      />

      <AnimatePresence>
        {activeToasts.map((toast) => (
          <BubbleToastCard
            key={toast.id}
            toast={toast}
            player={playersById.get(toast.item.playerId)}
            translations={translations}
            totalToasts={toasts.length}
            clearingAll={isClearingAll}
            onClearAllPreview={setClearingAll}
          />
        ))}
      </AnimatePresence>
    </>
  );

  if (!isDesktop && mobileSlot) {
    return createPortal(
      <MotionConfig reducedMotion="user">
        <div className="pointer-events-none flex w-full flex-col items-end gap-1.5">
          {stackContent}
        </div>
      </MotionConfig>,
      mobileSlot,
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="pointer-events-none fixed inset-x-2 bottom-20 z-45 flex flex-col items-end gap-1.5 sm:right-4 sm:bottom-4 sm:left-auto sm:w-96">
        {stackContent}
      </div>
    </MotionConfig>
  );
}
