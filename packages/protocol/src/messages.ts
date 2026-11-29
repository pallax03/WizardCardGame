import { z } from "zod";

import { WizardEventPayloadSchema } from "./events.ts";
import { BotToneSchema } from "./lobby.ts";

export const ChatMessageSchema = z.object({
  type: z.literal("message"),
  playerId: z.number(),
  destinationId: z.number().optional(),
  text: z.string(),
  timestamp: z.string(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const BotDialogueParamsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number()]),
);
export type BotDialogueParams = z.infer<typeof BotDialogueParamsSchema>;

export const BotMessageSchema = z.object({
  type: z.literal("bot_message"),
  playerId: z.number(),
  destinationId: z.number().optional(),
  lineId: z.string().min(1),
  params: BotDialogueParamsSchema.default({}),
  tone: BotToneSchema.optional(),
  timestamp: z.string(),
});
export type BotMessage = z.infer<typeof BotMessageSchema>;

export const SYSTEM_EVENT_ACTIONS = [
  "joined",
  "left",
  "online",
  "offline",
  "paused",
  "resumed",
  "afk_replaced",
  "config_updated",
  "strikes_updated",
  "bot_tone_changed",
] as const;

export type SystemEventAction =
  (typeof SYSTEM_EVENT_ACTIONS)[number] | (string & {});

export const SystemEventSchema = z.object({
  type: z.literal("system"),
  playerId: z.number(),
  action: z
    .string()
    .min(1)
    .transform((value): SystemEventAction => value),
  timestamp: z.string(),
  strikes: z.number().optional(),
  fields: z.record(z.string(), z.unknown()).optional(),
});
export type SystemEvent = z.infer<typeof SystemEventSchema>;
export type SystemMessage = SystemEvent;

export const EventMessageSchema = z
  .object({
    event: WizardEventPayloadSchema,
    timestamp: z.string(),
  })
  .transform((data) => ({
    type: "event" as const,
    event: data.event,
    timestamp: data.timestamp,
  }));
export type EventMessage = z.infer<typeof EventMessageSchema>;

export const ServerEventSchema = z.union([
  ChatMessageSchema,
  BotMessageSchema,
  SystemEventSchema,
  EventMessageSchema,
]);
export type ServerEvent = z.infer<typeof ServerEventSchema>;
export type AnyMessage = ServerEvent;

export function parseServerEvent(
  rawData: string,
  now: () => string = () => new Date().toISOString(),
): ServerEvent | null {
  let raw: unknown;
  try {
    raw = JSON.parse(rawData);
  } catch {
    return null;
  }

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }

  const normalized =
    "timestamp" in raw && typeof raw.timestamp === "string"
      ? raw
      : { ...raw, timestamp: now() };

  const parsed = ServerEventSchema.safeParse(normalized);
  return parsed.success ? parsed.data : null;
}
