% ============================================================================
% BASIC STRATEGY (v1.0.0 Giulia - Dumb Tier)
% ============================================================================
% Faithful O(N) port of v1.0.0 Giulia onto utils.pl, domain.pl, and rules.pl.
% No table-context, no trick-history memory, no endgame search, no -> ;.
% ============================================================================

% --- 1. TRUMP SELECTION ---
basic_choose_trump(Hand, TrumpColor) :-
    findall(pair(Count, Color), (
        valid_color(Color),
        count_color(Hand, Color, Count),
        Count > 0
    ), Pairs),
    Pairs \= [], !,
    max_scored(Pairs, TrumpColor).
basic_choose_trump(_, red).

% --- 2. BIDDING ---
basic_safe_trick(wizard, _, _) :- !.
basic_safe_trick(card(Rank, TrumpColor), _, TrumpColor) :-
    valid_color(TrumpColor),
    in_range(10, 13, Rank), !.
basic_safe_trick(card(13, Color), _, TrumpColor) :-
    Color \= TrumpColor.

basic_risky_trick(card(Rank, Color), Hand, TrumpColor) :-
    in_range(10, 12, Rank),
    Color \= TrumpColor,
    count_color(Hand, Color, Count),
    Count >= 5, !.
basic_risky_trick(card(Rank, Color), Hand, TrumpColor) :-
    in_range(11, 12, Rank),
    Color \= TrumpColor,
    count_color(Hand, Color, Count),
    Count =< 2.

basic_trick_candidate(Card, Hand, TrumpColor) :-
    basic_safe_trick(Card, Hand, TrumpColor), !.
basic_trick_candidate(Card, Hand, TrumpColor) :-
    basic_risky_trick(Card, Hand, TrumpColor).

basic_place_bid(Hand, TrumpColor, Bid) :-
    basic_place_bid(Hand, TrumpColor, 4, 0, 0, Bid), !.

basic_place_bid(Hand, TrumpColor, TotalPlayers, BidsPlaced, OtherBidsSum, Bid) :-
    findall(Card, (
        member(Card, Hand),
        basic_trick_candidate(Card, Hand, TrumpColor)
    ), Cards),
    length(Cards, BaseCount),
    basic_3p_extra_count(Hand, TrumpColor, TotalPlayers, Extra3p),
    basic_underbid_nudge(Hand, TotalPlayers, BidsPlaced, OtherBidsSum, BaseCount, Nudge),
    length(Hand, HandSize),
    RawBid is BaseCount + Extra3p + Nudge,
    clamp(0, HandSize, RawBid, Bid), !.

basic_3p_extra_count(Hand, TrumpColor, 3, Extra) :-
    valid_color(TrumpColor), !,
    findall(Card, (
        member(Card, Hand),
        Card = card(Rank, TrumpColor),
        in_range(7, 9, Rank)
    ), MedTrumps),
    length(MedTrumps, MedCount),
    Extra is MedCount // 2.
basic_3p_extra_count(_, _, _, 0).

basic_underbid_nudge(Hand, TotalPlayers, BidsPlaced, OtherBidsSum, BaseBid, 1) :-
    BidsPlaced >= TotalPlayers - 2,
    length(Hand, HandSize),
    HandSize >= 4,
    OtherBidsSum + BaseBid + 2 =< HandSize,
    member(card(Rank, _), Hand),
    Rank >= 9, !.
basic_underbid_nudge(_, _, _, _, _, 0).

basic_adjust_bid([], _, 0) :- !.
basic_adjust_bid(_, RejectedBid, 1) :-
    RejectedBid =< 0, !.
basic_adjust_bid(Hand, RejectedBid, FinalBid) :-
    length(Hand, MaxSize),
    RejectedBid >= MaxSize, !,
    FinalBid is MaxSize - 1.
basic_adjust_bid(Hand, RejectedBid, FinalBid) :-
    member(jester, Hand), !,
    FinalBid is RejectedBid - 1.
basic_adjust_bid(_, RejectedBid, FinalBid) :-
    FinalBid is RejectedBid + 1.

% --- 3. CARD PLAY ---
basic_best_card(Hand, none, none, TrumpColor, Bids, Tricks, BestCard) :- !,
    basic_pick_opening(Hand, TrumpColor, Bids, Tricks, BestCard).
basic_best_card(Hand, WinningCard, FollowingColor, TrumpColor, Bids, Tricks, BestCard) :-
    playable_cards(Hand, FollowingColor, Playable),
    partition_options(Playable, WinningCard, TrumpColor, Winners, Losers),
    basic_pick_follow(Playable, Winners, Losers, TrumpColor, Bids, Tricks, BestCard).

basic_pick_opening(Hand, TrumpColor, Bids, Tricks, BestCard) :-
    Bids =< Tricks, !,
    basic_smart_discard(Hand, TrumpColor, BestCard).
basic_pick_opening(Hand, TrumpColor, _, _, BestCard) :-
    findall(Card, (
        member(Card, Hand),
        basic_trick_candidate(Card, Hand, TrumpColor)
    ), Candidates),
    Candidates \= [], !,
    basic_lowest_card(Candidates, BestCard).
basic_pick_opening(Hand, TrumpColor, _, _, BestCard) :-
    basic_most_dangerous_card(Hand, TrumpColor, BestCard).

basic_pick_follow(_, Winners, _, _, Bids, Tricks, BestCard) :-
    Bids > Tricks,
    Winners \= [], !,
    basic_lowest_card(Winners, BestCard).
basic_pick_follow(Playable, [], _, _, Bids, Tricks, jester) :-
    Bids > Tricks,
    member(jester, Playable), !.
basic_pick_follow(Playable, [], _, TrumpColor, Bids, Tricks, BestCard) :-
    Bids > Tricks, !,
    basic_smart_discard(Playable, TrumpColor, BestCard).
basic_pick_follow(_, _, Losers, TrumpColor, _, _, BestCard) :-
    Losers \= [], !,
    basic_most_dangerous_card(Losers, TrumpColor, BestCard).
basic_pick_follow(Playable, _, _, TrumpColor, _, _, BestCard) :-
    basic_most_dangerous_card(Playable, TrumpColor, BestCard).

% --- 4. CARD SCORING HELPERS ---
basic_lowest_card(Cards, LowestCard) :-
    findall(pair(Val, Card), (
        member(Card, Cards),
        card_value(Card, Val)
    ), Pairs),
    min_scored(Pairs, LowestCard).

basic_dangerous_value(jester, _, 0) :- !.
basic_dangerous_value(wizard, _, 100) :- !.
basic_dangerous_value(card(Rank, TrumpColor), TrumpColor, Value) :-
    valid_color(TrumpColor), !,
    Value is Rank + 6.
basic_dangerous_value(card(Rank, _), _, Rank).

basic_most_dangerous_card(Cards, TrumpColor, BestCard) :-
    findall(pair(Val, Card), (
        member(Card, Cards),
        basic_dangerous_value(Card, TrumpColor, Val)
    ), Pairs),
    max_scored(Pairs, BestCard).

basic_smart_discard(Cards, TrumpColor, BestDiscard) :-
    findall(Card, (
        member(Card, Cards),
        Card \= wizard,
        Card \= jester,
        \+ card_of_color(Card, TrumpColor)
    ), JunkCards),
    JunkCards \= [], !,
    basic_lowest_card(JunkCards, BestDiscard).
basic_smart_discard(Cards, _, BestDiscard) :-
    basic_lowest_card(Cards, BestDiscard).
