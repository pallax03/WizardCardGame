import sift from "sift";
import { z } from "zod";

import {
  type ObjectiveFact,
  ObjectiveFactTypeSchema,
  resolveBotRole,
} from "./facts/index.ts";

export const DeliverySchema = z.enum(["public", "dm"]);
export type Delivery = z.infer<typeof DeliverySchema>;

export const ActiveToneSchema = z.enum(["Friendly", "Toxic"]);
export type ActiveTone = z.infer<typeof ActiveToneSchema>;

/** Locale-agnostic line reference; actual text is resolved per player on the client. */
export const DialogueLineSchema = z.object({
  lineId: z.string().min(1),
  tone: ActiveToneSchema,
  intensity: z.number().int().min(1).max(3).default(1),
  delivery: DeliverySchema.default("public"),
});
export type DialogueLine = z.infer<typeof DialogueLineSchema>;

/**
 * Data-driven rule matching an `ObjectiveFact` via MongoDB-style `where` predicates (`sift`).
 */
export const DialogueRuleSchema = z.object({
  id: z.string().min(1),
  factType: ObjectiveFactTypeSchema,
  where: z.record(z.string(), z.unknown()).default({}),
  priority: z.number().int().min(1).max(100).default(50),
  lines: z.array(DialogueLineSchema).min(1),
});
export type DialogueRule = z.infer<typeof DialogueRuleSchema>;

export type BotEmotionSnapshot = {
  tilt: number;
  grudgeOnActor: number;
};

const compiledPredicates = new WeakMap<
  DialogueRule,
  (value: unknown) => boolean
>();

function getPredicate(rule: DialogueRule): (value: unknown) => boolean {
  let predicate = compiledPredicates.get(rule);
  if (!predicate) {
    predicate = sift(rule.where);
    compiledPredicates.set(rule, predicate);
  }
  return predicate;
}

/** Evaluates whether `rule` applies to `fact` when `botId` is the candidate speaker. */
export function matchesRule(
  rule: DialogueRule,
  fact: ObjectiveFact,
  botId: number,
  emotion?: BotEmotionSnapshot,
): boolean {
  if (rule.factType !== fact.type) return false;
  return getPredicate(rule)({
    ...fact,
    self: {
      role: resolveBotRole(fact, botId),
      tilt: emotion?.tilt ?? 0,
      grudgeOnActor: emotion?.grudgeOnActor ?? 0,
    },
  });
}
