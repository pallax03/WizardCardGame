import { ActiveToneSchema, DeliverySchema } from "@wizard/bot-dialogue";
import type { BotDialogueParams } from "@wizard/protocol";

import { SCENARIO_CATALOG_BY_ID } from "./catalog";
import type { StudioError } from "./errors";
import type {
  AdminDialogueLine,
  DialogueLineInput,
  ScenarioCatalogEntry,
} from "./types";

const VALID_TOKEN = /^[a-z][a-z0-9_]*$/;

export const PREVIEW_SAMPLE_PARAMS: Readonly<BotDialogueParams> = {
  bot_name: "Bot-2",
  actor: "Alex",
  target: "Bot-2",
  bid: 4,
  round: 4,
  wizard_count: 2,
  winning_card_kind: "WIZARD",
  winning_card_rank: 6,
  winning_card_color: "Blue",
  target_card_kind: "STANDARD",
  target_card_rank: 12,
  target_card_color: "Red",
  grudge_count: 2,
  winner_tricks_won: 3,
  winner_bid: 2,
  top_gain: 50,
  worst_loss: -20,
  winner_score: 140,
  margin: 10,
  actor_score: 30,
  strikes: 2,
  max_strikes: 3,
};

function isValidIntensity(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 3;
}

export function validateTemplate(
  lang: "IT" | "EN",
  template: string,
  entry: ScenarioCatalogEntry,
): StudioError[] {
  const trimmed = template.trim();
  if (!trimmed) return [{ code: "EMPTY_TEMPLATE", lang }];

  const allowed = new Set(entry.allowedPlaceholders);
  const errors: StudioError[] = [];

  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === "}") {
      errors.push({ code: "UNEXPECTED_CLOSING_BRACE", lang });
      break;
    }
    if (trimmed[i] !== "{") continue;

    const close = trimmed.indexOf("}", i + 1);
    if (close === -1) {
      errors.push({ code: "UNCLOSED_BRACE", lang });
      break;
    }
    const token = trimmed.slice(i + 1, close);
    if (!VALID_TOKEN.test(token)) {
      errors.push({ code: "INVALID_PLACEHOLDER", lang, token });
    } else if (
      entry.kind === "shared-pool" &&
      (token === "actor" || token === "target")
    ) {
      errors.push({
        code: "SHARED_POOL_FORBIDDEN_TOKEN",
        lang,
        poolId: entry.id,
        token,
      });
    } else if (!allowed.has(token)) {
      errors.push({
        code: "UNKNOWN_PLACEHOLDER",
        lang,
        token,
        scenarioId: entry.id,
      });
    }
    i = close;
  }

  return errors;
}

export function validateLineInput(input: DialogueLineInput): StudioError[] {
  const entry = SCENARIO_CATALOG_BY_ID.get(input.scenarioId);
  if (!entry) {
    return [{ code: "UNKNOWN_SCENARIO", scenarioId: input.scenarioId }];
  }

  const errors: StudioError[] = [];
  if (!ActiveToneSchema.safeParse(input.tone).success) {
    errors.push({ code: "INVALID_TONE", tone: String(input.tone) });
  }
  if (!DeliverySchema.safeParse(input.delivery).success) {
    errors.push({ code: "INVALID_DELIVERY", delivery: String(input.delivery) });
  }
  if (!isValidIntensity(input.intensity)) {
    errors.push({ code: "INVALID_INTENSITY" });
  }
  if (input.lang !== "it" && input.lang !== "en") {
    return [...errors, { code: "INVALID_LANG", lang: String(input.lang) }];
  }

  errors.push(
    ...validateTemplate(input.lang === "en" ? "EN" : "IT", input.text, entry),
  );
  return errors;
}

export function validateLineMove(
  line: Pick<AdminDialogueLine, "it" | "en">,
  targetScenarioId: string,
  targetIntensity: number,
  targetTone?: string,
): StudioError[] {
  const entry = SCENARIO_CATALOG_BY_ID.get(targetScenarioId);
  if (!entry) {
    return [{ code: "UNKNOWN_SCENARIO", scenarioId: targetScenarioId }];
  }

  const errors: StudioError[] = [];
  if (
    targetTone !== undefined &&
    !ActiveToneSchema.safeParse(targetTone).success
  ) {
    errors.push({ code: "INVALID_TONE", tone: targetTone });
  }
  if (!isValidIntensity(targetIntensity)) {
    errors.push({ code: "INVALID_INTENSITY" });
  }
  if (line.it.trim()) errors.push(...validateTemplate("IT", line.it, entry));
  if (line.en.trim()) errors.push(...validateTemplate("EN", line.en, entry));
  return errors;
}
