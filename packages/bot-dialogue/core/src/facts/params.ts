import type { BotDialogueParams, Card, LobbyPlayer } from "@wizard/protocol";

import type { ObjectiveFact } from "./types.ts";

function appendCardParams(
  params: BotDialogueParams,
  prefix: "winning_card" | "target_card",
  card: Card,
): void {
  params[`${prefix}_kind`] = card.type.toUpperCase();
  if (card.type === "Standard") {
    params[`${prefix}_rank`] = card.rank;
    params[`${prefix}_color`] = card.color;
  }
}

/** Extracts flat `{snake_case}` placeholders for client-side localization. */
export function extractFactParams(
  fact: ObjectiveFact,
  bot: LobbyPlayer,
  players: readonly LobbyPlayer[],
): BotDialogueParams {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const nameOf = (id: number): string => names.get(id) ?? `Player-${id}`;
  const base: BotDialogueParams = {
    bot_name: bot.name,
    actor: nameOf(fact.actorId),
  };

  switch (fact.type) {
    case "BID_PLACED":
      return {
        ...base,
        bid: fact.bid,
        round: fact.round,
      };
    case "CARD_PLAYED": {
      const params: BotDialogueParams = {
        ...base,
        round: fact.round,
        wizard_count: fact.wizardCount,
        winning_card_kind: fact.card.type.toUpperCase(),
      };
      if (fact.target) {
        params.target = nameOf(fact.target.playerId);
        appendCardParams(params, "target_card", fact.target.card);
      }
      return params;
    }
    case "TRICK_ENDED": {
      const params: BotDialogueParams = {
        ...base,
        round: fact.round,
        winner_tricks_won: fact.winnerTricksWon,
        ...(fact.winnerBid !== undefined ? { winner_bid: fact.winnerBid } : {}),
      };
      appendCardParams(params, "winning_card", fact.winningCard);
      if (fact.target) {
        params.target = nameOf(fact.target.playerId);
        appendCardParams(params, "target_card", fact.target.card);
      }
      return params;
    }
    case "ROUND_ENDED":
      return {
        ...base,
        round: fact.round,
        top_gain: fact.topGain,
        worst_loss: fact.worstLoss,
        ...(fact.targetId !== undefined
          ? { target: nameOf(fact.targetId) }
          : {}),
      };
    case "GAME_ENDED":
      return {
        ...base,
        winner_score: fact.winnerScore,
        margin: fact.margin,
        ...(fact.targetId !== undefined
          ? { target: nameOf(fact.targetId) }
          : {}),
      };
    case "AFK_REPLACED":
      return base;
    case "BOT_SPOKE":
      return {
        ...base,
        ...(fact.actorScore !== undefined
          ? { actor_score: fact.actorScore }
          : {}),
      };
    case "STRIKE_RECEIVED":
      return {
        ...base,
        strikes: fact.strikes,
        ...(fact.maxStrikes !== undefined
          ? { max_strikes: fact.maxStrikes }
          : {}),
      };
  }
}
