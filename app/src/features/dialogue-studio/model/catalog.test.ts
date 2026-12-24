import { describe, expect, it } from "vitest";
import { SCENARIOS, SHARED_POOL_IDS } from "@wizard/bot-dialogue";

import { SCENARIO_CATALOG, SCENARIO_CATALOG_BY_ID } from "./catalog";
import { formatStudioError } from "./errors";
import {
  PREVIEW_SAMPLE_PARAMS,
  validateLineInput,
  validateLineMove,
} from "./validation";

describe("dialogue-studio catalog & validation", () => {
  it("derives every typed scenario plus shared pools from @wizard/bot-dialogue without losing twins", () => {
    const scenarioIds = new Set(SCENARIOS.map((s) => s.id));
    for (const id of scenarioIds) {
      expect(SCENARIO_CATALOG_BY_ID.has(id)).toBe(true);
    }
    for (const poolId of SHARED_POOL_IDS) {
      expect(SCENARIO_CATALOG_BY_ID.get(poolId)?.kind).toBe("shared-pool");
    }
    expect(SCENARIO_CATALOG.length).toBe(
      scenarioIds.size + SHARED_POOL_IDS.length,
    );

    const botRobbed = SCENARIO_CATALOG_BY_ID.get("bot-robbed")!;
    expect(botRobbed.factTypes).toEqual(["CARD_PLAYED", "TRICK_ENDED"]);
    expect(botRobbed.lane).toBe("DYNAMIC");
    expect(botRobbed.allowedPlaceholders).toContain("actor");
    expect(botRobbed.allowedPlaceholders).toContain("target_card_rank");
    expect(botRobbed.allowedPlaceholders).toContain("grudge_count");
    expect(botRobbed.allowedPlaceholders).not.toContain("wizard_count");
    expect(botRobbed.allowedPlaceholders).not.toContain("winner_bid");
  });

  it("derives escalation axes, chain edges, AFK escalation guard, and preview sample coverage", () => {
    const botRobbed = SCENARIO_CATALOG_BY_ID.get("bot-robbed")!;
    expect(botRobbed.escalationAxis).toBe("grudge");
    expect(botRobbed.canEscalate).toBe(true);
    expect(botRobbed.sharedPool).toBe("shared-rage");
    expect(botRobbed.chainEdges).toEqual(
      expect.arrayContaining([
        {
          targetId: "bot-calm-down",
          sourceTone: "Toxic",
          replyTone: "Friendly",
        },
        { targetId: "bot-pile-on", replyTone: "Toxic" },
      ]),
    );

    expect(SCENARIO_CATALOG_BY_ID.get("strike-warning")?.escalationAxis).toBe(
      "strikes",
    );
    expect(SCENARIO_CATALOG_BY_ID.get("afk-takeover")?.canEscalate).toBe(false);
    expect(SCENARIO_CATALOG_BY_ID.get("bot-calm-down")?.canEscalate).toBe(true);

    for (const entry of SCENARIO_CATALOG) {
      for (const token of entry.allowedPlaceholders) {
        expect(PREVIEW_SAMPLE_PARAMS).toHaveProperty(token);
      }
    }
  });

  it("returns structured StudioError codes for invalid inputs and formats them via i18n", () => {
    expect(
      validateLineInput({
        scenarioId: "bot-robbed",
        tone: "Toxic",
        intensity: 3,
        delivery: "public",
        active: true,
        lang: "it",
        text: "Basta {actor}, {grudge_count}a volta sul mio {target_card_rank}!",
      }),
    ).toEqual([]);

    expect(
      validateLineInput({
        scenarioId: "nope",
        tone: "Friendly",
        intensity: 1,
        delivery: "public",
        active: true,
        lang: "it",
        text: "Ciao",
      }),
    ).toEqual([{ code: "UNKNOWN_SCENARIO", scenarioId: "nope" }]);

    expect(
      validateLineInput({
        scenarioId: "human-bold-bid",
        tone: "Friendly",
        intensity: 1,
        delivery: "public",
        active: true,
        lang: "en",
        text: "   ",
      }),
    ).toEqual([{ code: "EMPTY_TEMPLATE", lang: "EN" }]);

    const malformed = validateLineInput({
      scenarioId: "human-bold-bid",
      tone: "Friendly",
      intensity: 1,
      delivery: "public",
      active: true,
      lang: "it",
      text: "Bravo {actor, bid {unknown_key}",
    });
    expect(malformed[0]?.code).toBe("INVALID_PLACEHOLDER");

    const poolErr = validateLineInput({
      scenarioId: "shared-rage",
      tone: "Toxic",
      intensity: 1,
      delivery: "public",
      active: true,
      lang: "it",
      text: "Vaffanculo {actor}.",
    });
    expect(poolErr).toEqual([
      {
        code: "SHARED_POOL_FORBIDDEN_TOKEN",
        lang: "IT",
        poolId: "shared-rage",
        token: "actor",
      },
    ]);
    expect(formatStudioError(poolErr[0]!)).toContain("{actor}");
  });

  it("validates moving lines across scenarios, intensities, and tones with structured codes", () => {
    expect(
      validateLineMove(
        { it: "Che culo {actor}!", en: "Pure luck {actor}!" },
        "human-bold-bid",
        2,
        "Friendly",
      ),
    ).toEqual([]);

    expect(
      validateLineMove({ it: "Che culo {actor}!", en: "" }, "shared-rage", 1),
    ).toEqual([
      {
        code: "SHARED_POOL_FORBIDDEN_TOKEN",
        lang: "IT",
        poolId: "shared-rage",
        token: "actor",
      },
    ]);

    expect(
      validateLineMove(
        { it: "{winner_bid} su {round}", en: "" },
        "human-bold-bid",
        1,
      ),
    ).toEqual([
      {
        code: "UNKNOWN_PLACEHOLDER",
        lang: "IT",
        token: "winner_bid",
        scenarioId: "human-bold-bid",
      },
    ]);

    expect(
      validateLineMove(
        { it: "Basta {actor}!", en: "" },
        "bot-robbed",
        1,
        "Bad",
      ),
    ).toEqual([{ code: "INVALID_TONE", tone: "Bad" }]);
  });
});
