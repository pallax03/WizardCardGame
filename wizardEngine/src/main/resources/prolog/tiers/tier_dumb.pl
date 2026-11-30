% WIZARD TIER: DUMB (Reactive 1-ply baseline with stochastic jitter)
% Depends on: core/utils.pl, core/domain.pl, core/rules.pl

% --- 1. TRUMP SELECTION ---

dumb_tier_choose_trump(Hand, _, Seed, TrumpColor) :-
    findall(pair(Score, Color), (
        valid_color(Color),
        count_color(Hand, Color, Count),
        Count > 0,
        Score is Count * 100
    ), Pairs),
    Pairs \= [], !,
    softmax_pick(Pairs, 80, Seed, TrumpColor, _).
dumb_tier_choose_trump(_, _, Seed, TrumpColor) :-
    softmax_pick([pair(100, red), pair(100, green), pair(100, yellow), pair(100, blue)], 100, Seed, TrumpColor, _).

% --- 2. BIDDING ---

dumb_safe_trick(wizard, _, _) :- !.
dumb_safe_trick(card(Rank, TrumpColor), _, TrumpColor) :-
    valid_color(TrumpColor),
    in_range(10, 13, Rank), !.
dumb_safe_trick(card(13, Color), _, TrumpColor) :-
    Color \= TrumpColor.

dumb_risky_trick(card(Rank, Color), Hand, TrumpColor) :-
    in_range(10, 12, Rank),
    Color \= TrumpColor,
    count_color(Hand, Color, Count),
    Count >= 5, !.
dumb_risky_trick(card(Rank, Color), Hand, TrumpColor) :-
    in_range(11, 12, Rank),
    Color \= TrumpColor,
    count_color(Hand, Color, Count),
    Count =< 2.

dumb_trick_candidate(Card, Hand, TrumpColor) :-
    dumb_safe_trick(Card, Hand, TrumpColor), !.
dumb_trick_candidate(Card, Hand, TrumpColor) :-
    dumb_risky_trick(Card, Hand, TrumpColor).

dumb_tier_place_bid(bid_state(Hand, TrumpColor, _, _, BidsPlaced, OtherBidsSum, _), game_ctx(_, _, TurnOrder, _, _), Seed, Bid) :-
    length(TurnOrder, TotalPlayers),
    findall(Card, (
        member(Card, Hand),
        dumb_trick_candidate(Card, Hand, TrumpColor)
    ), Cards),
    length(Cards, BaseCount),
    dumb_3p_extra(Hand, TrumpColor, TotalPlayers, Extra3p),
    dumb_underbid_nudge(Hand, TotalPlayers, BidsPlaced, OtherBidsSum, BaseCount, Nudge),
    % Small random jitter (-1 / 0 / +1 with low chance) so Dumb feels human-noisy
    prng_range(Seed, 100, Roll, _),
    dumb_bid_jitter(Roll, Jitter),
    length(Hand, HandSize),
    RawBid is BaseCount + Extra3p + Nudge + Jitter,
    clamp(0, HandSize, RawBid, Bid).

dumb_bid_jitter(Roll, -1) :- Roll < 10, !.
dumb_bid_jitter(Roll, 1)  :- Roll >= 90, !.
dumb_bid_jitter(_, 0).

dumb_3p_extra(Hand, TrumpColor, 3, Extra) :-
    valid_color(TrumpColor), !,
    findall(Card, (
        member(Card, Hand),
        Card = card(Rank, TrumpColor),
        in_range(7, 9, Rank)
    ), MedTrumps),
    length(MedTrumps, MedCount),
    Extra is MedCount // 2.
dumb_3p_extra(_, _, _, 0).

dumb_underbid_nudge(Hand, TotalPlayers, BidsPlaced, OtherBidsSum, BaseBid, 1) :-
    BidsPlaced >= TotalPlayers - 2,
    length(Hand, HandSize),
    HandSize >= 4,
    OtherBidsSum + BaseBid + 2 =< HandSize,
    member(card(Rank, _), Hand),
    Rank >= 9, !.
dumb_underbid_nudge(_, _, _, _, _, 0).

dumb_tier_adjust_bid(bid_state([], _, _, _, _, _, _), _, _, _, 0) :- !.
dumb_tier_adjust_bid(_, _, RejectedBid, _, 1) :-
    RejectedBid =< 0, !.
dumb_tier_adjust_bid(bid_state(Hand, _, _, _, _, _, _), _, RejectedBid, _, FinalBid) :-
    length(Hand, MaxSize),
    RejectedBid >= MaxSize, !,
    FinalBid is MaxSize - 1.
dumb_tier_adjust_bid(bid_state(Hand, _, _, _, _, _, _), _, RejectedBid, _, FinalBid) :-
    member(jester, Hand), !,
    FinalBid is RejectedBid - 1.
dumb_tier_adjust_bid(_, _, RejectedBid, _, FinalBid) :-
    FinalBid is RejectedBid + 1.

% --- 3. CARD PLAY ---

dumb_tier_play_card(play_state(Hand, [], _, _, TrumpColor, MyBid, MyTricks, _, _), _, Seed, BestCard) :- !,
    dumb_pick_opening(Hand, TrumpColor, MyBid, MyTricks, Seed, BestCard).
dumb_tier_play_card(play_state(Hand, TablePlays, _, _, TrumpColor, MyBid, MyTricks, _, _), _, Seed, BestCard) :-
    trick_follow_state(TablePlays, FollowState),
    playable_for_state(Hand, FollowState, Playable),
    resolve_trick(TablePlays, TrumpColor, _, WinningCard),
    partition_options(Playable, WinningCard, TrumpColor, Winners, Losers),
    dumb_pick_follow(Playable, Winners, Losers, TrumpColor, MyBid, MyTricks, Seed, BestCard).

dumb_pick_opening(Hand, TrumpColor, Bids, Tricks, Seed, BestCard) :-
    Bids =< Tricks, !,
    dumb_smart_discard(Hand, TrumpColor, Seed, BestCard).
dumb_pick_opening(Hand, TrumpColor, _, _, Seed, BestCard) :-
    findall(Card, (
        member(Card, Hand),
        dumb_trick_candidate(Card, Hand, TrumpColor)
    ), Candidates),
    Candidates \= [], !,
    dumb_lowest_card_stoch(Candidates, Seed, BestCard).
dumb_pick_opening(Hand, TrumpColor, _, _, Seed, BestCard) :-
    dumb_most_dangerous_stoch(Hand, TrumpColor, Seed, BestCard).

dumb_pick_follow(_, Winners, _, _, Bids, Tricks, Seed, BestCard) :-
    Bids > Tricks,
    Winners \= [], !,
    dumb_lowest_card_stoch(Winners, Seed, BestCard).
dumb_pick_follow(Playable, [], _, TrumpColor, Bids, Tricks, Seed, BestCard) :-
    Bids > Tricks, !,
    dumb_smart_discard(Playable, TrumpColor, Seed, BestCard).
dumb_pick_follow(_, _, Losers, TrumpColor, _, _, Seed, BestCard) :-
    Losers \= [], !,
    dumb_most_dangerous_stoch(Losers, TrumpColor, Seed, BestCard).
dumb_pick_follow(Playable, _, _, TrumpColor, _, _, Seed, BestCard) :-
    dumb_most_dangerous_stoch(Playable, TrumpColor, Seed, BestCard).

% --- Dumb Scoring Helpers (with mild Softmax jitter) ---

dumb_lowest_card_stoch(Cards, Seed, BestCard) :-
    findall(pair(Score, Card), (
        member(Card, Cards),
        card_value(Card, Val),
        Score is (15 - Val) * 10
    ), Pairs),
    softmax_pick(Pairs, 18, Seed, BestCard, _).

dumb_dangerous_value(jester, _, 0) :- !.
dumb_dangerous_value(wizard, _, 100) :- !.
dumb_dangerous_value(card(Rank, TrumpColor), TrumpColor, Value) :-
    valid_color(TrumpColor), !,
    Value is Rank + 6.
dumb_dangerous_value(card(Rank, _), _, Rank).

dumb_most_dangerous_stoch(Cards, TrumpColor, Seed, BestCard) :-
    findall(pair(Score, Card), (
        member(Card, Cards),
        dumb_dangerous_value(Card, TrumpColor, Val),
        Score is Val * 10
    ), Pairs),
    softmax_pick(Pairs, 20, Seed, BestCard, _).

dumb_smart_discard(Cards, TrumpColor, Seed, BestDiscard) :-
    findall(Card, (
        member(Card, Cards),
        Card \= wizard,
        Card \= jester,
        \+ card_of_color(Card, TrumpColor)
    ), JunkCards),
    JunkCards \= [], !,
    dumb_lowest_card_stoch(JunkCards, Seed, BestDiscard).
dumb_smart_discard(Cards, _, Seed, BestDiscard) :-
    dumb_lowest_card_stoch(Cards, Seed, BestDiscard).