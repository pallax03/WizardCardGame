import { renderTemplate } from "@wizard/bot-dialogue";
import type { BotMessage, BotTone, ChatMessage } from "@wizard/protocol";
import { isBotPlayer } from "@/features/lobby-session/presence";
import type { LobbyPlayer } from "@/features/lobby-session/types";
import { chatStore } from "../store";
import { isBotMessage, isSystemEvent } from "./selectors";
import type { ChatFeedItem, ChatToast } from "./types";

const GROUP_WINDOW_MS = 2 * 60 * 1000;

export interface SenderMeta {
  readonly isBotMsg: boolean;
  readonly isBot: boolean;
  readonly showBotAvatar: boolean;
  readonly resolvedTone: BotTone;
  readonly playerName: string;
}

export function renderMessageText(
  item: ChatMessage | BotMessage,
  translations: Record<string, string>,
): string {
  if (!isBotMessage(item)) return item.text;
  const template = translations[item.lineId];
  return template ? renderTemplate(template, item.params) : item.lineId;
}

export function resolveToastDurationMs(text: string): number {
  return Math.min(6500, Math.max(4500, text.length * 55));
}

export function formatMessageTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function canGroupWithPrevious(
  prev: ChatFeedItem | undefined,
  curr: ChatFeedItem,
): boolean {
  if (!prev || isSystemEvent(prev) || isSystemEvent(curr)) return false;
  if (prev.type !== curr.type || prev.playerId !== curr.playerId) return false;
  const prevTime = Date.parse(prev.timestamp);
  const currTime = Date.parse(curr.timestamp);
  if (Number.isNaN(prevTime) || Number.isNaN(currTime)) return false;
  return currTime - prevTime <= GROUP_WINDOW_MS;
}

export function resolveSenderMeta(
  item: ChatMessage | BotMessage,
  player?: LobbyPlayer,
  fallbackPrefix = "Player",
): SenderMeta {
  const isBotMsg = isBotMessage(item);
  const isBot = player ? isBotPlayer(player) : isBotMsg;
  const showBotAvatar = isBot && !player?.isAfkReplacement;
  const resolvedTone: BotTone =
    (isBotMsg ? item.tone : undefined) ?? player?.botTone ?? "Friendly";
  const playerName = player?.name ?? `${fallbackPrefix} ${item.playerId}`;

  return { isBotMsg, isBot, showBotAvatar, resolvedTone, playerName };
}

export function classifySwipeDismiss(
  offset: { readonly x: number; readonly y: number },
  velocity: { readonly x: number; readonly y: number },
): "all" | "one" | null {
  const isDownDismiss =
    (offset.y > 50 || velocity.y > 320) &&
    (Math.abs(offset.y) >= Math.abs(offset.x) || velocity.y > 320);
  if (isDownDismiss) return "all";

  const isHorizontalDismiss =
    Math.abs(offset.x) > 70 || Math.abs(velocity.x) > 380;
  if (isHorizontalDismiss) return "one";

  return null;
}

export function openToastChannel(toast: ChatToast, isBot: boolean): void {
  const { item } = toast;
  if (item.destinationId !== undefined) {
    chatStore.getState().openPrivateChat(item.playerId, { focusInput: !isBot });
  } else {
    chatStore.getState().openLobbyChat({ focusInput: true });
  }
}
