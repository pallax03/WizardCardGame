% WIZARD CORE BELIEF -> Exact multiset card counting & real-time void deduction
% Belief term:
%   belief(UnseenCards, RemWizards, RemJesters, RemTrumps, SuitCounts, VoidMap, OppInfo)
%   where:
%     SuitCounts = suit_counts(Red, Green, Yellow, Blue)
%     VoidMap    = [voids(Pid, [Color, ...]), ...]
%     OppInfo    = [opp(Pid, Bid, Tricks, CardsLeft, ReliabilityX100), ...]

build_belief(Hand, TablePlays, TrickHistory, TrumpCard, TrumpColor, AllOpps, Belief) :-
    collect_seen_cards(Hand, TablePlays, TrickHistory, TrumpCard, AllSeen),
    full_deck(Deck),
    multiset_diff(Deck, AllSeen, UnseenCards),
    count_atom(UnseenCards, wizard, RemWizards),
    count_atom(UnseenCards, jester, RemJesters),
    unseen_suit_counts(UnseenCards, SuitCounts),
    suit_count_for(TrumpColor, SuitCounts, RemTrumps),
    combine_tricks(TablePlays, TrickHistory, AllTricks),
    deduce_void_map(AllOpps, AllTricks, VoidMap),
    Belief = belief(UnseenCards, RemWizards, RemJesters, RemTrumps, SuitCounts, VoidMap, AllOpps).

% --- Seen Cards Extraction ---

collect_seen_cards(Hand, TablePlays, TrickHistory, TrumpCard, AllSeen) :-
    extract_play_cards(TablePlays, TableCards),
    flatten_trick_cards(TrickHistory, HistCards),
    append(Hand, TableCards, T1),
    append(T1, HistCards, BaseSeen),
    prepend_trump_card(TrumpCard, BaseSeen, AllSeen).

prepend_trump_card(none, Seen, Seen) :- !.
prepend_trump_card(TrumpCard, Seen, [TrumpCard | Seen]).

extract_play_cards([], []).
extract_play_cards([play(_, Card) | Rest], [Card | Cards]) :-
    extract_play_cards(Rest, Cards).

flatten_trick_cards([], []).
flatten_trick_cards([Trick | Rest], AllCards) :-
    extract_play_cards(Trick, TrickCards),
    flatten_trick_cards(Rest, RestCards),
    append(TrickCards, RestCards, AllCards).

combine_tricks([], TrickHistory, TrickHistory) :- !.
combine_tricks(TablePlays, TrickHistory, [TablePlays | TrickHistory]).

% --- Unseen Suit Distribution ---

unseen_suit_counts(UnseenCards, suit_counts(R, G, Y, B)) :-
    unseen_suit_counts_acc(UnseenCards, 0, 0, 0, 0, R, G, Y, B).

unseen_suit_counts_acc([], R, G, Y, B, R, G, Y, B).
unseen_suit_counts_acc([card(_, red) | Rest], R, G, Y, B, FR, FG, FY, FB) :- !,
    R1 is R + 1,
    unseen_suit_counts_acc(Rest, R1, G, Y, B, FR, FG, FY, FB).
unseen_suit_counts_acc([card(_, green) | Rest], R, G, Y, B, FR, FG, FY, FB) :- !,
    G1 is G + 1,
    unseen_suit_counts_acc(Rest, R, G1, Y, B, FR, FG, FY, FB).
unseen_suit_counts_acc([card(_, yellow) | Rest], R, G, Y, B, FR, FG, FY, FB) :- !,
    Y1 is Y + 1,
    unseen_suit_counts_acc(Rest, R, G, Y1, B, FR, FG, FY, FB).
unseen_suit_counts_acc([card(_, blue) | Rest], R, G, Y, B, FR, FG, FY, FB) :- !,
    B1 is B + 1,
    unseen_suit_counts_acc(Rest, R, G, Y, B1, FR, FG, FY, FB).
unseen_suit_counts_acc([_ | Rest], R, G, Y, B, FR, FG, FY, FB) :-
    unseen_suit_counts_acc(Rest, R, G, Y, B, FR, FG, FY, FB).

suit_count_for(red,    suit_counts(R, _, _, _), R) :- !.
suit_count_for(green,  suit_counts(_, G, _, _), G) :- !.
suit_count_for(yellow, suit_counts(_, _, Y, _), Y) :- !.
suit_count_for(blue,   suit_counts(_, _, _, B), B) :- !.
suit_count_for(_,      _,                       0).

% --- Real-Time Void Deduction (includes current table trick) ---

deduce_void_map([], _, []).
deduce_void_map([opp(Pid, _, _, _, _) | Rest], AllTricks, [voids(Pid, VoidColors) | RestMap]) :-
    findall(C, (valid_color(C), player_void_in_tricks(Pid, C, AllTricks)), VoidColors),
    deduce_void_map(Rest, AllTricks, RestMap).

player_void_in_tricks(Pid, Color, AllTricks) :-
    member(Trick, AllTricks),
    trick_lead_color(Trick, Color),
    member(play(Pid, card(_, PlayedColor)), Trick),
    PlayedColor \= Color, !.

% --- Fast Belief Queries ---

opp_is_void(Pid, Color, belief(_, _, _, _, _, VoidMap, _)) :-
    member(voids(Pid, Colors), VoidMap), !,
    member(Color, Colors), !.

opp_can_hold_card(_, wizard, belief(_, RemW, _, _, _, _, _)) :- !,
    RemW > 0.
opp_can_hold_card(_, jester, belief(_, _, RemJ, _, _, _, _)) :- !,
    RemJ > 0.
opp_can_hold_card(Pid, card(_, Color), Belief) :-
    \+ opp_is_void(Pid, Color, Belief).

% higher_unseen_in_suit(+Rank, +Color, +Belief, -Count)
higher_unseen_in_suit(Rank, Color, belief(UnseenCards, _, _, _, _, _, _), Count) :-
    higher_unseen_acc(UnseenCards, Rank, Color, 0, Count).

higher_unseen_acc([], _, _, Acc, Acc).
higher_unseen_acc([card(R, Color) | Rest], Rank, Color, Acc, Count) :-
    R > Rank, !,
    NextAcc is Acc + 1,
    higher_unseen_acc(Rest, Rank, Color, NextAcc, Count).
higher_unseen_acc([_ | Rest], Rank, Color, Acc, Count) :-
    higher_unseen_acc(Rest, Rank, Color, Acc, Count).

is_live_boss(card(Rank, Color), Belief) :-
    higher_unseen_in_suit(Rank, Color, Belief, 0).

% opp_record(+Pid, +Belief, -OppTerm)
opp_record(Pid, belief(_, _, _, _, _, _, AllOpps), opp(Pid, Bid, Tricks, CardsLeft, Rel)) :-
    member(opp(Pid, Bid, Tricks, CardsLeft, Rel), AllOpps), !.

% ruff_risk_x100(+SuitColor, +TrumpColor, +TargetPids, +Belief, -RiskX100)
% Estimates probability (0..100) that at least one target opponent can ruff SuitColor
ruff_risk_x100(_, none, _, _, 0) :- !.
ruff_risk_x100(Color, Color, _, _, 0) :- !.
ruff_risk_x100(_, _, _, belief(_, _, _, 0, _, _, _), 0) :- !.
ruff_risk_x100(Color, TrumpColor, TargetPids, Belief, RiskX100) :-
    Belief = belief(UnseenCards, _, _, RemTrumps, SuitCounts, _, _),
    length(UnseenCards, TotalUnseen),
    TotalUnseen > 0,
    suit_count_for(Color, SuitCounts, UnseenSuit),
    ruff_risk_acc(TargetPids, Color, TrumpColor, Belief, RemTrumps, UnseenSuit, TotalUnseen, 100, SafeProbX100),
    RiskX100 is 100 - SafeProbX100, !.
ruff_risk_x100(_, _, _, _, 0).

ruff_risk_acc([], _, _, _, _, _, _, SafeAcc, SafeAcc).
ruff_risk_acc([Pid | Rest], Color, TrumpColor, Belief, RemTrumps, UnseenSuit, TotalUnseen, SafeAcc, FinalSafe) :-
    single_opp_ruff_prob(Pid, Color, TrumpColor, Belief, RemTrumps, UnseenSuit, TotalUnseen, P),
    NextSafe is (SafeAcc * (100 - P)) // 100,
    ruff_risk_acc(Rest, Color, TrumpColor, Belief, RemTrumps, UnseenSuit, TotalUnseen, NextSafe, FinalSafe).

% If opponent is void in TrumpColor -> 0% ruff chance.
% If opponent is known void in Color -> high ruff chance proportional to RemTrumps & CardsLeft.
% Otherwise -> base chance scaled by UnseenSuit scarcity.
single_opp_ruff_prob(Pid, _, TrumpColor, Belief, _, _, _, 0) :-
    opp_is_void(Pid, TrumpColor, Belief), !.
single_opp_ruff_prob(Pid, Color, _, Belief, RemTrumps, _, TotalUnseen, Prob) :-
    opp_is_void(Pid, Color, Belief), !,
    opp_record(Pid, Belief, opp(Pid, Bid, Tricks, CardsLeft, Rel)),
    Raw is (RemTrumps * CardsLeft * 100) // TotalUnseen,
    clamp(0, 95, Raw, BaseProb),
    opp_hunger_weight(Bid, Tricks, Rel, BaseProb, Prob).
single_opp_ruff_prob(Pid, _, _, Belief, RemTrumps, UnseenSuit, TotalUnseen, Prob) :-
    opp_record(Pid, Belief, opp(Pid, Bid, Tricks, CardsLeft, Rel)),
    % Rough void probability when few cards of Color remain unseen
    VoidEst is ((TotalUnseen - UnseenSuit) * 100) // TotalUnseen,
    TrumpEst is (RemTrumps * CardsLeft * 100) // TotalUnseen,
    clamp(0, 90, TrumpEst, TrumpCapped),
    Raw is (VoidEst * VoidEst * TrumpCapped) // 10000,
    opp_hunger_weight(Bid, Tricks, Rel, Raw, Prob).

% Anti-Dumb weighting: an opponent with Needed =< 0 STILL has residual ruff probability
% if ReliabilityX100 is low (noisy/basic player who may accidentally ruff).
opp_hunger_weight(Bid, Tricks, _, BaseProb, BaseProb) :-
    Bid > Tricks, !.
opp_hunger_weight(_, _, Rel, BaseProb, Prob) :-
    NoiseFactor is 100 - Rel,
    Prob is (BaseProb * NoiseFactor) // 100.