% WIZARD CORE UTILS -> Pure ISO / tuProlog helpers (32-bit integer safe)

in_range(Low, High, Value) :-
    integer(Value),
    Value >= Low,
    Value =< High.

clamp(Min, _, Value, Min) :- Value < Min, !.
clamp(_, Max, Value, Max) :- Value > Max, !.
clamp(_, _, Value, Value).

sum_list(List, Sum) :-
    sum_list_acc(List, 0, Sum).

sum_list_acc([], Acc, Acc).
sum_list_acc([H | T], Acc, Sum) :-
    NextAcc is Acc + H,
    sum_list_acc(T, NextAcc, Sum).

max_scored([pair(Score, Item) | Rest], BestItem) :-
    max_scored_acc(Rest, Score, Item, BestItem).

max_scored_acc([], _, BestItem, BestItem).
max_scored_acc([pair(Score, Item) | Rest], BestScore, _, BestItem) :-
    Score > BestScore, !,
    max_scored_acc(Rest, Score, Item, BestItem).
max_scored_acc([_ | Rest], BestScore, CurrentItem, BestItem) :-
    max_scored_acc(Rest, BestScore, CurrentItem, BestItem).

min_scored([pair(Score, Item) | Rest], BestItem) :-
    min_scored_acc(Rest, Score, Item, BestItem).

min_scored_acc([], _, BestItem, BestItem).
min_scored_acc([pair(Score, Item) | Rest], BestScore, _, BestItem) :-
    Score < BestScore, !,
    min_scored_acc(Rest, Score, Item, BestItem).
min_scored_acc([_ | Rest], BestScore, CurrentItem, BestItem) :-
    min_scored_acc(Rest, BestScore, CurrentItem, BestItem).

% --- List & Multiset Operations ---

% remove_one(+Elem, +List, -Rest) -> fails if Elem is absent
remove_one(X, [X | T], T) :- !.
remove_one(X, [H | T], [H | R]) :-
    remove_one(X, T, R).

% remove_one_if_present(+Elem, +List, -Rest) -> removes at most one occurrence
remove_one_if_present(_, [], []) :- !.
remove_one_if_present(X, [X | T], T) :- !.
remove_one_if_present(X, [H | T], [H | R]) :-
    remove_one_if_present(X, T, R).

% multiset_diff(+Source, +ToRemove, -Result) -> exact multiset subtraction
multiset_diff(Source, [], Source) :- !.
multiset_diff(Source, [H | T], Result) :-
    remove_one_if_present(H, Source, NextSource),
    multiset_diff(NextSource, T, Result).

% count_atom(+List, +Atom, -Count)
count_atom(List, Atom, Count) :-
    count_atom_acc(List, Atom, 0, Count).

count_atom_acc([], _, Acc, Acc).
count_atom_acc([Atom | Rest], Atom, Acc, Count) :- !,
    NextAcc is Acc + 1,
    count_atom_acc(Rest, Atom, NextAcc, Count).
count_atom_acc([_ | Rest], Atom, Acc, Count) :-
    count_atom_acc(Rest, Atom, Acc, Count).

% count_color(+Cards, +Color, -Count)
count_color(Cards, Color, Count) :-
    count_color_acc(Cards, Color, 0, Count).

count_color_acc([], _, Acc, Acc).
count_color_acc([card(_, Color) | Rest], Color, Acc, Count) :- !,
    NextAcc is Acc + 1,
    count_color_acc(Rest, Color, NextAcc, Count).
count_color_acc([_ | Rest], Color, Acc, Count) :-
    count_color_acc(Rest, Color, Acc, Count).

% rotate_to_head(+List, +Target, -Rotated) -> rotates clockwise TurnOrder so Target is first
rotate_to_head(List, Target, Rotated) :-
    rotate_split(List, Target, Prefix, Suffix),
    append(Suffix, Prefix, Rotated).

rotate_split([Target | Rest], Target, [], [Target | Rest]) :- !.
rotate_split([H | T], Target, [H | Prefix], Suffix) :-
    rotate_split(T, Target, Prefix, Suffix).

% --- Deterministic 32-bit-safe PRNG (LCG: M=65536, A=25173, C=13849) ---
% Max intermediate: 25173 * 65535 + 13849 = 1,649,726,404 < 2^31 - 1

prng_next(SeedIn, SeedOut) :-
    S0 is abs(SeedIn) mod 65536,
    SeedOut is (25173 * S0 + 13849) mod 65536.

% prng_range(+SeedIn, +MaxExcl, -Val, -SeedOut) -> Val in [0, MaxExcl - 1]
prng_range(SeedIn, MaxExcl, 0, SeedOut) :-
    MaxExcl =< 1, !,
    prng_next(SeedIn, SeedOut).
prng_range(SeedIn, MaxExcl, Val, SeedOut) :-
    MaxExcl =< 32000, !,
    prng_next(SeedIn, SeedOut),
    Val is (SeedOut * MaxExcl) // 65536.
prng_range(SeedIn, MaxExcl, Val, SeedOut) :-
    prng_next(SeedIn, SeedOut),
    Val is SeedOut mod MaxExcl.

% --- Integer Softmax / Boltzmann Sampling (with 3*Temp blunder-cutoff) ---
% softmax_pick(+Pairs, +Temp, +SeedIn, -ChosenItem, -SeedOut)
% Temp =< 0 -> pure deterministic argmax.

softmax_pick(Pairs, Temp, Seed, ChosenItem, Seed) :-
    Temp =< 0, !,
    max_scored(Pairs, ChosenItem).
softmax_pick([pair(_, OnlyItem)], _, Seed, OnlyItem, Seed) :- !.
softmax_pick(Pairs, Temp, SeedIn, ChosenItem, SeedOut) :-
    max_score_val(Pairs, MaxScore),
    score_pairs_to_weights(Pairs, MaxScore, Temp, WeightedPairs, 0, TotalWeight),
    prng_range(SeedIn, TotalWeight, Roll, SeedOut),
    pick_by_weight(WeightedPairs, Roll, ChosenItem).

max_score_val([pair(S, _) | Rest], MaxS) :-
    max_score_val_acc(Rest, S, MaxS).

max_score_val_acc([], Acc, Acc).
max_score_val_acc([pair(S, _) | Rest], Acc, MaxS) :-
    S > Acc, !,
    max_score_val_acc(Rest, S, MaxS).
max_score_val_acc([_ | Rest], Acc, MaxS) :-
    max_score_val_acc(Rest, Acc, MaxS).

score_pairs_to_weights([], _, _, [], TotalW, TotalW).
score_pairs_to_weights([pair(S, Item) | Rest], MaxS, Temp, [pair(W, Item) | WRest], AccW, TotalW) :-
    Delta is MaxS - S,
    exp_weight_x1000(Delta, Temp, W),
    NextAccW is AccW + W,
    score_pairs_to_weights(Rest, MaxS, Temp, WRest, NextAccW, TotalW).

% Piecewise-linear approximation of 1000 * exp(-Delta / Temp), cutoff at 3*Temp
exp_weight_x1000(Delta, _, 1000) :- Delta =< 0, !.
exp_weight_x1000(Delta, Temp, 0) :-
    Limit is Temp * 3,
    Delta > Limit, !.
exp_weight_x1000(Delta, Temp, W) :-
    X is (Delta * 100) // Temp,
    exp_lut_x1000(X, W).

exp_lut_x1000(X, W) :- X =< 50,  !, W is 1000 - ((X * 394) // 50).
exp_lut_x1000(X, W) :- X =< 100, !, W is 606  - (((X - 50) * 238) // 50).
exp_lut_x1000(X, W) :- X =< 150, !, W is 368  - (((X - 100) * 145) // 50).
exp_lut_x1000(X, W) :- X =< 200, !, W is 223  - (((X - 150) * 88) // 50).
exp_lut_x1000(X, W) :- X =< 250, !, W is 135  - (((X - 200) * 53) // 50).
exp_lut_x1000(X, W) :-              W is 82   - (((X - 250) * 32) // 50).

pick_by_weight([pair(_, Item)], _, Item) :- !.
pick_by_weight([pair(W, Item) | _], Roll, Item) :-
    W > 0,
    Roll < W, !.
pick_by_weight([pair(W, _) | Rest], Roll, Chosen) :-
    NextRoll is Roll - W,
    pick_by_weight(Rest, NextRoll, Chosen).