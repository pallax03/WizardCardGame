"use client";

import {
  renderTemplate,
  type ActiveTone,
  type Delivery,
} from "@wizard/bot-dialogue";
import { Check, Mail, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { getMessageTheme } from "@/features/chat/model/theme";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { t } from "@/ui/i18n/core";
import { SCENARIO_CATALOG_BY_ID } from "../model/catalog";
import { formatStudioError, type StudioError } from "../model/errors";
import { PREVIEW_SAMPLE_PARAMS, validateLineInput } from "../model/validation";
import type { AdminDialogueLine, DialogueLineInput } from "../model/types";

const studioI18n = t("dialogueStudio");

type Props = {
  scenarioId: string;
  tone: ActiveTone;
  intensity: 1 | 2 | 3;
  lang: SupportedDialogueLang;
  initial?: AdminDialogueLine;
  onCancel: () => void;
  onSave: (input: DialogueLineInput) => Promise<StudioError | null>;
};

export function InlineBubbleComposer({
  scenarioId,
  tone,
  intensity,
  lang,
  initial,
  onCancel,
  onSave,
}: Props) {
  const [text, setText] = useState(
    initial ? (lang === "en" ? initial.en : initial.it) : "",
  );
  const [delivery, setDelivery] = useState<Delivery>(
    initial?.delivery ?? "public",
  );
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<StudioError | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const meta = SCENARIO_CATALOG_BY_ID.get(scenarioId);
  const input = useMemo<DialogueLineInput>(
    () => ({
      ...(initial ? { id: initial.id } : {}),
      scenarioId,
      tone,
      intensity,
      delivery,
      active: initial?.active ?? true,
      lang,
      text,
    }),
    [initial, scenarioId, tone, intensity, delivery, lang, text],
  );

  const errors = useMemo(() => validateLineInput(input), [input]);
  const preview = useMemo(
    () =>
      text.includes("{") ? renderTemplate(text, PREVIEW_SAMPLE_PARAMS) : "",
    [text],
  );
  const theme = getMessageTheme({
    isBot: true,
    isMe: false,
    isPrivate: delivery === "dm",
    tone,
  });

  const insertPlaceholder = (token: string) => {
    const snippet = `{${token}}`;
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => `${prev}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    setText(`${text.slice(0, start)}${snippet}${text.slice(end)}`);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const submit = async () => {
    if (errors.length > 0 || saving) return;
    setSaving(true);
    setServerError(null);
    const err = await onSave(input);
    setSaving(false);
    if (err) setServerError(err);
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl p-2.5 text-xs shadow-lg",
        theme.overlayBubbleClass,
      )}
    >
      <textarea
        ref={textareaRef}
        autoFocus
        rows={2}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (serverError) setServerError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder={studioI18n.graph.writePlaceholder}
        className="w-full resize-none rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs leading-snug text-zinc-100 outline-none select-text placeholder:text-zinc-500 focus:border-white/30"
      />

      {preview.trim() && (
        <p className="rounded-lg bg-black/30 px-2 py-1 text-[11px] leading-snug text-zinc-300">
          <span className="mr-1 font-mono text-[9px] text-zinc-500 uppercase">
            {studioI18n.graph.previewPrefix}:
          </span>
          {preview}
        </p>
      )}

      {meta && meta.allowedPlaceholders.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {meta.allowedPlaceholders.map((token) => (
            <button
              key={token}
              type="button"
              onClick={() => insertPlaceholder(token)}
              className="cursor-pointer rounded-md border border-white/15 bg-black/35 px-1.5 py-0.5 text-[10px] text-zinc-200 transition-colors hover:border-white/40 hover:bg-white/10"
              title={`{${token}}`}
            >
              {studioI18n.placeholders[token] ?? token}
            </button>
          ))}
        </div>
      )}

      {(errors.length > 0 || serverError) && (
        <p className="text-[10px] leading-tight text-red-300">
          {formatStudioError(serverError ?? errors[0]!)}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={() =>
            setDelivery((prev) => (prev === "dm" ? "public" : "dm"))
          }
          className={cn(
            "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors",
            delivery === "dm"
              ? "border-violet-400/60 bg-violet-500/25 text-violet-200"
              : "border-white/15 bg-black/30 text-zinc-300 hover:bg-white/10",
          )}
        >
          <Mail className="size-2.5" />
          {delivery === "dm" ? studioI18n.graph.dm : studioI18n.graph.pub}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/30 text-zinc-300 hover:bg-white/10"
            title={studioI18n.graph.cancel}
          >
            <X className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={errors.length > 0 || saving}
            onClick={() => void submit()}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition-opacity hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
            title={studioI18n.graph.saveHint}
          >
            <Check className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
