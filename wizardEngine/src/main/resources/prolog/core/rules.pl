% WIZARD CORE RULES -> Legality, trick state transitions & resolution

following_standard_cards(_, none, []) :- !.
following_standard_cards([], _, []).
following_standard_cards([card(Rank, Color) | Rest], Color, [card(Rank, Color) | Filtered]) :- !,
    following_standard_cards(Rest, Color, Filtered).
following_standard_cards([_ | Rest], Color, Filtered) :-
    following_standard_cards(Rest, Color, Filtered).

special_cards([], []).
special_cards([wizard | Rest], [wizard | Specials]) :- !,
    special_cards(Rest, Specials).
special_cards([jester | Rest], [jester | Specials]) :- !,
    special_cards(Rest, Specials).
special_cards([_ | Rest], Specials) :-
    special_cards(Rest, Specials).

playable_cards(Hand, none, Hand) :- !.
playable_cards(Hand, FollowingColor, PlayableCards) :-
    following_standard_cards(Hand, FollowingColor, FollowingStandardCards),
    (FollowingStandardCards == [] ->
        PlayableCards = Hand
    ;
        special_cards(Hand, SpecialCards),
        append(FollowingStandardCards, SpecialCards, PlayableCards)
    ).

% --- Exact Follow State Machine ---
% FollowState in { unset, open, suit(Color) }
%   unset       -> no card or only jesters played so far
%   open        -> wizard was first non-jester card (no suit obligation for rest of trick)
%   suit(Color) -> standard card set the lead color

next_follow_state(unset, jester, unset) :- !.
next_follow_state(unset, wizard, open) :- !.
next_follow_state(unset, card(_, Color), suit(Color)) :- !.
next_follow_state(State, _, State).

trick_follow_state(Plays, FollowState) :-
    trick_follow_state_acc(Plays, unset, FollowState).

trick_follow_state_acc([], State, State).
trick_follow_state_acc([play(_, Card) | Rest], CurState, FinalState) :-
    next_follow_state(CurState, Card, NextState),
    trick_follow_state_acc(Rest, NextState, FinalState).

trick_lead_color(Plays, Color) :-
    trick_follow_state(Plays, suit(Color)), !.
trick_lead_color(_, none).

playable_for_state(Hand, suit(Color), Playable) :- !,
    playable_cards(Hand, Color, Playable).
playable_for_state(Hand, _, Hand).

% --- Trick Winner Relation (official Wizard rules) ---
% First Wizard wins; if all Jesters, first Jester wins.

beats(wizard, jester, _).
beats(card(_, _), jester, _).
beats(wizard, card(_, _), _).
beats(card(_, TrumpColor), card(_, Color), TrumpColor) :-
    valid_color(TrumpColor),
    Color \= TrumpColor.
beats(card(MyRank, Color), card(WinRank, Color), _) :-
    MyRank > WinRank.

partition_options([], _, _, [], []).
partition_options([Card | Rest], WinningCard, TrumpColor, [Card | WinRest], LoseRest) :-
    beats(Card, WinningCard, TrumpColor), !,
    partition_options(Rest, WinningCard, TrumpColor, WinRest, LoseRest).
partition_options([Card | Rest], WinningCard, TrumpColor, WinRest, [Card | LoseRest]) :-
    partition_options(Rest, WinningCard, TrumpColor, WinRest, LoseRest).

% resolve_trick(+Plays, +TrumpColor, -WinnerPid, -WinningCard)
resolve_trick([play(Pid, Card) | Rest], TrumpColor, WinnerPid, WinningCard) :-
    resolve_trick_acc(Rest, TrumpColor, Pid, Card, WinnerPid, WinningCard).

resolve_trick_acc([], _, WinPid, WinCard, WinPid, WinCard).
resolve_trick_acc([play(Pid, Card) | Rest], TrumpColor, _, CurWinCard, WinnerPid, WinningCard) :-
    beats(Card, CurWinCard, TrumpColor), !,
    resolve_trick_acc(Rest, TrumpColor, Pid, Card, WinnerPid, WinningCard).
resolve_trick_acc([_ | Rest], TrumpColor, CurWinPid, CurWinCard, WinnerPid, WinningCard) :-
    resolve_trick_acc(Rest, TrumpColor, CurWinPid, CurWinCard, WinnerPid, WinningCard).

% --- Official Round Scoring ---
% round_score(+Bid, +Tricks, -Points)
round_score(Bid, Bid, Points) :- !,
    Points is 20 + Bid * 10.
round_score(Bid, Tricks, Points) :-
    Diff is abs(Bid - Tricks),
    Points is -10 * Diff.