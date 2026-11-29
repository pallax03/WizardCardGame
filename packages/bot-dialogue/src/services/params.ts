import type { BotDialogueParams } from "@wizard/protocol";

import type {
  FactParticipant,
  ObjectiveFact,
  TrickCard,
} from "../model/facts.ts";

const PARAM_KEYS = {
  BOT_NAME: "bot_name",
  ACTOR: "actor",
  TARGET: "target",
  BID: "bid",
  ROUND: "round",
  TOTAL_BIDS_SO_FAR: "total_bids_so_far",
  WINNING_CARD_KIND: "winning_card_kind",
  WINNING_CARD_RANK: "winning_card_rank",
  WINNING_CARD_COLOR: "winning_card_color",
  TARGET_CARD_KIND: "target_card_kind",
  TARGET_CARD_RANK: "target_card_rank",
  TARGET_CARD_COLOR: "target_card_color",
} as const;

/** Extracts flat `{snake_case}` placeholders for client-side localization. */
export function extractFactParams(
  fact: ObjectiveFact,
  bot: FactParticipant,
  players: readonly FactParticipant[],
): BotDialogueParams {
  const names = new Map(players.map((p) => [p.playerId, p.name]));
  const params: BotDialogueParams = {
    [PARAM_KEYS.BOT_NAME]: bot.name,
    [PARAM_KEYS.ACTOR]: names.get(fact.actorId) ?? `Player-${fact.actorId}`,
  };

  switch (fact.type) {
    case "BID_PLACED":
      params[PARAM_KEYS.BID] = fact.bid;
      params[PARAM_KEYS.ROUND] = fact.round;
      params[PARAM_KEYS.TOTAL_BIDS_SO_FAR] = fact.totalBidsSoFar;
      return params;

    case "TRICK_ENDED":
      appendWinningCard(params, fact.winningCard);
      if (fact.target) {
        params[PARAM_KEYS.TARGET] =
          names.get(fact.target.playerId) ?? `Player-${fact.target.playerId}`;
        appendTargetCard(params, fact.target.card);
      }
      return params;
  }
}

function appendWinningCard(params: BotDialogueParams, card: TrickCard): void {
  params[PARAM_KEYS.WINNING_CARD_KIND] = card.kind;
  if (card.kind === "STANDARD") {
    params[PARAM_KEYS.WINNING_CARD_RANK] = card.rank;
    params[PARAM_KEYS.WINNING_CARD_COLOR] = card.color;
  }
}

function appendTargetCard(params: BotDialogueParams, card: TrickCard): void {
  params[PARAM_KEYS.TARGET_CARD_KIND] = card.kind;
  if (card.kind === "STANDARD") {
    params[PARAM_KEYS.TARGET_CARD_RANK] = card.rank;
    params[PARAM_KEYS.TARGET_CARD_COLOR] = card.color;
  }
}
