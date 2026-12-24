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

/** Two semantic lanes governing precedence (`CLIMAX > BANTER`) and phase budgets. */
export type ScenarioLane = "CLIMAX" | "BANTER";

/** Shared 1-UUID bark pools (no `{actor}`/`{target}` placeholders) reused across scenarios. */
export const SHARED_POOL_IDS = ["shared-rage", "shared-mock"] as const;
export type SharedPoolId = (typeof SHARED_POOL_IDS)[number];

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
  "ACTOR" | "TARGET" | "NOT_ACTOR" | "NOT_TARGET" | "SPECTATOR";

export type ScenarioContext = {
  role: BotPerspectiveRole;
  actorIsHuman: boolean;
  targetIsHuman: boolean;
};

export type ScenarioDef<T extends ObjectiveFactType = ObjectiveFactType> = {
  id: string;
  factType: T;
  lane:
    | ScenarioLane
    | ((fact: Extract<ObjectiveFact, { type: T }>) => ScenarioLane);
  voice: SpeakerVoice;
  sharedPool?: SharedPoolId;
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

/** Resolves a scenario's effective lane (`CLIMAX` or `BANTER`) for `fact`. */
export function resolveScenarioLane(
  scenario: AnyScenarioDef,
  fact: ObjectiveFact,
): ScenarioLane {
  return typeof scenario.lane === "function"
    ? scenario.lane(fact as never)
    : scenario.lane;
}
