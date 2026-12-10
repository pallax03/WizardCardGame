"use client";

import type { BotTone } from "@wizard/protocol";
import { Biohazard, Laugh } from "lucide-react";
import { cn } from "@/lib/utils";

/** Read-only icon for active bot conversational tones (`Friendly` / `Toxic`). */
export function BotToneIcon({
  tone,
  className,
  title,
}: {
  tone?: BotTone;
  className?: string;
  title?: string;
}) {
  if (tone === "Friendly") {
    return (
      <span title={title} className="inline-flex items-center shrink-0">
        <Laugh className={cn("size-5 text-fuchsia-400", className)} />
      </span>
    );
  }
  if (tone === "Toxic") {
    return (
      <span title={title} className="inline-flex items-center shrink-0">
        <Biohazard className={cn("size-5 text-[#C6FF00]", className)} />
      </span>
    );
  }
  return null;
}
