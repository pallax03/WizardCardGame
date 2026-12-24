import type {
  ActiveTone,
  Delivery,
  EscalationAxis,
  ObjectiveFactType,
  ScenarioLane,
  SharedPoolId,
  SpeakerVoice,
} from "@wizard/bot-dialogue";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import type { StudioError } from "./errors";

export type ScenarioCatalogKind = "scenario" | "shared-pool";
export type DbTarget = "local" | "remote";
export type CategoryKey = "play" | "scoring" | "timing" | "social" | "pools";
export type PriorityKey = ScenarioLane | "DYNAMIC";

export type ChainEdgeMeta = {
  targetId: string;
  sourceTone?: ActiveTone;
  replyTone?: ActiveTone;
};

export type ScenarioCatalogEntry = {
  id: string;
  kind: ScenarioCatalogKind;
  factTypes: readonly ObjectiveFactType[];
  lane: PriorityKey;
  voices: readonly SpeakerVoice[];
  sharedPool?: SharedPoolId;
  escalationAxis: EscalationAxis;
  canEscalate: boolean;
  chainEdges: readonly ChainEdgeMeta[];
  allowedPlaceholders: readonly string[];
};

export type AdminDialogueLine = {
  id: string;
  scenarioId: string;
  tone: ActiveTone;
  intensity: 1 | 2 | 3;
  delivery: Delivery;
  active: boolean;
  it: string;
  en: string;
  updatedAt: string | null;
};

export type DialogueLineInput = {
  id?: string;
  scenarioId: string;
  tone: ActiveTone;
  intensity: 1 | 2 | 3;
  delivery: Delivery;
  active: boolean;
  lang: SupportedDialogueLang;
  text: string;
};

export type AdminAuthStatus = "authorized" | "unauthorized" | "unconfigured";

export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; error: StudioError };
