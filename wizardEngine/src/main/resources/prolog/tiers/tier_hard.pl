% WIZARD TIER: HARD (Probabilistic EV + Tactical PIMC Tree)
% Depends on:
%   core/utils.pl, core/domain.pl, core/rules.pl, core/belief.pl,
%   engines/bidding_ev.pl, engines/tree_search.pl

hard_tier_choose_trump(Hand, GameCtx, Seed, TrumpColor) :-
    ev_choose_trump(Hand, GameCtx, bid_cfg(neutral, 40), Seed, TrumpColor).

hard_tier_place_bid(BidState, GameCtx, Seed, Bid) :-
    ev_place_bid(BidState, GameCtx, bid_cfg(neutral, 55), Seed, Bid).

hard_tier_adjust_bid(BidState, GameCtx, RejectedBid, Seed, FinalBid) :-
    ev_adjust_bid(BidState, GameCtx, RejectedBid, bid_cfg(neutral, 45), Seed, FinalBid).

hard_tier_play_card(PlayState, GameCtx, Seed, BestCard) :-
    PlayState = play_state(Hand, _, _, _, _, _, _, _, _),
    length(Hand, HandSize),
    hard_world_budget(HandSize, NumWorlds),
    % search_cfg(NumWorlds, EndgameDepth, MaxNDepth, RiskMode, UseBidWeights, UseAntiDumb, SoftmaxTemp)
    Config = search_cfg(NumWorlds, 2, 1, neutral, false, false, 45),
    tree_best_card(PlayState, GameCtx, Config, Seed, BestCard).

hard_world_budget(HandSize, 5) :- HandSize =< 6, !.
hard_world_budget(HandSize, 4) :- HandSize =< 11, !.
hard_world_budget(_, 3).