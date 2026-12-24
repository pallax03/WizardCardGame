"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { motion } from "motion/react";
import { GripVertical, Mail, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";

import { DM_BADGE_CLASS, getMessageTheme } from "@/features/chat/model/theme";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { t } from "@/ui/i18n/core";
import type { StudioError } from "../model/errors";
import type { AdminDialogueLine, DialogueLineInput } from "../model/types";
import { InlineBubbleComposer } from "./InlineBubbleComposer";

const studioI18n = t("dialogueStudio");

export type EditableBubbleProps = {
  line: AdminDialogueLine;
  tone: ActiveTone;
  lang: SupportedDialogueLang;
  canEdit: boolean;
  isBusy: boolean;
  isDragging: boolean;
  muted?: boolean;
  compact?: boolean;
  onDragStartLine: (lineId: string) => void;
  onDragEndLine: () => void;
  onSaveLine: (input: DialogueLineInput) => Promise<StudioError | null>;
  onToggleActive: (line: AdminDialogueLine) => void;
  onDelete: (line: AdminDialogueLine) => void;
};

export function EditableBubble({
  line,
  tone,
  lang,
  canEdit,
  isBusy,
  isDragging,
  muted = false,
  compact = false,
  onDragStartLine,
  onDragEndLine,
  onSaveLine,
  onToggleActive,
  onDelete,
}: EditableBubbleProps) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const text = (lang === "en" ? line.en : line.it).trim();
  const bubbleTheme = getMessageTheme({
    isBot: true,
    isMe: false,
    isPrivate: false,
    tone,
  });

  if (canEdit && editing) {
    return (
      <InlineBubbleComposer
        scenarioId={line.scenarioId}
        tone={line.tone}
        intensity={line.intensity}
        lang={lang}
        initial={line}
        onCancel={() => setEditing(false)}
        onSave={async (input) => {
          const err = await onSaveLine(input);
          if (!err) setEditing(false);
          return err;
        }}
      />
    );
  }

  if (!text) {
    return (
      <motion.button
        layout
        type="button"
        disabled={!canEdit}
        onClick={() => setEditing(true)}
        className={cn(
          "flex items-center justify-between gap-2 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/50 px-3 py-2 text-left text-xs text-zinc-400",
          canEdit &&
            "cursor-pointer transition-colors hover:border-zinc-500 hover:text-zinc-200",
        )}
      >
        <span>{studioI18n.graph.missingTranslation}</span>
        {canEdit && <Pencil className="size-3 shrink-0" />}
      </motion.button>
    );
  }

  const baseOpacity = isDragging
    ? 0.35
    : !line.active
      ? 0.42
      : muted
        ? 0.65
        : 1;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: baseOpacity, scale: isDragging ? 0.97 : 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ type: "spring", stiffness: 450, damping: 32 }}
    >
      <div
        draggable={canEdit && !isBusy}
        onClick={(e) => {
          e.stopPropagation();
          if (canEdit && !isBusy) onToggleActive(line);
        }}
        title={canEdit ? studioI18n.graph.tapToggleHint : undefined}
        onDragStart={(e) => {
          if (!canEdit) return;
          e.stopPropagation();
          e.dataTransfer.setData("text/plain", line.id);
          e.dataTransfer.effectAllowed = "move";
          // Defer React state update so the browser captures the drag ghost cleanly before drop-zone cues mount.
          requestAnimationFrame(() => onDragStartLine(line.id));
        }}
        onDragEnd={onDragEndLine}
        className={cn(
          "group flex items-center gap-1.5 rounded-2xl rounded-tl-md transition-shadow",
          compact ? "px-2.5 py-1.5 text-[11px]" : "px-2.5 py-2 text-xs",
          bubbleTheme.sheetBubbleClass,
          canEdit &&
            "cursor-pointer transition-transform duration-75 hover:opacity-100 hover:shadow-md active:scale-[0.98] active:opacity-80 active:cursor-grabbing",
          !line.active && !isDragging && "grayscale",
        )}
      >
        {canEdit && (
          <GripVertical className="size-3 shrink-0 cursor-grab opacity-35 transition-opacity group-hover:opacity-85" />
        )}

        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "leading-snug wrap-break-word",
              !line.active && "line-through decoration-white/30",
            )}
          >
            {text}
          </p>
          {line.delivery === "dm" && (
            <span
              className={cn(
                "mt-1 inline-flex items-center rounded-full",
                DM_BADGE_CLASS,
              )}
            >
              <Mail className="size-2.5" />
              {studioI18n.graph.dm}
            </span>
          )}
        </div>

        {canEdit && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex shrink-0 items-center gap-0.5 rounded-full bg-black/25 px-1 py-0.5 opacity-60 transition-opacity group-hover:opacity-100"
          >
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setEditing(true)}
              title={studioI18n.graph.edit}
              className="cursor-pointer rounded-full p-1 hover:bg-white/10 disabled:opacity-40"
            >
              <Pencil className="size-3" />
            </button>
            {confirmDelete ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete(line);
                }}
                className="cursor-pointer rounded-full bg-red-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-red-500"
              >
                {studioI18n.graph.confirm}
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDelete(true)}
                title={studioI18n.graph.delete}
                className="cursor-pointer rounded-full p-1 hover:bg-red-500/35 disabled:opacity-40"
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
