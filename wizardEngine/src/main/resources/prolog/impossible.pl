% WIZARD IMPOSSIBLE STRATEGY -> Card counting, void inference, opponent-need & endgame lookahead
%
% Context term:
%   imp_ctx(Hand, TableCards, TrickHistory, TrumpCard, WinningCard, FollowingColor, TrumpColor, Bids, Tricks, RemainingOpps, AllOpps)
%   where TrickHistory = [[play(Pid, Card), ...], ...], RemainingOpps / AllOpps = [opp(Pid, Needed), ...]

% ============================================================================
% 1. Card Counting & Live Boss Queries (O(N) pure helpers)
% ============================================================================

collect_seen(Hand, TableCards, TrickHistory, none, AllSeen) :- !,
    flatten_history(TrickHistory, HistCards),
    append(Hand, TableCards, T1),
    append(T1, HistCards, AllSeen).
collect_seen(Hand, TableCards, TrickHistory, TrumpCard, [TrumpCard | RestSeen]) :-
    collect_seen(Hand, TableCards, TrickHistory, none, RestSeen).

flatten_history([], []).
flatten_history([Trick | Rest], AllCards) :-
    extract_trick_cards(Trick, Cards),
    flatten_history(Rest, RestCards),
    append(Cards, RestCards, AllCards).

extract_trick_cards([], []).
extract_trick_cards([play(_, Card) | Rest], [Card | RestCards]) :-
    extract_trick_cards(Rest, RestCards).

remaining_wizards(AllSeen, RemWizards) :-
    count_atom(AllSeen, wizard, SeenWizards),
    RemWizards is 4 - SeenWizards.

unseen_trumps(none, _, 0) :- !.
unseen_trumps(TrumpColor, AllSeen, RemTrumps) :-
    valid_color(TrumpColor),
    count_color(AllSeen, TrumpColor, SeenTrumps),
    RemTrumps is 13 - SeenTrumps.

higher_unseen_in_suit(Rank, Color, AllSeen, Count) :-
    Start is Rank + 1,
    higher_unseen_acc(Start, Color, AllSeen, 0, Count).

higher_unseen_acc(R, _, _, Acc, Count) :-
    R > 13, !,
    Count = Acc.
higher_unseen_acc(R, Color, AllSeen, Acc, Count) :-
    has_card(AllSeen, card(R, Color)), !,
    NextR is R + 1,
    higher_unseen_acc(NextR, Color, AllSeen, Acc, Count).
higher_unseen_acc(R, Color, AllSeen, Acc, Count) :-
    NextAcc is Acc + 1,
    NextR is R + 1,
    higher_unseen_acc(NextR, Color, AllSeen, NextAcc, Count).

is_live_boss(card(Rank, Color), AllSeen) :-
    higher_unseen_in_suit(Rank, Color, AllSeen, Count),
    Count == 0.

% ============================================================================
% 2. Pure Declarative Void Inference & Opponent Needs
% ============================================================================

trick_lead_color([], none) :- !.
trick_lead_color([play(_, jester) | Rest], LeadColor) :- !,
    trick_lead_color(Rest, LeadColor).
trick_lead_color([play(_, card(_, Color)) | _], Color) :- !.
trick_lead_color(_, none).

player_void_in(Pid, Color, AllTricks) :-
    valid_color(Color),
    member(Trick, AllTricks),
    trick_lead_color(Trick, Color),
    member(play(Pid, card(_, PlayedColor)), Trick),
    PlayedColor \= Color, !.

hungry_opponent_can_ruff(Color, TrumpColor, Opps, AllTricks, RemTrumps) :-
    valid_color(TrumpColor),
    Color \= TrumpColor,
    RemTrumps > 0,
    member(opp(Pid, Needed), Opps),
    Needed > 0,
    player_void_in(Pid, Color, AllTricks),
    \+ player_void_in(Pid, TrumpColor, AllTricks), !.

count_hungry([], 0).
count_hungry([opp(_, Needed) | Rest], Count) :-
    Needed > 0, !,
    count_hungry(Rest, RestCount),
    Count is RestCount + 1.
count_hungry([_ | Rest], Count) :-
    count_hungry(Rest, Count).

sum_opp_needed([], 0).
sum_opp_needed([opp(_, Needed) | Rest], Sum) :-
    sum_opp_needed(Rest, RestSum),
    Sum is RestSum + Needed.

has_safe_exit_card(Cards, _) :-
    member(jester, Cards), !.
has_safe_exit_card(Cards, TrumpColor) :-
    member(card(Rank, Color), Cards),
    Color \= TrumpColor,
    Rank =< 5, !.

guaranteed_wins(Hand, TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps, GuarCount) :-
    guaranteed_wins_acc(Hand, TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps, 0, GuarCount).

guaranteed_wins_acc([], _, _, _, _, _, _, Acc, Acc).
guaranteed_wins_acc([Card | Rest], TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps, Acc, Count) :-
    card_is_guaranteed(Card, TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps), !,
    NextAcc is Acc + 1,
    guaranteed_wins_acc(Rest, TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps, NextAcc, Count).
guaranteed_wins_acc([_ | Rest], TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps, Acc, Count) :-
    guaranteed_wins_acc(Rest, TrumpColor, AllSeen, AllTricks, AllOpps, RemWizards, RemTrumps, Acc, Count).

card_is_guaranteed(wizard, _, _, _, _, _, _) :- !.
card_is_guaranteed(card(Rank, TrumpColor), TrumpColor, AllSeen, _, _, 0, _) :-
    valid_color(TrumpColor), !,
    is_live_boss(card(Rank, TrumpColor), AllSeen).
card_is_guaranteed(card(Rank, Color), TrumpColor, AllSeen, _, _, 0, 0) :-
    Color \= TrumpColor, !,
    is_live_boss(card(Rank, Color), AllSeen).
card_is_guaranteed(card(Rank, Color), TrumpColor, AllSeen, AllTricks, AllOpps, 0, RemTrumps) :-
    Color \= TrumpColor,
    is_live_boss(card(Rank, Color), AllSeen),
    \+ hungry_opponent_can_ruff(Color, TrumpColor, AllOpps, AllTricks, RemTrumps).

% ============================================================================
% 3. Impossible Strategy Entry Point
% ============================================================================

imp_strategy_best_card(Hand, TableCards, TrickHistory, TrumpCard, WinningCard, FollowingColor, TrumpColor, Bids, Tricks, RemainingOpps, AllOpps, TableOverbid, BestCard) :-
    collect_seen(Hand, TableCards, TrickHistory, TrumpCard, AllSeen),
    remaining_wizards(AllSeen, RemWizards),
    unseen_trumps(TrumpColor, AllSeen, RemTrumps),
    classify_intent(Hand, Bids, Tricks, Intent),
    Ctx = imp_ctx(Hand, TableCards, TrickHistory, TrumpCard, WinningCard, FollowingColor, TrumpColor, Bids, Tricks, RemainingOpps, AllOpps, AllSeen, RemWizards, RemTrumps, TableOverbid),
    imp_select_card(Intent, Ctx, BestCard).

% --- Endgame Lookahead (HandSize =< 4, >= 2) ---

imp_select_card(Intent, Ctx, BestCard) :-
    Ctx = imp_ctx(Hand, _, _, _, none, _, _, _, _, _, _, _, _, _, _),
    length(Hand, HandSize),
    HandSize =< 4,
    HandSize >= 2, !,
    findall(pair(Score, Card), (member(Card, Hand), endgame_card_score(Intent, Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

imp_select_card(Intent, Ctx, BestCard) :-
    Ctx = imp_ctx(Hand, _, _, _, WinningCard, FollowingColor, TrumpColor, _, _, _, _, _, _, _, _),
    WinningCard \= none,
    length(Hand, HandSize),
    HandSize =< 4,
    HandSize >= 2, !,
    valid_card(WinningCard),
    playable_cards(Hand, FollowingColor, Playable),
    partition_options(Playable, WinningCard, TrumpColor, _, Losers),
    endgame_follow_candidates(Intent, Playable, Losers, Candidates),
    findall(pair(Score, Card), (member(Card, Candidates), endgame_card_score(Intent, Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

endgame_follow_candidates(want_lose, _, Losers, Losers) :-
    Losers \= [], !.
endgame_follow_candidates(_, Playable, _, Playable).

% --- Opening (WinningCard == none) ---

imp_select_card(Intent, Ctx, BestCard) :-
    Ctx = imp_ctx(Hand, _, _, _, none, none, _, _, _, _, _, _, _, _, _), !,
    findall(pair(Score, Card), (member(Card, Hand), imp_opening_score(Intent, Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

% --- Following (WinningCard \= none) ---

imp_select_card(Intent, Ctx, BestCard) :-
    Ctx = imp_ctx(Hand, _, _, _, WinningCard, FollowingColor, TrumpColor, _, _, _, _, _, _, _, _),
    valid_card(WinningCard),
    playable_cards(Hand, FollowingColor, Playable),
    partition_options(Playable, WinningCard, TrumpColor, Winners, Losers),
    imp_choose_follow(Intent, Ctx, Playable, Winners, Losers, BestCard).

% ============================================================================
% 4. Memory-Aware Opening
% ============================================================================

imp_opening_score(must_win_all, Card, Ctx, Score) :- !,
    Ctx = imp_ctx(Hand, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, TableOverbid),
    opening_score(must_win_all, Card, play_ctx(Hand, [], none, none, TrumpColor, 0, 0, 0, TableOverbid), Score).

imp_opening_score(want_lose, wizard, _, -100) :- !.
imp_opening_score(want_lose, jester, _, 240) :- !.
imp_opening_score(want_lose, card(Rank, TrumpColor), Ctx, -150) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    valid_color(TrumpColor),
    is_live_boss(card(Rank, TrumpColor), AllSeen), !.
imp_opening_score(want_lose, card(Rank, Color), Ctx, -120) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    Color \= TrumpColor,
    is_live_boss(card(Rank, Color), AllSeen), !.
imp_opening_score(want_lose, card(Rank, TrumpColor), Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    valid_color(TrumpColor), !,
    Score is 100 - Rank * 6.
imp_opening_score(want_lose, card(Rank, _), _, Score) :-
    Rank =< 5, !,
    Score is 460 - Rank * 15.
imp_opening_score(want_lose, card(Rank, _), _, Score) :-
    in_range(6, 9, Rank), !,
    Score is 320 - Rank * 15.
imp_opening_score(want_lose, card(Rank, _), _, Score) :-
    Score is 220 - Rank * 10.

imp_opening_score(Intent, wizard, Ctx, 250) :-
    want_win_intent(Intent),
    Ctx = imp_ctx(_, _, _, _, _, _, _, _, _, _, AllOpps, _, _, _, _),
    count_hungry(AllOpps, 0), !.
imp_opening_score(want_win_urgent, wizard, _, 460) :- !.
imp_opening_score(want_win, wizard, _, 350) :- !.
imp_opening_score(_, jester, _, 10) :- !.
imp_opening_score(_, card(Rank, TrumpColor), Ctx, 490) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, 0, _, _),
    valid_color(TrumpColor),
    is_live_boss(card(Rank, TrumpColor), AllSeen), !.
imp_opening_score(_, card(Rank, TrumpColor), Ctx, 440) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    valid_color(TrumpColor),
    is_live_boss(card(Rank, TrumpColor), AllSeen), !.
imp_opening_score(_, card(Rank, Color), Ctx, 220) :-
    Ctx = imp_ctx(_, _, TrickHistory, _, _, _, TrumpColor, _, _, _, AllOpps, AllSeen, _, RemTrumps, _),
    Color \= TrumpColor,
    is_live_boss(card(Rank, Color), AllSeen),
    hungry_opponent_can_ruff(Color, TrumpColor, AllOpps, TrickHistory, RemTrumps), !.
imp_opening_score(_, card(Rank, Color), Ctx, 480) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    Color \= TrumpColor,
    is_live_boss(card(Rank, Color), AllSeen), !.
imp_opening_score(Intent, Card, Ctx, Score) :-
    Ctx = imp_ctx(Hand, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, TableOverbid),
    opening_score(Intent, Card, play_ctx(Hand, [], none, none, TrumpColor, 0, 0, 0, TableOverbid), Score).

% ============================================================================
% 5. Memory- & Opponent-Need-Aware Following
% ============================================================================

% --- Want Lose ---

imp_choose_follow(want_lose, Ctx, _, _, Losers, BestCard) :-
    Losers \= [], !,
    findall(pair(Score, Card), (member(Card, Losers), imp_shed_danger_score(Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

imp_choose_follow(want_lose, Ctx, Playable, _, [], BestCard) :-
    Ctx = imp_ctx(_, _, _, _, _, _, _, _, _, RemainingOpps, _, _, _, _, _),
    count_hungry(RemainingOpps, 0), !,
    findall(pair(Score, Card), (member(Card, Playable), imp_forced_win_shed(Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

imp_choose_follow(want_lose, Ctx, Playable, _, [], BestCard) :- !,
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    pick_cheapest(Playable, TrumpColor, BestCard).

% --- Must Win All ---

imp_choose_follow(must_win_all, Ctx, _, Winners, _, BestCard) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, RemainingOpps, _, _, _, _, _),
    Winners \= [],
    count_hungry(RemainingOpps, 0), !,
    pick_cheapest(Winners, TrumpColor, BestCard).

imp_choose_follow(must_win_all, Ctx, _, Winners, _, BestCard) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    Winners \= [], !,
    findall(pair(Str, Card), (member(Card, Winners), win_strength(Card, TrumpColor, Str)), Pairs),
    max_scored(Pairs, BestCard).

want_win_intent(want_win).
want_win_intent(want_win_urgent).

% --- Want Win (No hungry opponent after us -> cheapest winner!) ---

imp_choose_follow(Intent, Ctx, _, Winners, _, BestCard) :-
    want_win_intent(Intent),
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, RemainingOpps, _, _, _, _, _),
    Winners \= [],
    count_hungry(RemainingOpps, 0), !,
    pick_cheapest(Winners, TrumpColor, BestCard).

% --- Want Win (Hungry opponents after us -> secure win with card counting & void awareness) ---

imp_choose_follow(Intent, Ctx, _, Winners, _, BestCard) :-
    want_win_intent(Intent),
    Winners \= [], !,
    findall(pair(Score, Card), (member(Card, Winners), imp_secure_win_score(Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

% --- Unable to Win: Shed excess guaranteed winners if GuarCount > Needed, else discard ---

imp_choose_follow(Intent, Ctx, Playable, [], _, BestCard) :-
    want_win_intent(Intent),
    Ctx = imp_ctx(Hand, _, TrickHistory, _, _, _, TrumpColor, Bids, Tricks, _, AllOpps, AllSeen, RemWizards, RemTrumps, _),
    Needed is Bids - Tricks,
    guaranteed_wins(Hand, TrumpColor, AllSeen, TrickHistory, AllOpps, RemWizards, RemTrumps, GuarCount),
    GuarCount > Needed, !,
    findall(pair(Score, Card), (member(Card, Playable), imp_shed_danger_score(Card, Ctx, Score)), Pairs),
    max_scored(Pairs, BestCard).

imp_choose_follow(_, Ctx, Playable, [], _, BestCard) :-
    Ctx = imp_ctx(Hand, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    findall(pair(Score, Card), (member(Card, Playable), discard_want_win_score(Card, Hand, TrumpColor, Score)), Pairs),
    max_scored(Pairs, BestCard).

% --- Follow Scoring Helpers ---

imp_secure_win_score(card(Rank, FollowingColor), Ctx, 480) :-
    Ctx = imp_ctx(_, _, TrickHistory, _, _, FollowingColor, TrumpColor, _, _, RemainingOpps, _, AllSeen, _, RemTrumps, _),
    FollowingColor \= TrumpColor,
    is_live_boss(card(Rank, FollowingColor), AllSeen),
    \+ hungry_opponent_can_ruff(FollowingColor, TrumpColor, RemainingOpps, TrickHistory, RemTrumps), !.
imp_secure_win_score(card(Rank, TrumpColor), Ctx, Score) :-
    Ctx = imp_ctx(_, TableCards, TrickHistory, _, _, FollowingColor, TrumpColor, _, _, RemainingOpps, _, _, _, RemTrumps, _),
    is_ruffing(card(Rank, TrumpColor), FollowingColor, TrumpColor),
    \+ has_trump_on_table(TableCards, TrumpColor),
    \+ hungry_opponent_can_ruff(FollowingColor, TrumpColor, RemainingOpps, TrickHistory, RemTrumps), !,
    Score is 420 - Rank * 5.
imp_secure_win_score(card(Rank, TrumpColor), Ctx, Score) :-
    Ctx = imp_ctx(_, TableCards, _, _, _, FollowingColor, TrumpColor, _, _, _, _, _, _, _, _),
    is_ruffing(card(Rank, TrumpColor), FollowingColor, TrumpColor),
    \+ has_trump_on_table(TableCards, TrumpColor), !,
    Diff is abs(Rank - 8),
    Score is 360 - Diff * 8.
imp_secure_win_score(card(Rank, TrumpColor), Ctx, 450) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    valid_color(TrumpColor),
    is_live_boss(card(Rank, TrumpColor), AllSeen), !.
imp_secure_win_score(card(Rank, TrumpColor), Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    valid_color(TrumpColor), !,
    Score is 300 + Rank * 8.
imp_secure_win_score(wizard, Ctx, 320) :-
    Ctx = imp_ctx(_, _, _, _, _, _, _, _, _, _, _, _, RemWizards, _, _),
    RemWizards > 0, !.
imp_secure_win_score(wizard, _, 240) :- !.
imp_secure_win_score(card(Rank, _), _, Score) :-
    Score is 150 + Rank * 12.

imp_shed_danger_score(wizard, _, 1000) :- !.
imp_shed_danger_score(jester, _, 0) :- !.
imp_shed_danger_score(card(Rank, TrumpColor), Ctx, 750) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    valid_color(TrumpColor),
    is_live_boss(card(Rank, TrumpColor), AllSeen), !.
imp_shed_danger_score(card(Rank, Color), Ctx, 550) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, AllSeen, _, _, _),
    Color \= TrumpColor,
    is_live_boss(card(Rank, Color), AllSeen), !.
imp_shed_danger_score(card(Rank, TrumpColor), Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    valid_color(TrumpColor), !,
    Score is 400 + Rank * 20.
imp_shed_danger_score(card(Rank, Color), Ctx, Score) :-
    Ctx = imp_ctx(Hand, _, _, _, _, _, _, _, _, _, _, _, _, _, _),
    shed_danger_score(card(Rank, Color), Hand, none, Base),
    count_color(Hand, Color, SuitLen),
    imp_void_shed_bonus(Rank, SuitLen, Bonus),
    Score is Base + Bonus.

imp_void_shed_bonus(Rank, SuitLen, 80) :-
    Rank >= 7,
    SuitLen =< 2, !.
imp_void_shed_bonus(_, _, 0).

imp_forced_win_shed(wizard, _, -100) :- !.
imp_forced_win_shed(jester, _, 0) :- !.
imp_forced_win_shed(card(Rank, Color), Ctx, 600) :-
    Ctx = imp_ctx(_, _, _, _, _, _, _, _, _, _, _, AllSeen, _, _, _),
    is_live_boss(card(Rank, Color), AllSeen), !.
imp_forced_win_shed(card(Rank, TrumpColor), Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    valid_color(TrumpColor), !,
    Score is 200 + Rank * 10.
imp_forced_win_shed(card(Rank, _), _, Score) :-
    Score is 400 + Rank * 10.

% ============================================================================
% 6. Bounded Endgame Lookahead (HandSize =< 4)
% ============================================================================

endgame_card_score(Intent, Card, Ctx, Score) :-
    Ctx = imp_ctx(Hand, _, TrickHistory, _, WinningCard, _, TrumpColor, Bids, Tricks, RemainingOpps, AllOpps, AllSeen, RemWizards, RemTrumps, _),
    Needed is Bids - Tricks,
    endgame_wins_now(Card, WinningCard, TrumpColor, RemainingOpps, AllSeen, TrickHistory, AllOpps, RemWizards, RemTrumps, WinNow),
    NextNeeded is Needed - WinNow,
    remove_one(Card, Hand, RestHand),
    guaranteed_wins(RestHand, TrumpColor, AllSeen, TrickHistory, AllOpps, RemWizards, RemTrumps, RestGuar),
    count_atom(RestHand, jester, RestJesters),
    length(RestHand, RestLen),
    RestMax is RestLen - RestJesters,
    endgame_feasibility_bonus(NextNeeded, RestGuar, RestMax, FeasBonus),
    endgame_tactical_tiebreak(Intent, Card, Ctx, TieScore),
    endgame_hot_potato_adj(WinNow, NextNeeded, RestHand, TrumpColor, AllOpps, HotPotatoAdj),
    Score is FeasBonus + TieScore + HotPotatoAdj.

endgame_hot_potato_adj(1, 0, RestHand, TrumpColor, AllOpps, -320) :-
    RestHand \= [],
    sum_opp_needed(AllOpps, 0),
    \+ has_safe_exit_card(RestHand, TrumpColor), !.
endgame_hot_potato_adj(1, 0, RestHand, TrumpColor, AllOpps, 120) :-
    RestHand \= [],
    sum_opp_needed(AllOpps, 0),
    has_safe_exit_card(RestHand, TrumpColor), !.
endgame_hot_potato_adj(_, _, _, _, _, 0).

endgame_wins_now(Card, none, TrumpColor, RemainingOpps, AllSeen, _, _, _, _, 1) :-
    count_hungry(RemainingOpps, 0),
    opening_likely_wins_vs_passive(Card, TrumpColor, AllSeen), !.
endgame_wins_now(Card, none, TrumpColor, _, AllSeen, TrickHistory, AllOpps, RemWizards, RemTrumps, 1) :-
    card_is_guaranteed(Card, TrumpColor, AllSeen, TrickHistory, AllOpps, RemWizards, RemTrumps), !.
endgame_wins_now(_, none, _, _, _, _, _, _, _, 0) :- !.
endgame_wins_now(Card, WinningCard, TrumpColor, _, _, _, _, _, _, 1) :-
    beats(Card, WinningCard, TrumpColor), !.
endgame_wins_now(_, _, _, _, _, _, _, _, _, 0).

opening_likely_wins_vs_passive(wizard, _, _) :- !.
opening_likely_wins_vs_passive(card(_, TrumpColor), TrumpColor, _) :-
    valid_color(TrumpColor), !.
opening_likely_wins_vs_passive(card(Rank, Color), _, AllSeen) :-
    is_live_boss(card(Rank, Color), AllSeen), !.
opening_likely_wins_vs_passive(card(Rank, _), _, _) :-
    Rank >= 9.

endgame_feasibility_bonus(NextNeeded, _, _, Penalty) :-
    NextNeeded < 0, !,
    Penalty is -600 + NextNeeded * 100.
endgame_feasibility_bonus(NextNeeded, RestGuar, _, -500) :-
    RestGuar > NextNeeded, !.
endgame_feasibility_bonus(NextNeeded, _, RestMax, -500) :-
    RestMax < NextNeeded, !.
endgame_feasibility_bonus(NextNeeded, NextNeeded, _, 400) :- !.
endgame_feasibility_bonus(_, _, _, 0).

endgame_tactical_tiebreak(Intent, Card, Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, none, none, _, _, _, _, _, _, _, _, _), !,
    imp_opening_score(Intent, Card, Ctx, Score).
endgame_tactical_tiebreak(want_lose, Card, Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, WinningCard, _, TrumpColor, _, _, RemainingOpps, _, _, _, _, _),
    beats(Card, WinningCard, TrumpColor), !,
    endgame_forced_win_score(Card, Ctx, TrumpColor, RemainingOpps, Score).
endgame_tactical_tiebreak(want_lose, Card, Ctx, Score) :- !,
    imp_shed_danger_score(Card, Ctx, Score).
endgame_tactical_tiebreak(_, Card, Ctx, Score) :-
    Ctx = imp_ctx(_, _, _, _, WinningCard, _, TrumpColor, _, _, _, _, _, _, _, _),
    beats(Card, WinningCard, TrumpColor), !,
    imp_secure_win_score(Card, Ctx, Base),
    Score is Base + 500.
endgame_tactical_tiebreak(_, Card, Ctx, Score) :-
    Ctx = imp_ctx(Hand, _, _, _, _, _, TrumpColor, _, _, _, _, _, _, _, _),
    discard_want_win_score(Card, Hand, TrumpColor, Score).

endgame_forced_win_score(Card, Ctx, _, RemainingOpps, Score) :-
    count_hungry(RemainingOpps, 0), !,
    imp_forced_win_shed(Card, Ctx, Score).
endgame_forced_win_score(Card, _, TrumpColor, _, Score) :-
    play_cost(Card, TrumpColor, Cost),
    Score is 500 - Cost * 5.

remove_one(_, [], []).
remove_one(X, [X | T], T) :- !.
remove_one(X, [H | T], [H | R]) :-
    remove_one(X, T, R).
