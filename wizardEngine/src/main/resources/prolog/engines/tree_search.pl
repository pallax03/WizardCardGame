% WIZARD ENGINE: PIMC EXPECTIMAX (MIDGAME) & MULTI-TRICK MAX^N (ENDGAME)
% Config term:
%   search_cfg(NumWorlds, EndgameDepth, MaxNDepth, RiskMode, UseBidWeights, UseAntiDumb, SoftmaxTemp)
%
% Depends on:
%   core/utils.pl, core/domain.pl, core/rules.pl, core/belief.pl,
%   engines/bidding_ev.pl

% --- Public Entry Point ---

% tree_best_card(+PlayState, +GameCtx, +Config, +Seed, -BestCard)
tree_best_card(PlayState, GameCtx, Config, Seed, BestCard) :-
    PlayState = play_state(Hand, TablePlays, TrickHistory, TrumpCard, TrumpColor, MyBid, MyTricks, RemainingOpps, AllOpps),
    GameCtx   = game_ctx(_, _, TurnOrder, MyPid, Scores),
    Config    = search_cfg(NumWorlds, EndgameDepth, MaxNDepth, RiskMode, UseBidWeights, UseAntiDumb, SoftmaxTemp),
    trick_follow_state(TablePlays, FollowState),
    playable_for_state(Hand, FollowState, RawPlayable),
    dedup_cards(RawPlayable, Candidates),
    (Candidates = [OnlyCard] ->
        BestCard = OnlyCard
    ;
        build_belief(Hand, TablePlays, TrickHistory, TrumpCard, TrumpColor, AllOpps, Belief),
        risk_profile(GameCtx, RiskMode, RiskProfile),
        leader_opp_pid(Scores, MyPid, LeaderPid),
        sample_worlds(NumWorlds, Belief, TrumpColor, UseBidWeights, Seed, Worlds, SeedAfterSample),
        length(Hand, HandSize),
        RootCtx = root_ctx(Hand, TablePlays, TrumpColor, MyPid, MyBid, MyTricks,
                           RemainingOpps, AllOpps, TurnOrder, Belief,
                           RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
        (HandSize =< EndgameDepth ->
            Mode = endgame,
            EvalCandidates = Candidates
        ;
            Mode = midgame,
            prune_midgame_candidates(Candidates, TablePlays, TrumpColor, EvalCandidates)
        ),
        evaluate_candidates(EvalCandidates, Worlds, Mode, RootCtx, ScoredPairs),
        softmax_pick(ScoredPairs, SoftmaxTemp, SeedAfterSample, BestCard, _)
    ).

% ============================================================================
% 1. Consistent PIMC World Sampling (MRV Void-Respecting + Bid Likelihood)
% ============================================================================
% World term: world(Weight, WorldHands, RemainingDeck)
%   WorldHands = [whand(Pid, Cards), ...]

sample_worlds(0, _, _, _, Seed, [], Seed) :- !.
sample_worlds(N, Belief, TrumpColor, UseBidWeights, SeedIn, [world(Weight, WorldHands, RemDeck) | Rest], SeedOut) :-
    sample_one_world(Belief, SeedIn, WorldHands, RemDeck, SeedMid),
    (UseBidWeights == true ->
        world_likelihood_weight(WorldHands, Belief, TrumpColor, Weight)
    ;
        Weight = 100
    ),
    N1 is N - 1,
    sample_worlds(N1, Belief, TrumpColor, UseBidWeights, SeedMid, Rest, SeedOut).

sample_one_world(Belief, SeedIn, WorldHands, RemDeck, SeedOut) :-
    Belief = belief(UnseenCards, _, _, _, _, VoidMap, AllOpps),
    sort_opps_mrv(AllOpps, VoidMap, SortedOpps),
    deal_opps_consistent(SortedOpps, UnseenCards, Belief, SeedIn, WorldHands, RemDeck, SeedOut).

% Sort opponents with most void constraints first (MRV heuristic)
sort_opps_mrv(AllOpps, VoidMap, SortedOpps) :-
    tag_opps_void_count(AllOpps, VoidMap, Tagged),
    insertion_sort_desc(Tagged, SortedTagged),
    strip_tags(SortedTagged, SortedOpps).

tag_opps_void_count([], _, []).
tag_opps_void_count([Opp | Rest], VoidMap, [pair(VCnt, Opp) | TRest]) :-
    Opp = opp(Pid, _, _, _, _),
    (member(voids(Pid, Colors), VoidMap) -> length(Colors, VCnt) ; VCnt = 0),
    tag_opps_void_count(Rest, VoidMap, TRest).

insertion_sort_desc([], []).
insertion_sort_desc([X | Xs], Sorted) :-
    insertion_sort_desc(Xs, SortedTail),
    insert_desc(X, SortedTail, Sorted).

insert_desc(X, [], [X]) :- !.
insert_desc(pair(K1, V1), [pair(K2, V2) | Rest], [pair(K1, V1), pair(K2, V2) | Rest]) :-
    K1 >= K2, !.
insert_desc(X, [Y | Rest], [Y | Inserted]) :-
    insert_desc(X, Rest, Inserted).

strip_tags([], []).
strip_tags([pair(_, V) | Rest], [V | VRest]) :-
    strip_tags(Rest, VRest).

deal_opps_consistent([], Pool, _, Seed, [], Pool, Seed).
deal_opps_consistent([opp(Pid, _, _, CardsLeft, _) | Rest], Pool, Belief, SeedIn, [whand(Pid, Drawn) | HRest], FinalPool, SeedOut) :-
    draw_consistent_cards(CardsLeft, Pid, Pool, Belief, SeedIn, Drawn, NextPool, SeedMid),
    deal_opps_consistent(Rest, NextPool, Belief, SeedMid, HRest, FinalPool, SeedOut).

draw_consistent_cards(0, _, Pool, _, Seed, [], Pool, Seed) :- !.
draw_consistent_cards(N, Pid, Pool, Belief, SeedIn, [Card | RestDrawn], FinalPool, SeedOut) :-
    filter_legal_for_opp(Pool, Pid, Belief, Allowed),
    (Allowed \= [] ->
        length(Allowed, Len),
        prng_range(SeedIn, Len, Idx, SeedMid),
        nth0_elem(Idx, Allowed, Card),
        remove_one(Card, Pool, NextPool)
    ;
        % Defensive fallback if constraints ever over-constrain
        length(Pool, Len),
        prng_range(SeedIn, Len, Idx, SeedMid),
        nth0_elem(Idx, Pool, Card),
        remove_one(Card, Pool, NextPool)
    ),
    N1 is N - 1,
    draw_consistent_cards(N1, Pid, NextPool, Belief, SeedMid, RestDrawn, FinalPool, SeedOut).

filter_legal_for_opp([], _, _, []).
filter_legal_for_opp([Card | Rest], Pid, Belief, [Card | Allowed]) :-
    opp_card_allowed(Pid, Card, Belief), !,
    filter_legal_for_opp(Rest, Pid, Belief, Allowed).
filter_legal_for_opp([_ | Rest], Pid, Belief, Allowed) :-
    filter_legal_for_opp(Rest, Pid, Belief, Allowed).

opp_card_allowed(_, wizard, _) :- !.
opp_card_allowed(_, jester, _) :- !.
opp_card_allowed(Pid, card(_, Color), Belief) :-
    \+ opp_is_void(Pid, Color, Belief).

% --- Bayesian Bid-Likelihood Weighting (Soft Signal) ---
% Worlds where reliable opponents hold hands consistent with their remaining Needed
% receive higher weight (10..100). Unreliable (Dumb) opponents stay near uniform.

world_likelihood_weight(WorldHands, Belief, TrumpColor, Weight) :-
    world_likelihood_acc(WorldHands, Belief, TrumpColor, 100, Weight).

world_likelihood_acc([], _, _, Acc, Acc).
world_likelihood_acc([whand(Pid, Cards) | Rest], Belief, TrumpColor, Acc, FinalW) :-
    opp_record(Pid, Belief, opp(Pid, Bid, Tricks, CardsLeft, Rel)),
    (CardsLeft > 0, Rel >= 55 ->
        Needed0 is Bid - Tricks,
        clamp(0, CardsLeft, Needed0, Needed),
        quick_hand_power_x10(Cards, TrumpColor, PowerX10),
        TargetX10 is Needed * 10,
        DiffX10 is abs(PowerX10 - TargetX10),
        % Scale penalty by opponent reliability
        Pen is (DiffX10 * (Rel - 40)) // 22,
        RawMatch is 100 - Pen,
        clamp(25, 100, RawMatch, MatchW),
        NextAcc is (Acc * MatchW) // 100
    ;
        NextAcc = Acc
    ),
    clamp(10, 100, NextAcc, ClampedAcc),
    world_likelihood_acc(Rest, Belief, TrumpColor, ClampedAcc, FinalW).

quick_hand_power_x10([], _, 0).
quick_hand_power_x10([Card | Rest], TrumpColor, Sum) :-
    quick_card_power_x10(Card, TrumpColor, P),
    quick_hand_power_x10(Rest, TrumpColor, RestSum),
    Sum is P + RestSum.

quick_card_power_x10(wizard, _, 10) :- !.
quick_card_power_x10(jester, _, 0) :- !.
quick_card_power_x10(card(Rank, TrumpColor), TrumpColor, P) :-
    valid_color(TrumpColor), !,
    (Rank >= 10 -> P = 8 ; Rank >= 6 -> P = 5 ; P = 3).
quick_card_power_x10(card(Rank, _), _, P) :-
    (Rank >= 12 -> P = 6 ; Rank >= 10 -> P = 3 ; P = 0).

% ============================================================================
% 2. Root Candidate Evaluation & Midgame Pruning Across Sampled Worlds
% ============================================================================

prune_midgame_candidates(Candidates, _, _, Candidates) :-
    length(Candidates, Len),
    Len =< 6, !.
prune_midgame_candidates(Candidates, [], _, EvalCandidates) :- !,
    suit_extremes(Candidates, EvalCandidates).
prune_midgame_candidates(Candidates, TablePlays, TrumpColor, EvalCandidates) :-
    resolve_trick(TablePlays, TrumpColor, _, WinCard),
    partition_options(Candidates, WinCard, TrumpColor, Winners, Losers),
    suit_extremes(Winners, WinExt),
    suit_extremes(Losers, LoseExt),
    append(WinExt, LoseExt, RawExt),
    dedup_cards(RawExt, EvalCandidates).

suit_extremes(Cards, Extremes) :-
    extract_specials_unique(Cards, Specials),
    suit_extremes_colors([red, green, yellow, blue], Cards, Specials, Extremes).

extract_specials_unique([], []).
extract_specials_unique([wizard | Rest], [wizard | Out]) :- !,
    extract_specials_unique(Rest, Out).
extract_specials_unique([jester | Rest], [jester | Out]) :- !,
    extract_specials_unique(Rest, Out).
extract_specials_unique([_ | Rest], Out) :-
    extract_specials_unique(Rest, Out).

suit_extremes_colors([], _, Acc, Acc).
suit_extremes_colors([Color | RestColors], Cards, Acc, Out) :-
    suit_min_max(Cards, Color, 99, none, -1, none, MinCard, MaxCard),
    prepend_if_card(MaxCard, Acc, Acc1),
    (MinCard \== MaxCard ->
        prepend_if_card(MinCard, Acc1, Acc2)
    ;
        Acc2 = Acc1
    ),
    suit_extremes_colors(RestColors, Cards, Acc2, Out).

prepend_if_card(none, List, List) :- !.
prepend_if_card(Card, List, [Card | List]).

suit_min_max([], _, _, MinC, _, MaxC, MinC, MaxC).
suit_min_max([card(R, Color) | Rest], Color, CurMinR, CurMinC, CurMaxR, CurMaxC, MinC, MaxC) :- !,
    (R < CurMinR -> NextMinR = R, NextMinC = card(R, Color) ; NextMinR = CurMinR, NextMinC = CurMinC),
    (R > CurMaxR -> NextMaxR = R, NextMaxC = card(R, Color) ; NextMaxR = CurMaxR, NextMaxC = CurMaxC),
    suit_min_max(Rest, Color, NextMinR, NextMinC, NextMaxR, NextMaxC, MinC, MaxC).
suit_min_max([_ | Rest], Color, CurMinR, CurMinC, CurMaxR, CurMaxC, MinC, MaxC) :-
    suit_min_max(Rest, Color, CurMinR, CurMinC, CurMaxR, CurMaxC, MinC, MaxC).

evaluate_candidates([], _, _, _, []).
evaluate_candidates([Card | Rest], Worlds, Mode, RootCtx, [pair(AvgScore, Card) | SRest]) :-
    eval_card_across_worlds(Worlds, Card, Mode, RootCtx, 0, 0, SumWeighted, SumWeights),
    (SumWeights > 0 ->
        AvgScore is SumWeighted // SumWeights
    ;
        AvgScore = 0
    ),
    evaluate_candidates(Rest, Worlds, Mode, RootCtx, SRest).

eval_card_across_worlds([], _, _, _, SumW, SumWt, SumW, SumWt).
eval_card_across_worlds([World | Rest], Card, Mode, RootCtx, AccVal, AccWt, TotalVal, TotalWt) :-
    World = world(Weight, _, _),
    (Mode == endgame ->
        eval_endgame_root_world(Card, World, RootCtx, Val)
    ;
        eval_midgame_root_world(Card, World, RootCtx, Val)
    ),
    NextVal is AccVal + Val * Weight,
    NextWt  is AccWt + Weight,
    eval_card_across_worlds(Rest, Card, Mode, RootCtx, NextVal, NextWt, TotalVal, TotalWt).

% ============================================================================
% 3. REGIME A: Endgame Recursive Multi-Trick Tree Search (with Max^n)
% ============================================================================
% State term inside endgame recursion:
%   eg_state(Hands, TrickMap, BidMap, RelMap, TurnOrder, TrumpColor,
%            MyPid, RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb)
%   Hands    = [whand(Pid, Cards), ...] (includes MyPid!)
%   TrickMap = [tr(Pid, Tricks), ...]
%   BidMap   = [bd(Pid, Bid), ...]
%   RelMap   = [rl(Pid, Rel), ...]

eval_endgame_root_world(MyCard, world(_, OppHands, _), RootCtx, Score) :-
    RootCtx = root_ctx(MyHand, TablePlays, TrumpColor, MyPid, MyBid, MyTricks,
                       RemainingOpps, AllOpps, TurnOrder, _,
                       RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
    remove_one(MyCard, MyHand, MyRest),
    Hands0 = [whand(MyPid, MyRest) | OppHands],
    build_eg_maps(MyPid, MyBid, MyTricks, AllOpps, BidMap, TrickMap, RelMap),
    EG = eg_state(Hands0, TrickMap, BidMap, RelMap, TurnOrder, TrumpColor,
                  MyPid, RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
    append(TablePlays, [play(MyPid, MyCard)], PlaysAfterMe),
    trick_follow_state(PlaysAfterMe, FollowState),
    % Complete trick 1 with Anti-Dumb mixture enabled on current trick
    finish_eg_trick(RemainingOpps, PlaysAfterMe, FollowState, true, EG, EvalVec),
    extract_player_eval(MyPid, EvalVec, Score).

build_eg_maps(MyPid, MyBid, MyTricks, AllOpps,
              [bd(MyPid, MyBid) | BRest],
              [tr(MyPid, MyTricks) | TRest],
              [rl(MyPid, 100) | RRest]) :-
    build_opp_maps(AllOpps, BRest, TRest, RRest).

build_opp_maps([], [], [], []).
build_opp_maps([opp(Pid, Bid, Tricks, _, Rel) | Rest],
               [bd(Pid, Bid) | BRest],
               [tr(Pid, Tricks) | TRest],
               [rl(Pid, Rel) | RRest]) :-
    build_opp_maps(Rest, BRest, TRest, RRest).

% --- Complete Current Trick in Endgame ---

finish_eg_trick([], FullPlays, _, _, EG, EvalVec) :- !,
    EG = eg_state(Hands, TrickMap, BidMap, RelMap, TurnOrder, TrumpColor,
                  MyPid, RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
    resolve_trick(FullPlays, TrumpColor, WinnerPid, _),
    inc_tricks(WinnerPid, TrickMap, NextTrickMap),
    NextEG = eg_state(Hands, NextTrickMap, BidMap, RelMap, TurnOrder, TrumpColor,
                      MyPid, RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
    whand_cards(MyPid, Hands, MyCards),
    length(MyCards, CardsLeft),
    (CardsLeft == 0 ->
        terminal_eval_vector(NextEG, EvalVec)
    ;
        rotate_to_head(TurnOrder, WinnerPid, NextOrder),
        finish_eg_trick(NextOrder, [], unset, false, NextEG, EvalVec)
    ).

% Decision node for US (MyPid) -> ALWAYS branch exhaustively over all distinct legal moves!
finish_eg_trick([Pid | RestOrder], Plays, FollowState, AllowNoiseSplit, EG, BestVec) :-
    EG = eg_state(Hands, _, _, _, _, _, Pid, _, _, _, _, _), !,
    whand_cards(Pid, Hands, MyCards),
    playable_for_state(MyCards, FollowState, RawPlayable),
    dedup_cards(RawPlayable, Candidates),
    eg_branch_max(Candidates, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, BestVec).

% Decision node for OPPONENT in Exact Max^n depth (CardsLeft =< MaxNDepth)
finish_eg_trick([Pid | RestOrder], Plays, FollowState, AllowNoiseSplit, EG, ResultVec) :-
    EG = eg_state(Hands, _, _, RelMap, _, TrumpColor, _, _, _, MaxNDepth, _, UseAntiDumb),
    whand_cards(Pid, Hands, OppCards),
    length(OppCards, OppLeft),
    OppLeft =< MaxNDepth, !,
    playable_for_state(OppCards, FollowState, RawPlayable),
    dedup_cards(RawPlayable, Candidates),
    (Candidates = [OnlyCard] ->
        eg_step_card(OnlyCard, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, ResultVec)
    ;
        eg_branch_max(Candidates, Pid, RestOrder, Plays, FollowState, false, EG, RationalVec),
        (UseAntiDumb == true, AllowNoiseSplit == true ->
            map_lookup(Pid, RelMap, Rel),
            maybe_mix_noisy_opp(Rel, Pid, OppCards, Candidates, Plays, TrumpColor, RestOrder, FollowState, EG, RationalVec, ResultVec)
        ;
            ResultVec = RationalVec
        )
    ).

% Decision node for OPPONENT above MaxNDepth (e.g., 3-4 cards left): fast rational + Anti-Dumb split
finish_eg_trick([Pid | RestOrder], Plays, FollowState, AllowNoiseSplit, EG, ResultVec) :-
    EG = eg_state(Hands, TrickMap, BidMap, RelMap, _, TrumpColor, _, _, _, _, _, UseAntiDumb),
    whand_cards(Pid, Hands, OppCards),
    playable_for_state(OppCards, FollowState, RawPlayable),
    dedup_cards(RawPlayable, Candidates),
    (Candidates = [OnlyCard] ->
        eg_step_card(OnlyCard, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, ResultVec)
    ;
        map_lookup(Pid, BidMap, OppBid),
        map_lookup(Pid, TrickMap, OppTricks),
        length(RestOrder, PlayersAfter),
        sim_opp_rational_card(OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, PlayersAfter, RatCard),
        eg_step_card(RatCard, Pid, RestOrder, Plays, FollowState, false, EG, RatVec),
        (UseAntiDumb == true, AllowNoiseSplit == true ->
            map_lookup(Pid, RelMap, Rel),
            maybe_mix_noisy_opp_card(Rel, RatCard, Pid, OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, RestOrder, FollowState, EG, RatVec, ResultVec)
        ;
            ResultVec = RatVec
        )
    ).

% Exact Max^n branching for player Pid
eg_branch_max([Card], Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, Vec) :- !,
    eg_step_card(Card, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, Vec).
eg_branch_max([Card | Rest], Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, BestVec) :-
    eg_step_card(Card, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, Vec1),
    extract_player_eval(Pid, Vec1, Score1),
    eg_branch_max_acc(Rest, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, Score1, Vec1, BestVec).

eg_branch_max_acc([], _, _, _, _, _, _, _, BestVec, BestVec).
eg_branch_max_acc([Card | Rest], Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, CurBestScore, CurBestVec, BestVec) :-
    eg_step_card(Card, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, Vec),
    extract_player_eval(Pid, Vec, Score),
    (Score > CurBestScore ->
        eg_branch_max_acc(Rest, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, Score, Vec, BestVec)
    ;
        eg_branch_max_acc(Rest, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, CurBestScore, CurBestVec, BestVec)
    ).

eg_step_card(Card, Pid, RestOrder, Plays, FollowState, AllowNoiseSplit, EG, EvalVec) :-
    EG = eg_state(Hands, TrickMap, BidMap, RelMap, TurnOrder, TrumpColor,
                  MyPid, RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
    remove_from_whands(Pid, Card, Hands, NextHands),
    NextEG = eg_state(NextHands, TrickMap, BidMap, RelMap, TurnOrder, TrumpColor,
                      MyPid, RiskProfile, LeaderPid, MaxNDepth, RiskMode, UseAntiDumb),
    append(Plays, [play(Pid, Card)], NextPlays),
    next_follow_state(FollowState, Card, NextFollow),
    finish_eg_trick(RestOrder, NextPlays, NextFollow, AllowNoiseSplit, NextEG, EvalVec).

% Anti-Dumb Mixture in Endgame (only triggers if Rel < 85 and noisy move differs)
maybe_mix_noisy_opp(Rel, _, _, _, _, _, _, _, _, RatVec, RatVec) :-
    Rel >= 85, !.
maybe_mix_noisy_opp(Rel, Pid, OppCards, Candidates, Plays, TrumpColor, RestOrder, FollowState, EG, RatVec, MixedVec) :-
    EG = eg_state(_, TrickMap, BidMap, _, _, _, _, _, _, _, _, _),
    map_lookup(Pid, BidMap, OppBid),
    map_lookup(Pid, TrickMap, OppTricks),
    sim_opp_noisy_card(OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, NoisyCard),
    eg_step_card(NoisyCard, Pid, RestOrder, Plays, FollowState, false, EG, NoisyVec),
    blend_eval_vectors(RatVec, NoisyVec, Rel, MixedVec).

maybe_mix_noisy_opp_card(Rel, _, _, _, _, _, _, _, _, _, _, _, RatVec, RatVec) :-
    Rel >= 85, !.
maybe_mix_noisy_opp_card(Rel, RatCard, Pid, OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, RestOrder, FollowState, EG, RatVec, MixedVec) :-
    sim_opp_noisy_card(OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, NoisyCard),
    (NoisyCard == RatCard ->
        MixedVec = RatVec
    ;
        eg_step_card(NoisyCard, Pid, RestOrder, Plays, FollowState, false, EG, NoisyVec),
        blend_eval_vectors(RatVec, NoisyVec, Rel, MixedVec)
    ).

blend_eval_vectors([], [], _, []).
blend_eval_vectors([ev(Pid, V1) | R1], [ev(Pid, V2) | R2], W1, [ev(Pid, V) | R]) :-
    W2 is 100 - W1,
    V is (V1 * W1 + V2 * W2) // 100,
    blend_eval_vectors(R1, R2, W1, R).

% --- Terminal Endgame Scoring Vector (exact Wizard round_score + adaptive sabotage) ---

terminal_eval_vector(EG, EvalVec) :-
    EG = eg_state(_, TrickMap, BidMap, _, _, _, MyPid, RiskProfile, LeaderPid, _, RiskMode, _),
    (LeaderPid \== none, RiskMode == adaptive ->
        map_lookup(LeaderPid, BidMap, LBid),
        map_lookup(LeaderPid, TrickMap, LTricks),
        round_score(LBid, LTricks, LeaderPts)
    ;
        LeaderPts = 0
    ),
    build_eval_vec(BidMap, TrickMap, MyPid, RiskProfile, RiskMode, LeaderPts, EvalVec).

build_eval_vec([], _, _, _, _, _, []).
build_eval_vec([bd(Pid, Bid) | BRest], TrickMap, MyPid, RiskProfile, RiskMode, LeaderPts, [ev(Pid, Val) | VRest]) :-
    map_lookup(Pid, TrickMap, Tricks),
    round_score(Bid, Tricks, Pts),
    (Pid == MyPid ->
        apply_risk_utility_x10(Pts, Bid, RiskProfile, MyUtilX10),
        % In adaptive mode, sabotaging the table leader adds strategic value
        (RiskMode == adaptive ->
            SabotageBonus is -(LeaderPts * 18) // 10
        ;
            SabotageBonus = 0
        ),
        Val is MyUtilX10 * 10 + SabotageBonus
    ;
        % Opponents maximize their own official score (scaled to centi-points)
        Val is Pts * 100
    ),
    build_eval_vec(BRest, TrickMap, MyPid, RiskProfile, RiskMode, LeaderPts, VRest).

% ============================================================================
% 4. REGIME B: Midgame 1-Trick Expectimax + Residual Probabilistic Hand EV
% ============================================================================

eval_midgame_root_world(MyCard, world(_, OppHands, RemDeck), RootCtx, Score) :-
    RootCtx = root_ctx(MyHand, TablePlays, TrumpColor, MyPid, MyBid, MyTricks,
                       RemainingOpps, AllOpps, _, _,
                       RiskProfile, LeaderPid, _, RiskMode, UseAntiDumb),
    remove_one(MyCard, MyHand, RestHand),
    append(TablePlays, [play(MyPid, MyCard)], PlaysAfterMe),
    trick_follow_state(PlaysAfterMe, FollowState),
    % Build remaining unseen cards pool (opponent hands + undealt stock)
    midgame_finish_trick(RemainingOpps, PlaysAfterMe, FollowState, OppHands, RemDeck,
                         RestHand, MyCard, MyPid, MyBid, MyTricks, TrumpColor,
                         AllOpps, RiskProfile, LeaderPid, RiskMode, UseAntiDumb, true, Score).

midgame_finish_trick([], FullPlays, _, OppHands, RemDeck,
                     RestHand, _, MyPid, MyBid, MyTricks, TrumpColor,
                     AllOpps, RiskProfile, LeaderPid, RiskMode, _, _, Score) :- !,
    resolve_trick(FullPlays, TrumpColor, WinnerPid, _),
    (WinnerPid == MyPid ->
        NextTricks is MyTricks + 1,
        NextLeadIsMe = true
    ;
        NextTricks = MyTricks,
        NextLeadIsMe = false
    ),
    collect_remaining_unseen(OppHands, RemDeck, UpdatedUnseen),
    eval_midgame_residual(RestHand, NextTricks, MyBid, NextLeadIsMe, TrumpColor,
                          UpdatedUnseen, AllOpps, WinnerPid, RiskProfile, LeaderPid, RiskMode, Score).

midgame_finish_trick([Pid | RestOpps], Plays, FollowState, OppHands, RemDeck,
                     RestHand, MyCard, MyPid, MyBid, MyTricks, TrumpColor,
                     AllOpps, RiskProfile, LeaderPid, RiskMode, UseAntiDumb, AllowNoise, Score) :-
    whand_cards(Pid, OppHands, OppCards),
    playable_for_state(OppCards, FollowState, RawPlayable),
    dedup_cards(RawPlayable, Candidates),
    opp_from_list(Pid, AllOpps, opp(Pid, OppBid, OppTricks, _, Rel)),
    length(RestOpps, PlayersAfter),
    sim_opp_rational_card(OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, PlayersAfter, RatCard),
    remove_from_whands(Pid, RatCard, OppHands, OppHandsRat),
    append(Plays, [play(Pid, RatCard)], PlaysRat),
    next_follow_state(FollowState, RatCard, FollowRat),
    midgame_finish_trick(RestOpps, PlaysRat, FollowRat, OppHandsRat, RemDeck,
                         RestHand, MyCard, MyPid, MyBid, MyTricks, TrumpColor,
                         AllOpps, RiskProfile, LeaderPid, RiskMode, UseAntiDumb, false, RatScore),
    (UseAntiDumb == true, AllowNoise == true, Rel < 85 ->
        sim_opp_noisy_card(OppCards, Candidates, Plays, TrumpColor, OppBid, OppTricks, NoisyCard),
        (NoisyCard == RatCard ->
            Score = RatScore
        ;
            remove_from_whands(Pid, NoisyCard, OppHands, OppHandsNoisy),
            append(Plays, [play(Pid, NoisyCard)], PlaysNoisy),
            next_follow_state(FollowState, NoisyCard, FollowNoisy),
            midgame_finish_trick(RestOpps, PlaysNoisy, FollowNoisy, OppHandsNoisy, RemDeck,
                                 RestHand, MyCard, MyPid, MyBid, MyTricks, TrumpColor,
                                 AllOpps, RiskProfile, LeaderPid, RiskMode, UseAntiDumb, false, NoisyScore),
            NoiseW is 100 - Rel,
            Score is (RatScore * Rel + NoisyScore * NoiseW) // 100
        )
    ;
        Score = RatScore
    ).

% --- Residual Post-Trick State Evaluation (in centi-points) ---
% Computes exact probability distribution P(T_rest = k) over remaining hand
% using real updated unseen cards + jester control + wizard/jester option value.

eval_midgame_residual(RestHand, NextTricks, MyBid, NextLeadIsMe, TrumpColor,
                      UpdatedUnseen, AllOpps, WinnerPid, RiskProfile, LeaderPid, RiskMode, TotalScore) :-
    length(RestHand, RestLen),
    length(AllOpps, NumOpps),
    NumPlayers is NumOpps + 1,
    count_atom(UpdatedUnseen, wizard, RemWizards),
    unseen_suit_counts(UpdatedUnseen, SuitCounts),
    suit_count_for(TrumpColor, SuitCounts, RemTrumps),
    count_atom(RestHand, jester, RestJesters),
    count_atom(RestHand, wizard, RestWizards),
    unseen_suit_counts(RestHand, HandSuitCounts),
    suit_count_for(TrumpColor, HandSuitCounts, MyTrumps),
    % Remaining table pressure (are opponents still hungry or already satisfied?)
    opp_pressure_shift(AllOpps, RestLen, OppPressure),
    midgame_card_probs(RestHand, HandSuitCounts, TrumpColor, UpdatedUnseen, RemWizards, RemTrumps,
                       RestLen, NumPlayers, NextLeadIsMe, MyTrumps, OppPressure, Probs),
    convolve_probs(Probs, [10000], RawDist),
    NextNeeded0 is MyBid - NextTricks,
    clamp(0, RestLen, NextNeeded0, ClampedNeeded),
    apply_jester_control(RawDist, ClampedNeeded, RestJesters, RestLen, ControlledDist),
    residual_expected_utility(ControlledDist, 0, MyBid, NextTricks, RiskProfile, 0, SumScaled),
    BaseEV is SumScaled // 1000,
    % Option value: retaining flexible control cards (wizards & jesters) & tempo
    option_value_bonus(RestWizards, RestJesters, NextNeeded0, RestLen, NextLeadIsMe, OptBonus),
    % Leader sabotage bonus if leader won a trick they did NOT want (or penalty if they wanted it)
    midgame_leader_adj(RiskMode, WinnerPid, LeaderPid, AllOpps, LeaderAdj),
    TotalScore is BaseEV + OptBonus + LeaderAdj.

residual_expected_utility([], _, _, _, _, Acc, Acc).
residual_expected_utility([Pk | Rest], K, MyBid, NextTricks, RiskProfile, Acc, Total) :-
    FinalTricks is NextTricks + K,
    round_score(MyBid, FinalTricks, Pts),
    apply_risk_utility_x10(Pts, MyBid, RiskProfile, UtilX10),
    NextAcc is Acc + Pk * UtilX10,
    K1 is K + 1,
    residual_expected_utility(Rest, K1, MyBid, NextTricks, RiskProfile, NextAcc, Total).

% Option Value (centi-points): captures dynamic reactive flexibility across future tricks
option_value_bonus(RestWizards, RestJesters, NextNeeded, RestLen, NextLeadIsMe, Bonus) :-
    % Wizards are worth extra flexibility while we still need tricks AND have uncertain cards left
    (NextNeeded > 0, NextNeeded < RestLen ->
        WizBonus is RestWizards * 145
    ; NextNeeded =< 0 ->
        % Holding a wizard when we already hit our bid is a LIABILITY (unless we have non-wizard exits)
        WizBonus is -(RestWizards * 160)
    ;
        WizBonus = 0
    ),
    % Jesters protect against overtricks when we don't need to win every remaining trick
    (RestLen >= 2, NextNeeded =< 0 ->
        JestBonus is RestJesters * 190
    ; RestLen >= 2, NextNeeded < RestLen ->
        JestBonus is RestJesters * 115
    ;
        JestBonus = 0
    ),
    % Tempo control: leading is helpful when we want wins, slightly risky when we want to lose
    (NextLeadIsMe == true, NextNeeded > 0 ->
        LeadBonus = 35
    ; NextLeadIsMe == true, NextNeeded =< 0 ->
        LeadBonus = -30
    ;
        LeadBonus = 0
    ),
    Bonus is WizBonus + JestBonus + LeadBonus.

midgame_leader_adj(adaptive, WinnerPid, LeaderPid, AllOpps, Adj) :-
    WinnerPid == LeaderPid,
    LeaderPid \== none, !,
    opp_from_list(LeaderPid, AllOpps, opp(LeaderPid, LBid, LTricks, _, _)),
    (LBid > LTricks -> Adj = -75 ; Adj = 95).
midgame_leader_adj(_, _, _, _, 0).

opp_pressure_shift(AllOpps, RestLen, Shift) :-
    sum_opps_needed(AllOpps, TotalOppNeeded),
    length(AllOpps, NumOpps),
    ExpectedOppNeeded is (RestLen * NumOpps) // (NumOpps + 1),
    % Positive shift -> opponents want fewer tricks -> forced-win risk increases
    Delta is ExpectedOppNeeded - TotalOppNeeded,
    Raw is Delta * 5,
    clamp(-12, 14, Raw, Shift).

sum_opps_needed([], 0).
sum_opps_needed([opp(_, Bid, Tricks, _, _) | Rest], Sum) :-
    N0 is Bid - Tricks,
    (N0 > 0 -> N = N0 ; N = 0),
    sum_opps_needed(Rest, RestSum),
    Sum is N + RestSum.

% --- Midgame Residual Per-Card Probabilities (using real UpdatedUnseen) ---

midgame_card_probs([], _, _, _, _, _, _, _, _, _, _, []).
midgame_card_probs([Card | Rest], HandSuitCounts, TrumpColor, Unseen, RemW, RemT, RestLen, NumP, LeadMe, MyTrumps, Press, [P | PRest]) :-
    midgame_single_prob(Card, HandSuitCounts, TrumpColor, Unseen, RemW, RemT, RestLen, NumP, LeadMe, MyTrumps, Press, P),
    midgame_card_probs(Rest, HandSuitCounts, TrumpColor, Unseen, RemW, RemT, RestLen, NumP, LeadMe, MyTrumps, Press, PRest).

midgame_single_prob(jester, _, _, _, _, _, _, _, _, _, _, 0) :- !.
midgame_single_prob(wizard, _, _, _, RemW, _, _, _, LeadMe, _, _, P) :- !,
    (LeadMe == true -> P = 100
    ; RemW == 0     -> P = 100
    ;                  P is 98 - RemW * 2).

% Trump card
midgame_single_prob(card(Rank, TrumpColor), _, TrumpColor, Unseen, RemW, RemT, RestLen, _, _, MyTrumps, Press, P) :-
    valid_color(TrumpColor), !,
    count_higher_in_list(Unseen, Rank, TrumpColor, HigherUnseen),
    (HigherUnseen == 0 ->
        Base = 96
    ; HigherUnseen == 1 ->
        (RestLen =< 4 -> Base = 84 ; Base = 78)
    ; HigherUnseen == 2 ->
        Base = 66
    ;
        RawB is 60 - HigherUnseen * 6,
        clamp(14, 58, RawB, Base)
    ),
    (RemT == 0 -> RuffEdge = 15 ; RuffEdge = 0),
    (MyTrumps >= 2 -> LenEdge = 6 ; LenEdge = 0),
    WizPen is RemW * 2,
    Raw is Base + RuffEdge + LenEdge + (Press // 2) - WizPen,
    clamp(6, 98, Raw, P).

% Non-trump card (with trump color active)
midgame_single_prob(card(Rank, Color), HandSuitCounts, TrumpColor, Unseen, RemW, RemT, RestLen, NumP, LeadMe, _, Press, P) :-
    valid_color(TrumpColor), !,
    count_higher_in_list(Unseen, Rank, Color, HigherUnseen),
    suit_count_for(Color, HandSuitCounts, SuitLen),
    (HigherUnseen == 0 ->
        (RemT == 0 -> Base = 94
        ; SuitLen =< 2 -> Base = 74
        ; Base = 58)
    ; HigherUnseen == 1 ->
        (SuitLen == 1 -> Base = 22 ; Base = 46)
    ; HigherUnseen == 2 ->
        (SuitLen >= 2 -> Base = 22 ; Base = 10)
    ;
        Base = 4
    ),
    (LeadMe == true, HigherUnseen =< 1 -> LeadAdj = 8 ; LeadAdj = 0),
    (NumP == 3 -> PAdj = 10 ; NumP >= 5 -> PAdj = -8 ; PAdj = 0),
    (RemW > 0, HigherUnseen == 0 -> WizPen = RemW ; WizPen = 0),
    Raw is Base + LeadAdj + PAdj + (Press // 2) - WizPen,
    clamp(0, 96, Raw, P).

% No-trump round
midgame_single_prob(card(Rank, Color), HandSuitCounts, none, Unseen, RemW, _, _, NumP, LeadMe, _, Press, P) :-
    count_higher_in_list(Unseen, Rank, Color, HigherUnseen),
    suit_count_for(Color, HandSuitCounts, SuitLen),
    (HigherUnseen == 0 -> Base = 94
    ; HigherUnseen == 1 -> (SuitLen == 1 -> Base = 36 ; Base = 68)
    ; HigherUnseen == 2 -> (SuitLen >= 2 -> Base = 38 ; Base = 14)
    ; Base = 5),
    (LeadMe == true, HigherUnseen =< 1 -> LeadAdj = 8 ; LeadAdj = 0),
    (NumP == 3 -> PAdj = 10 ; NumP >= 5 -> PAdj = -8 ; PAdj = 0),
    Raw is Base + LeadAdj + PAdj + (Press // 2) - RemW,
    clamp(0, 96, Raw, P).

count_higher_in_list(Cards, Rank, Color, Count) :-
    count_higher_acc(Cards, Rank, Color, 0, Count).

count_higher_acc([], _, _, Acc, Acc).
count_higher_acc([card(R, Color) | Rest], Rank, Color, Acc, Count) :-
    R > Rank, !,
    Acc1 is Acc + 1,
    count_higher_acc(Rest, Rank, Color, Acc1, Count).
count_higher_acc([_ | Rest], Rank, Color, Acc, Count) :-
    count_higher_acc(Rest, Rank, Color, Acc, Count).

% ============================================================================
% 5. Opponent Policy Models (Rational vs Noisy/Dumb for Anti-Dumb Tree Splits)
% ============================================================================

% --- Rational Opponent Policy (inside sampled world) ---

sim_opp_rational_card(_, [OnlyCard], _, _, _, _, _, OnlyCard) :- !.
sim_opp_rational_card(OppHand, Candidates, [], TrumpColor, Bid, Tricks, _, BestCard) :- !,
    % Opponent is LEADING
    Needed is Bid - Tricks,
    length(OppHand, HandLen),
    best_opp_lead(Candidates, Needed, HandLen, TrumpColor, BestCard).
sim_opp_rational_card(_, Candidates, TablePlays, TrumpColor, Bid, Tricks, PlayersAfter, BestCard) :-
    % Opponent is FOLLOWING
    resolve_trick(TablePlays, TrumpColor, _, WinCard),
    partition_options(Candidates, WinCard, TrumpColor, Winners, Losers),
    Needed is Bid - Tricks,
    opp_follow_pick(Needed, PlayersAfter, Candidates, Winners, Losers, TrumpColor, BestCard).

% Rational leading scores
opp_lead_score(wizard, Needed, HandLen, _, 900) :- Needed >= HandLen, !.
opp_lead_score(wizard, Needed, _, _, 260) :- Needed > 0, !.
opp_lead_score(wizard, _, _, _, -200) :- !.
opp_lead_score(jester, Needed, _, _, 5) :- Needed > 0, !.
opp_lead_score(jester, _, _, _, 260) :- !.
opp_lead_score(card(Rank, TrumpColor), Needed, _, TrumpColor, S) :-
    valid_color(TrumpColor), !,
    (Needed > 0 -> S is 300 + Rank * 12 ; S is 90 - Rank * 8).
opp_lead_score(card(Rank, _), Needed, _, _, S) :-
    (Needed > 0 -> S is 180 + Rank * 18 ; S is 420 - Rank * 22).

% Rational following selection
opp_follow_pick(Needed, 0, _, Winners, _, TrumpColor, BestCard) :-
    Needed > 0, Winners \= [], !,
    opp_cheapest(Winners, TrumpColor, BestCard).
opp_follow_pick(Needed, _, _, Winners, _, TrumpColor, BestCard) :-
    Needed > 0, Winners \= [], !,
    % Early seat wanting win: secure win without wasting wizard if high trump/suit boss available
    best_opp_secure_win(Winners, TrumpColor, BestCard).
opp_follow_pick(Needed, _, Candidates, [], _, TrumpColor, BestCard) :-
    Needed > 0, !,
    % Cannot win: discard low non-jester junk first (protect jester!)
    best_opp_discard_win(Candidates, TrumpColor, BestCard).
opp_follow_pick(_, _, _, _, Losers, TrumpColor, BestCard) :-
    Losers \= [], !,
    % Want to lose: shed most dangerous loser (never waste jester if other loser exists)
    best_opp_shed(Losers, TrumpColor, BestCard).
opp_follow_pick(_, _, Candidates, _, [], TrumpColor, BestCard) :-
    % Forced to win when wanting to lose -> cheapest card
    opp_cheapest(Candidates, TrumpColor, BestCard).

opp_secure_win_score(wizard, _, 320) :- !.
opp_secure_win_score(card(Rank, TrumpColor), TrumpColor, S) :-
    valid_color(TrumpColor), !,
    S is 360 + Rank * 6.
opp_secure_win_score(card(Rank, _), _, S) :-
    S is 220 + Rank * 15.

opp_discard_win_score(wizard, _, -100) :- !.
opp_discard_win_score(jester, _, 80) :- !.
opp_discard_win_score(card(Rank, TrumpColor), TrumpColor, S) :-
    valid_color(TrumpColor), !,
    S is 120 - Rank * 8.
opp_discard_win_score(card(Rank, _), _, S) :-
    S is 400 - Rank * 20.

opp_shed_score(wizard, _, 1000) :- !.
opp_shed_score(jester, _, 0) :- !.
opp_shed_score(card(Rank, TrumpColor), TrumpColor, S) :-
    valid_color(TrumpColor), !,
    S is 450 + Rank * 18.
opp_shed_score(card(Rank, _), _, S) :-
    S is 150 + Rank * 18.

opp_cheapest([C | Rest], TrumpColor, BestCard) :-
    opp_card_cost(C, TrumpColor, Cst),
    opp_cheapest_acc(Rest, TrumpColor, Cst, C, BestCard).

opp_cheapest_acc([], _, _, BestCard, BestCard).
opp_cheapest_acc([C | Rest], TrumpColor, BestCst, _, BestCard) :-
    opp_card_cost(C, TrumpColor, Cst),
    Cst < BestCst, !,
    opp_cheapest_acc(Rest, TrumpColor, Cst, C, BestCard).
opp_cheapest_acc([_ | Rest], TrumpColor, BestCst, CurBest, BestCard) :-
    opp_cheapest_acc(Rest, TrumpColor, BestCst, CurBest, BestCard).

opp_costliest([C | Rest], TrumpColor, BestCard) :-
    opp_card_cost(C, TrumpColor, Cst),
    opp_costliest_acc(Rest, TrumpColor, Cst, C, BestCard).

opp_costliest_acc([], _, _, BestCard, BestCard).
opp_costliest_acc([C | Rest], TrumpColor, BestCst, _, BestCard) :-
    opp_card_cost(C, TrumpColor, Cst),
    Cst > BestCst, !,
    opp_costliest_acc(Rest, TrumpColor, Cst, C, BestCard).
opp_costliest_acc([_ | Rest], TrumpColor, BestCst, CurBest, BestCard) :-
    opp_costliest_acc(Rest, TrumpColor, BestCst, CurBest, BestCard).

best_opp_lead([C | Rest], Needed, HandLen, TrumpColor, BestCard) :-
    opp_lead_score(C, Needed, HandLen, TrumpColor, S),
    best_opp_lead_acc(Rest, Needed, HandLen, TrumpColor, S, C, BestCard).

best_opp_lead_acc([], _, _, _, _, BestCard, BestCard).
best_opp_lead_acc([C | Rest], Needed, HandLen, TrumpColor, BestS, _, BestCard) :-
    opp_lead_score(C, Needed, HandLen, TrumpColor, S),
    S > BestS, !,
    best_opp_lead_acc(Rest, Needed, HandLen, TrumpColor, S, C, BestCard).
best_opp_lead_acc([_ | Rest], Needed, HandLen, TrumpColor, BestS, CurBest, BestCard) :-
    best_opp_lead_acc(Rest, Needed, HandLen, TrumpColor, BestS, CurBest, BestCard).

best_opp_secure_win([C | Rest], TrumpColor, BestCard) :-
    opp_secure_win_score(C, TrumpColor, S),
    best_opp_secure_win_acc(Rest, TrumpColor, S, C, BestCard).

best_opp_secure_win_acc([], _, _, BestCard, BestCard).
best_opp_secure_win_acc([C | Rest], TrumpColor, BestS, _, BestCard) :-
    opp_secure_win_score(C, TrumpColor, S),
    S > BestS, !,
    best_opp_secure_win_acc(Rest, TrumpColor, S, C, BestCard).
best_opp_secure_win_acc([_ | Rest], TrumpColor, BestS, CurBest, BestCard) :-
    best_opp_secure_win_acc(Rest, TrumpColor, BestS, CurBest, BestCard).

best_opp_discard_win([C | Rest], TrumpColor, BestCard) :-
    opp_discard_win_score(C, TrumpColor, S),
    best_opp_discard_win_acc(Rest, TrumpColor, S, C, BestCard).

best_opp_discard_win_acc([], _, _, BestCard, BestCard).
best_opp_discard_win_acc([C | Rest], TrumpColor, BestS, _, BestCard) :-
    opp_discard_win_score(C, TrumpColor, S),
    S > BestS, !,
    best_opp_discard_win_acc(Rest, TrumpColor, S, C, BestCard).
best_opp_discard_win_acc([_ | Rest], TrumpColor, BestS, CurBest, BestCard) :-
    best_opp_discard_win_acc(Rest, TrumpColor, BestS, CurBest, BestCard).

best_opp_shed([C | Rest], TrumpColor, BestCard) :-
    opp_shed_score(C, TrumpColor, S),
    best_opp_shed_acc(Rest, TrumpColor, S, C, BestCard).

best_opp_shed_acc([], _, _, BestCard, BestCard).
best_opp_shed_acc([C | Rest], TrumpColor, BestS, _, BestCard) :-
    opp_shed_score(C, TrumpColor, S),
    S > BestS, !,
    best_opp_shed_acc(Rest, TrumpColor, S, C, BestCard).
best_opp_shed_acc([_ | Rest], TrumpColor, BestS, CurBest, BestCard) :-
    best_opp_shed_acc(Rest, TrumpColor, BestS, CurBest, BestCard).

opp_card_cost(jester, _, 0) :- !.
opp_card_cost(wizard, _, 100) :- !.
opp_card_cost(card(Rank, TrumpColor), TrumpColor, C) :-
    valid_color(TrumpColor), !,
    C is Rank + 13.
opp_card_cost(card(Rank, _), _, Rank).

% --- Noisy / Dumb Opponent Policy (models erratic plays & premature wizards/over-ruffs) ---

sim_opp_noisy_card(_, [OnlyCard], _, _, _, _, OnlyCard) :- !.
sim_opp_noisy_card(_, Candidates, [], TrumpColor, Bid, Tricks, BestCard) :- !,
    Needed is Bid - Tricks,
    noisy_lead_pick(Needed, Candidates, TrumpColor, BestCard).
sim_opp_noisy_card(_, Candidates, TablePlays, TrumpColor, Bid, Tricks, BestCard) :-
    resolve_trick(TablePlays, TrumpColor, _, WinCard),
    partition_options(Candidates, WinCard, TrumpColor, Winners, Losers),
    Needed is Bid - Tricks,
    noisy_follow_pick(Needed, Candidates, Winners, Losers, TrumpColor, BestCard).

% Split into helper clauses: inline if-then-else chains blow up tuProlog's ANTLR parser.
% Classic Dumb/naive habit: fire wizard immediately!
noisy_lead_pick(Needed, Candidates, _, BestCard) :-
    Needed > 0, member(wizard, Candidates), !,
    BestCard = wizard.
% Erratic lead when satisfied: may lead a risky medium card instead of safest low
noisy_lead_pick(Needed, Candidates, TrumpColor, BestCard) :-
    Needed =< 0, !,
    best_noisy_lose_lead(Candidates, TrumpColor, BestCard).
noisy_lead_pick(_, Candidates, TrumpColor, BestCard) :-
    best_noisy_win_lead(Candidates, TrumpColor, BestCard).

% Noisy win: either burns wizard or plays highest winner unnecessarily
noisy_follow_pick(Needed, _, Winners, _, _, BestCard) :-
    Needed > 0, member(wizard, Winners), !,
    BestCard = wizard.
noisy_follow_pick(Needed, _, Winners, _, TrumpColor, BestCard) :-
    Needed > 0, Winners \= [], !,
    opp_costliest(Winners, TrumpColor, BestCard).
% Noisy lose: dumps jester or lowest card instead of shedding danger
noisy_follow_pick(Needed, _, _, Losers, TrumpColor, BestCard) :-
    Needed =< 0, Losers \= [], !,
    opp_cheapest(Losers, TrumpColor, BestCard).
noisy_follow_pick(_, Candidates, _, _, TrumpColor, BestCard) :-
    opp_cheapest(Candidates, TrumpColor, BestCard).

noisy_lose_lead_score(wizard, _, -50) :- !.
noisy_lose_lead_score(jester, _, 50) :- !.
noisy_lose_lead_score(card(Rank, TrumpColor), TrumpColor, S) :-
    valid_color(TrumpColor), !,
    S is 120 - abs(Rank - 6) * 10.
noisy_lose_lead_score(card(Rank, _), _, S) :-
    S is 200 - abs(Rank - 8) * 15.

noisy_win_lead_score(wizard, _, 500) :- !.
noisy_win_lead_score(jester, _, 0) :- !.
noisy_win_lead_score(card(Rank, TrumpColor), TrumpColor, S) :-
    valid_color(TrumpColor), !,
    S is 250 + Rank * 10.
noisy_win_lead_score(card(Rank, _), _, S) :-
    S is 100 + Rank * 12.

best_noisy_lose_lead([C | Rest], TrumpColor, BestCard) :-
    noisy_lose_lead_score(C, TrumpColor, S),
    best_noisy_lose_lead_acc(Rest, TrumpColor, S, C, BestCard).

best_noisy_lose_lead_acc([], _, _, BestCard, BestCard).
best_noisy_lose_lead_acc([C | Rest], TrumpColor, BestS, _, BestCard) :-
    noisy_lose_lead_score(C, TrumpColor, S),
    S > BestS, !,
    best_noisy_lose_lead_acc(Rest, TrumpColor, S, C, BestCard).
best_noisy_lose_lead_acc([_ | Rest], TrumpColor, BestS, CurBest, BestCard) :-
    best_noisy_lose_lead_acc(Rest, TrumpColor, BestS, CurBest, BestCard).

best_noisy_win_lead([C | Rest], TrumpColor, BestCard) :-
    noisy_win_lead_score(C, TrumpColor, S),
    best_noisy_win_lead_acc(Rest, TrumpColor, S, C, BestCard).

best_noisy_win_lead_acc([], _, _, BestCard, BestCard).
best_noisy_win_lead_acc([C | Rest], TrumpColor, BestS, _, BestCard) :-
    noisy_win_lead_score(C, TrumpColor, S),
    S > BestS, !,
    best_noisy_win_lead_acc(Rest, TrumpColor, S, C, BestCard).
best_noisy_win_lead_acc([_ | Rest], TrumpColor, BestS, CurBest, BestCard) :-
    best_noisy_win_lead_acc(Rest, TrumpColor, BestS, CurBest, BestCard).

% ============================================================================
% 6. Pure Structural Helpers
% ============================================================================

dedup_cards(Cards, Unique) :-
    dedup_cards_acc(Cards, [], UniqueRev),
    reverse_list(UniqueRev, Unique).

dedup_cards_acc([], Acc, Acc).
dedup_cards_acc([H | T], Acc, Out) :-
    member(H, Acc), !,
    dedup_cards_acc(T, Acc, Out).
dedup_cards_acc([H | T], Acc, Out) :-
    dedup_cards_acc(T, [H | Acc], Out).

reverse_list(List, Rev) :-
    reverse_acc(List, [], Rev).

reverse_acc([], Acc, Acc).
reverse_acc([H | T], Acc, Rev) :-
    reverse_acc(T, [H | Acc], Rev).

nth0_elem(0, [H | _], H) :- !.
nth0_elem(N, [_ | T], Elem) :-
    N1 is N - 1,
    nth0_elem(N1, T, Elem).

whand_cards(Pid, [whand(Pid, Cards) | _], Cards) :- !.
whand_cards(Pid, [_ | Rest], Cards) :-
    whand_cards(Pid, Rest, Cards).

remove_from_whands(Pid, Card, [whand(Pid, Cards) | Rest], [whand(Pid, RestCards) | Rest]) :- !,
    remove_one(Card, Cards, RestCards).
remove_from_whands(Pid, Card, [H | Rest], [H | NextRest]) :-
    remove_from_whands(Pid, Card, Rest, NextRest).

inc_tricks(Pid, [tr(Pid, T) | Rest], [tr(Pid, T1) | Rest]) :- !,
    T1 is T + 1.
inc_tricks(Pid, [H | Rest], [H | NextRest]) :-
    inc_tricks(Pid, Rest, NextRest).

map_lookup(Pid, [bd(Pid, Val) | _], Val) :- !.
map_lookup(Pid, [tr(Pid, Val) | _], Val) :- !.
map_lookup(Pid, [rl(Pid, Val) | _], Val) :- !.
map_lookup(Pid, [_ | Rest], Val) :-
    map_lookup(Pid, Rest, Val).

extract_player_eval(Pid, [ev(Pid, Val) | _], Val) :- !.
extract_player_eval(Pid, [_ | Rest], Val) :-
    extract_player_eval(Pid, Rest, Val).

opp_from_list(Pid, [opp(Pid, B, T, C, R) | _], opp(Pid, B, T, C, R)) :- !.
opp_from_list(Pid, [_ | Rest], Opp) :-
    opp_from_list(Pid, Rest, Opp).

collect_remaining_unseen([], RemDeck, RemDeck).
collect_remaining_unseen([whand(_, Cards) | Rest], RemDeck, AllUnseen) :-
    collect_remaining_unseen(Rest, RemDeck, Sub),
    append(Cards, Sub, AllUnseen).

leader_opp_pid(Scores, MyPid, LeaderPid) :-
    leader_opp_acc(Scores, MyPid, none, -99999, LeaderPid).

leader_opp_acc([], _, BestPid, _, BestPid).
leader_opp_acc([score(Pid, S) | Rest], MyPid, _, BestScore, LeaderPid) :-
    Pid \== MyPid,
    S > BestScore, !,
    leader_opp_acc(Rest, MyPid, Pid, S, LeaderPid).
leader_opp_acc([_ | Rest], MyPid, BestPid, BestScore, LeaderPid) :-
    leader_opp_acc(Rest, MyPid, BestPid, BestScore, LeaderPid).