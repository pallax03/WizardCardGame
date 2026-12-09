import { z } from "zod";

export const BOT_TONES = ["Silent", "Friendly", "Toxic"] as const;

export const BotToneSchema = z.enum(BOT_TONES);
export type BotTone = z.infer<typeof BotToneSchema>;

export const BOT_TONE_PRESETS = [
  "Silent",
  "Friendly",
  "Toxic",
  "Mixed",
] as const;

export const BotTonePresetSchema = z.enum(BOT_TONE_PRESETS);
export type BotTonePreset = z.infer<typeof BotTonePresetSchema>;

export const LobbyStatusSchema = z.enum([
  "WAITING",
  "IN_GAME",
  "DISCONNECTING",
  "PAUSED",
  "FINISHED",
]);
export type LobbyStatus = z.infer<typeof LobbyStatusSchema>;

export const LobbyPlayerSchema = z.object({
  id: z.number(),
  name: z.string(),
  difficulty: z.string().nullable().optional(),
  isOnline: z.boolean().optional(),
  strikes: z.number().optional(),
  botTone: BotToneSchema.optional(),
  isAfkReplacement: z.boolean().optional(),
});
export type LobbyPlayer = z.infer<typeof LobbyPlayerSchema>;

export const GameConfigurationSchema = z.object({
  timer: z.number(),
  maxStrikes: z.number(),
  botTonePreset: BotTonePresetSchema.default("Mixed"),
});
export type GameConfiguration = z.infer<typeof GameConfigurationSchema>;

export const LobbyStateSchema = z.object({
  lobbyId: z.string(),
  players: z.array(LobbyPlayerSchema),
  status: LobbyStatusSchema.optional(),
  configuration: GameConfigurationSchema.optional(),
  createdAt: z.number(),
});
export type LobbyState = z.infer<typeof LobbyStateSchema>;
