import sift from "sift";
import { z } from "zod";

import type { ObjectiveFact } from "./facts.ts";

/** Filters whether the candidate speaker bot must be the fact actor, an opponent, or anyone. */
export const RoleFilterSchema = z.enum(["BOT", "OPPONENT", "ANY"]);
export type RoleFilter = z.infer<typeof RoleFilterSchema>;

export const DeliverySchema = z.enum(["public", "dm"]);
export type Delivery = z.infer<typeof DeliverySchema>;

export const ActiveToneSchema = z.enum(["Friendly", "Toxic"]);
export type ActiveTone = z.infer<typeof ActiveToneSchema>;

/** Locale-agnostic line reference; actual text is resolved per player on the client. */
export const DialogueLineSchema = z.object({
  lineId: z.string().min(1),
  tone: ActiveToneSchema,
  delivery: DeliverySchema.default("public"),
});
export type DialogueLine = z.infer<typeof DialogueLineSchema>;

export const ObjectiveFactTypeSchema = z.enum(["BID_PLACED", "TRICK_ENDED"]);

/**
 * Data-driven rule matching an `ObjectiveFact` via MongoDB-style `where` predicates (`sift`).
 */
export const DialogueRuleSchema = z.object({
  id: z.string().min(1),
  factType: ObjectiveFactTypeSchema,
  roleFilter: RoleFilterSchema.default("ANY"),
  where: z.record(z.string(), z.unknown()).default({}),
  lines: z.array(DialogueLineSchema).min(1),
});
export type DialogueRule = z.infer<typeof DialogueRuleSchema>;

function matchesRoleFilter(
  roleFilter: RoleFilter,
  fact: ObjectiveFact,
  botId: number,
): boolean {
  if (roleFilter === "ANY") return true;
  if (roleFilter === "BOT") return fact.actorId === botId;
  return fact.actorId !== botId;
}

/** Evaluates whether `rule` applies to `fact` when `botId` is the candidate speaker. */
export function matchesRule(
  rule: DialogueRule,
  fact: ObjectiveFact,
  botId: number,
): boolean {
  if (rule.factType !== fact.type) return false;
  if (!matchesRoleFilter(rule.roleFilter, fact, botId)) return false;

  const predicate = sift(rule.where);
  return predicate(fact);
}
