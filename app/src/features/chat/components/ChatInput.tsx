"use client";

import { SubmitEvent, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { t } from "@/ui/i18n/core";
import { Button } from "@/ui/components/button";
import { Input } from "@/ui/components/input";

const chatI18n = t("chat");

interface ChatInputProps {
  activePrivateId: number | null;
  connectionState: string;
  focusNonce?: number;
  onSendMessage: (text: string) => void;
}

export function ChatInput({
  activePrivateId,
  connectionState,
  focusNonce = 0,
  onSendMessage,
}: ChatInputProps) {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const placeholder =
    activePrivateId === null
      ? chatI18n.placeholder
      : chatI18n.privatePlaceholder;

  useEffect(() => {
    if (focusNonce <= 0) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusNonce]);

  const handleSend = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    onSendMessage(text);
    setInput("");
  };

  return (
    <form
      onSubmit={handleSend}
      className="flex shrink-0 items-center gap-2 border-t border-white/8 bg-zinc-950 px-3 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"
    >
      <Input
        ref={inputRef}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        className="h-11 rounded-full border-white/8 bg-white/5 px-4 text-base text-white placeholder:text-zinc-600 focus-visible:border-zinc-400/50 focus-visible:ring-zinc-400/15 sm:text-sm"
      />
      <Button
        type="submit"
        size="icon-lg"
        disabled={!input.trim() || connectionState !== "open"}
        aria-label={chatI18n.send}
        className="size-11 rounded-full bg-zinc-100 text-zinc-900 shadow-lg shadow-zinc-950/30 hover:bg-zinc-200"
      >
        <Send className="size-4" />
      </Button>
    </form>
  );
}
