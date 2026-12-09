"use client";

import { BOT_TONES, type BotTone } from "@wizard/protocol";
import { Flame, Smile, VolumeX } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/ui/components/select";
import { t } from "@/ui/i18n/core";
import { cn } from "@/lib/utils";

const lobbyI18n = t("lobby");

export function BotToneIcon({
  tone,
  className,
}: {
  tone: BotTone;
  className?: string;
}) {
  switch (tone) {
    case "Silent":
      return <VolumeX className={cn("size-3.5 text-zinc-400", className)} />;
    case "Friendly":
      return <Smile className={cn("size-3.5 text-sky-400", className)} />;
    case "Toxic":
      return <Flame className={cn("size-3.5 text-rose-400", className)} />;
  }
}

interface BotToneSelectProps {
  value: BotTone;
  disabled?: boolean;
  variant?: "full" | "icon";
  onChange: (tone: BotTone) => void | Promise<void>;
}

export function BotToneSelect({
  value,
  disabled = false,
  variant = "full",
  onChange,
}: BotToneSelectProps) {
  const label = lobbyI18n.botTone[value];

  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) void onChange(next as BotTone);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        title={label}
        className={cn(
          "border-zinc-700/70 bg-zinc-900/70 text-zinc-200 hover:bg-zinc-800/80",
          variant === "icon"
            ? "h-5.5 w-fit gap-0.5 rounded-md px-1 py-0 [&_svg]:size-3"
            : "h-7 gap-1.5 rounded-lg px-2 py-0 text-xs",
        )}
      >
        <BotToneIcon tone={value} className="size-3.5 shrink-0" />
        {variant === "full" && <span className="truncate">{label}</span>}
      </SelectTrigger>
      <SelectContent
        align="start"
        className="z-100 min-w-32 border border-zinc-800 bg-zinc-900 text-zinc-100"
      >
        {BOT_TONES.map((tone) => (
          <SelectItem key={tone} value={tone} className="text-xs">
            <BotToneIcon tone={tone} className="size-3.5 shrink-0" />
            <span>{lobbyI18n.botTone[tone]}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
