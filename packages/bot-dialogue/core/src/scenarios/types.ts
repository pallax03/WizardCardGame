import { z } from "zod";

import type {
  BotPerspectiveRole,
  ObjectiveFact,
  ObjectiveFactType,
} from "../facts/index.ts";

export const DeliverySchema = z.enum(["public", "dm"]);
export type Delivery = z.infer<typeof DeliverySchema>;

export const ActiveToneSchema = z.enum(["Friendly", "Toxic"]);
export type ActiveTone = z.infer<typeof ActiveToneSchema>;

/** Fixed semantic priority tiers: CLIMAX bypasses the trick-gap gate; NOTABLE and BANTER respect it. */
export const SCENARIO_TIER = {
  CLIMAX: 95,
  NOTABLE: 80,
  BANTER: 65,
} as const;
export type ScenarioTier = keyof typeof SCENARIO_TIER;

/** Locale-agnostic 1:N line reference; actual text is resolved per player on the client. */
export const DialogueLineSchema = z.object({
  lineId: z.string().min(1),
  scenarioId: z.string().min(1),
  tone: ActiveToneSchema,
  intensity: z.number().int().min(1).max(3).default(1),
  delivery: DeliverySchema.default("public"),
});
export type DialogueLine = z.infer<typeof DialogueLineSchema>;

export type BotEmotionSnapshot = {
  tilt: number;
  grudgeOnActor: number;
};

export type SpeakerVoice =
  "ACTOR" | "TARGET" | "NOT_ACTOR" | "NOT_TARGET" | "SPECTATOR" | "ANY";

export type ScenarioContext = {
  botId: number;
  role: BotPerspectiveRole;
  difficulty: string | null;
  tilt: number;
  grudgeOnActor: number;
  actorIsHuman: boolean;
  targetIsHuman: boolean;
};

export type ScenarioDef<T extends ObjectiveFactType = ObjectiveFactType> = {
  id: string;
  factType: T;
  tier: ScenarioTier;
  voice: SpeakerVoice;
  match: (
    fact: Extract<ObjectiveFact, { type: T }>,
    ctx: ScenarioContext,
  ) => boolean;
};

/** Distributive union of all typed scenarios so heterogeneous arrays stay type-safe. */
export type AnyScenarioDef = {
  [K in ObjectiveFactType]: ScenarioDef<K>;
}[ObjectiveFactType];

/** Defines a typed dialogue scenario bound to a single `ObjectiveFact` discriminant. */
export function defineScenario<T extends ObjectiveFactType>(
  def: ScenarioDef<T>,
): ScenarioDef<T> {
  return def;
}
