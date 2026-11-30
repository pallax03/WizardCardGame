% WIZARD TIER: IMPOSSIBLE (Adaptive Risk-EV + Bayesian PIMC + Max^n + Anti-Dumb)
% Depends on:
%   core/utils.pl, core/domain.pl, core/rules.pl, core/belief.pl,
%   engines/bidding_ev.pl, engines/tree_search.pl

impossible_tier_choose_trump(Hand, GameCtx, Seed, TrumpColor) :-
    ev_choose_trump(Hand, GameCtx, bid_cfg(adaptive, 10), Seed, TrumpColor).

impossible_tier_place_bid(BidState, GameCtx, Seed, Bid) :-
    ev_place_bid(BidState, GameCtx, bid_cfg(adaptive, 12), Seed, Bid).

impossible_tier_adjust_bid(BidState, GameCtx, RejectedBid, Seed, FinalBid) :-
    ev_adjust_bid(BidState, GameCtx, RejectedBid, bid_cfg(adaptive, 10), Seed, FinalBid).

impossible_tier_play_card(PlayState, GameCtx, Seed, BestCard) :-
    PlayState = play_state(Hand, _, _, _, _, _, _, _, _),
    length(Hand, HandSize),
    impossible_world_budget(HandSize, NumWorlds),
    % search_cfg(NumWorlds, EndgameDepth, MaxNDepth, RiskMode, UseBidWeights, UseAntiDumb, SoftmaxTemp)
    Config = search_cfg(NumWorlds, 3, 2, adaptive, true, true, 10),
    tree_best_card(PlayState, GameCtx, Config, Seed, BestCard).

% Dynamic PIMC budget: maximizes precision where branching is small, caps large-hand latency
impossible_world_budget(HandSize, 12) :- HandSize =< 2, !.
impossible_world_budget(3, 8) :- !.
impossible_world_budget(HandSize, 10) :- HandSize =< 6, !.
impossible_world_budget(HandSize, 8) :- HandSize =< 11, !.
impossible_world_budget(_, 6).