import {
  FACT_PARAM_KEYS,
  type ObjectiveFactType,
  resolveEscalationAxis,
  SCENARIOS,
  SHARED_POOL_IDS,
  type SharedPoolId,
  SOCIAL_CHAIN_RULES,
  type SpeakerVoice,
} from "@wizard/bot-dialogue";

import type {
  CategoryKey,
  ChainEdgeMeta,
  PriorityKey,
  ScenarioCatalogEntry,
} from "./types";

export const CATEGORY_ORDER: readonly CategoryKey[] = [
  "play",
  "scoring",
  "timing",
  "social",
  "pools",
];

export const PRIORITY_ORDER: readonly PriorityKey[] = [
  "CLIMAX",
  "DYNAMIC",
  "BANTER",
];

export const PRIORITY_RANK: Record<PriorityKey, number> = {
  CLIMAX: 0,
  DYNAMIC: 1,
  BANTER: 2,
};

export function categoryFor(entry: ScenarioCatalogEntry): CategoryKey {
  if (entry.kind === "shared-pool") return "pools";
  if (entry.factTypes.includes("BOT_SPOKE")) return "social";
  if (
    entry.factTypes.includes("STRIKE_RECEIVED") ||
    entry.factTypes.includes("AFK_REPLACED")
  ) {
    return "timing";
  }
  if (
    entry.factTypes.includes("ROUND_ENDED") ||
    entry.factTypes.includes("GAME_ENDED")
  ) {
    return "scoring";
  }
  return "play";
}

function buildScenarioCatalog(): ScenarioCatalogEntry[] {
  const byId = new Map<
    string,
    {
      factTypes: Set<ObjectiveFactType>;
      lanes: Set<PriorityKey>;
      voices: Set<SpeakerVoice>;
      sharedPool?: SharedPoolId;
    }
  >();

  for (const s of SCENARIOS) {
    const cur = byId.get(s.id) ?? {
      factTypes: new Set<ObjectiveFactType>(),
      lanes: new Set<PriorityKey>(),
      voices: new Set<SpeakerVoice>(),
    };
    cur.factTypes.add(s.factType);
    cur.lanes.add(typeof s.lane === "function" ? "DYNAMIC" : s.lane);
    cur.voices.add(s.voice);
    if (s.sharedPool) cur.sharedPool = s.sharedPool;
    byId.set(s.id, cur);
  }

  const chainsBySource = new Map<string, ChainEdgeMeta[]>();
  for (const [targetId, rule] of Object.entries(SOCIAL_CHAIN_RULES)) {
    for (const sourceId of rule.sources) {
      const list = chainsBySource.get(sourceId) ?? [];
      list.push({
        targetId,
        ...(rule.sourceTone ? { sourceTone: rule.sourceTone } : {}),
        ...(rule.replyTone ? { replyTone: rule.replyTone } : {}),
      });
      chainsBySource.set(sourceId, list);
    }
  }

  const entries: ScenarioCatalogEntry[] = [...byId.entries()].map(
    ([id, meta]) => {
      const factTypes = [...meta.factTypes];
      const [first, ...rest] = factTypes.map((ft) => FACT_PARAM_KEYS[ft]);
      return {
        id,
        kind: "scenario",
        factTypes,
        lane: meta.lanes.size === 1 ? [...meta.lanes][0]! : "DYNAMIC",
        voices: [...meta.voices],
        ...(meta.sharedPool ? { sharedPool: meta.sharedPool } : {}),
        escalationAxis: resolveEscalationAxis(id, factTypes[0]),
        // A newly inserted AFK takeover bot always starts with tilt 0.
        canEscalate: !factTypes.includes("AFK_REPLACED"),
        chainEdges: chainsBySource.get(id) ?? [],
        allowedPlaceholders: first
          ? first.filter((k) => rest.every((list) => list.includes(k)))
          : [],
      };
    },
  );

  for (const poolId of SHARED_POOL_IDS) {
    entries.push({
      id: poolId,
      kind: "shared-pool",
      factTypes: [],
      lane: "BANTER",
      voices: [],
      escalationAxis: "tilt",
      canEscalate: true,
      chainEdges: [],
      allowedPlaceholders: [],
    });
  }

  return entries;
}

export const SCENARIO_CATALOG: readonly ScenarioCatalogEntry[] =
  buildScenarioCatalog();

export const SCENARIO_CATALOG_BY_ID: ReadonlyMap<string, ScenarioCatalogEntry> =
  new Map(SCENARIO_CATALOG.map((entry) => [entry.id, entry]));
