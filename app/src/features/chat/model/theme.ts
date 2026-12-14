import type { BotTone } from "@wizard/protocol";

export const DM_BADGE_CLASS =
  "h-4 gap-1 bg-violet-500/15 px-1.5 text-[10px] text-violet-300";

export interface MessageTheme {
  readonly sheetBubbleClass: string;
  readonly overlayBubbleClass: string;
  readonly progressBarClass: string;
}

export function getMessageTheme({
  isBot,
  isMe,
  isPrivate,
  tone,
}: {
  isBot: boolean;
  isMe: boolean;
  isPrivate: boolean;
  tone?: BotTone;
}): MessageTheme {
  if (isBot && tone === "Toxic") {
    return {
      sheetBubbleClass:
        "border border-[#C6FF00]/45 bg-[#C6FF00]/10 text-lime-100",
      overlayBubbleClass:
        "border border-[#C6FF00]/45 bg-zinc-950/92 text-lime-100 shadow-[0_8px_28px_rgba(198,255,0,0.16)]",
      progressBarClass: "bg-[#C6FF00]/70",
    };
  }
  if (isBot) {
    return {
      sheetBubbleClass:
        "border border-fuchsia-400/45 bg-fuchsia-950/35 text-fuchsia-100",
      overlayBubbleClass:
        "border border-fuchsia-400/45 bg-zinc-950/92 text-fuchsia-100 shadow-[0_8px_28px_rgba(232,121,249,0.16)]",
      progressBarClass: "bg-fuchsia-400/75",
    };
  }
  if (isPrivate && !isMe) {
    return {
      sheetBubbleClass:
        "border border-violet-400/40 bg-violet-950/35 text-violet-100",
      overlayBubbleClass:
        "border border-violet-400/40 bg-zinc-950/92 text-violet-100 shadow-[0_8px_28px_rgba(139,92,246,0.18)]",
      progressBarClass: "bg-violet-400/75",
    };
  }
  if (isMe) {
    return {
      sheetBubbleClass: "bg-zinc-100 text-zinc-950",
      overlayBubbleClass:
        "border border-white/15 bg-zinc-950/92 text-zinc-100 shadow-[0_8px_28px_rgba(255,255,255,0.1)]",
      progressBarClass: "bg-zinc-300/70",
    };
  }
  return {
    sheetBubbleClass: "border border-white/12 bg-zinc-800/80 text-zinc-100",
    overlayBubbleClass:
      "border border-white/12 bg-zinc-950/92 text-zinc-100 shadow-[0_8px_28px_rgba(56,189,248,0.14)]",
    progressBarClass: "bg-sky-400/70",
  };
}
