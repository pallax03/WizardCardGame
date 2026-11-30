% WIZARD ENGINE: PROBABILISTIC EV & RISK-AWARE BIDDING
% Config term: bid_cfg(RiskMode, SoftmaxTemp)
%   RiskMode    in { neutral, adaptive }
%   SoftmaxTemp >= 0 (in centi-points: 100 = 1.00 expected point; 0 = argmax)
%
% Depends on: core/utils.pl, core/domain.pl, core/rules.pl

% --- Public Engine Entry Points ---

% ev_choose_trump(+Hand, +GameCtx, +Config, +Seed, -TrumpColor)
ev_choose_trump(Hand, GameCtx, bid_cfg(RiskMode, Temp), Seed, TrumpColor) :-
    findall(
        pair(Score, Color),
        (
            valid_color(Color),
            % Simulate leading/mid-seat bidding with Color as trump
            SimBidState = bid_state(Hand, Color, wizard, 0, 0, 0, []),
            ev_all_bid_scores(SimBidState, GameCtx, RiskMode, BidPairs),
            max_score_val(BidPairs, BestEV),
            count_color(Hand, Color, Cnt),
            % Small tie-breaker favoring colors actually held in hand
            Score is BestEV + Cnt * 40
        ),
        ColorPairs
    ),
    softmax_pick(ColorPairs, Temp, Seed, TrumpColor, _).

% ev_place_bid(+BidState, +GameCtx, +Config, +Seed, -Bid)
ev_place_bid(BidState, GameCtx, bid_cfg(RiskMode, Temp), Seed, Bid) :-
    ev_all_bid_scores(BidState, GameCtx, RiskMode, BidPairs),
    softmax_pick(BidPairs, Temp, Seed, Bid, _).

% ev_adjust_bid(+BidState, +GameCtx, +RejectedBid, +Config, +Seed, -FinalBid)
ev_adjust_bid(BidState, GameCtx, RejectedBid, bid_cfg(RiskMode, Temp), Seed, FinalBid) :-
    ev_all_bid_scores(BidState, GameCtx, RiskMode, AllPairs),
    exclude_bid_pair(AllPairs, RejectedBid, LegalPairs),
    LegalPairs \= [], !,
    softmax_pick(LegalPairs, Temp, Seed, FinalBid, _).
ev_adjust_bid(_, _, RejectedBid, _, _, FinalBid) :-
    (RejectedBid =< 0 -> FinalBid = 1 ; FinalBid is RejectedBid - 1).

exclude_bid_pair([], _, []).
exclude_bid_pair([pair(_, B) | Rest], B, Filtered) :- !,
    exclude_bid_pair(Rest, B, Filtered).
exclude_bid_pair([H | Rest], B, [H | Filtered]) :-
    exclude_bid_pair(Rest, B, Filtered).

% ============================================================================
% 1. Exact Expected Utility Table for Every Bid B in 0..HandSize
% ============================================================================

ev_all_bid_scores(BidState, GameCtx, RiskMode, BidPairs) :-
    BidState = bid_state(Hand, _, _, _, _, _, _),
    length(Hand, HandSize),
    count_atom(Hand, jester, JesterCount),
    build_trick_distribution(BidState, GameCtx, RawDist),
    risk_profile(GameCtx, RiskMode, RiskProfile),
    score_bids_range(0, HandSize, RawDist, JesterCount, HandSize, RiskProfile, BidPairs).

score_bids_range(B, MaxB, _, _, _, _, []) :-
    B > MaxB, !.
score_bids_range(B, MaxB, RawDist, JesterCount, HandSize, RiskProfile, [pair(EV, B) | Rest]) :-
    apply_jester_control(RawDist, B, JesterCount, HandSize, ControlledDist),
    expected_utility_x100(ControlledDist, 0, B, RiskProfile, 0, SumScaled),
    EV is SumScaled // 1000,
    NextB is B + 1,
    score_bids_range(NextB, MaxB, RawDist, JesterCount, HandSize, RiskProfile, Rest).

% ============================================================================
% 2. Card Win Probability Model & Discrete Convolution P(T = k)
% ============================================================================

build_trick_distribution(BidState, GameCtx, Dist) :-
    BidState = bid_state(Hand, TrumpColor, TrumpCard, SeatIndex, BidsPlaced, OtherBidsSum, _),
    GameCtx  = game_ctx(_, _, TurnOrder, _, _),
    length(Hand, HandSize),
    length(TurnOrder, NumPlayers),
    count_color(Hand, TrumpColor, TrumpCount),
    count_offsuit_voids(Hand, TrumpColor, VoidCount),
    table_pressure_shift(HandSize, NumPlayers, BidsPlaced, OtherBidsSum, PressureShift),
    card_win_probs(Hand, Hand, TrumpColor, TrumpCard, HandSize, NumPlayers, SeatIndex, TrumpCount, VoidCount, PressureShift, Probs),
    convolve_probs(Probs, [10000], Dist).

card_win_probs([], _, _, _, _, _, _, _, _, _, []).
card_win_probs([Card | Rest], Hand, TrumpColor, TrumpCard, HandSize, NumPlayers, SeatIndex, TrumpCount, VoidCount, PressureShift, [P | PRest]) :-
    single_card_prob(Card, Hand, TrumpColor, TrumpCard, HandSize, NumPlayers, SeatIndex, TrumpCount, VoidCount, PressureShift, P),
    card_win_probs(Rest, Hand, TrumpColor, TrumpCard, HandSize, NumPlayers, SeatIndex, TrumpCount, VoidCount, PressureShift, PRest).

% --- Single Card Win Probability (0..100) ---

single_card_prob(jester, _, _, _, _, _, _, _, _, _, 0) :- !.

% Kept as small helper clauses: inline if-then-else chains blow up tuProlog's ANTLR parser.
single_card_prob(wizard, _, _, TrumpCard, HandSize, NumPlayers, SeatIndex, _, _, _, Prob) :- !,
    wizard_win_raw(TrumpCard, HandSize, NumPlayers, SeatIndex, Raw),
    clamp(88, 100, Raw, Prob).

% Base chance a wizard is not beaten by an earlier wizard in the same trick
wizard_win_raw(_, 1, _, 0, 100) :- !.
wizard_win_raw(TrumpCard, _, NumPlayers, SeatIndex, Raw) :-
    wizard_deck_adj(TrumpCard, DeckAdj),
    wizard_seat_bonus(SeatIndex, SeatBonus),
    Raw is 97 - (NumPlayers - 3) * 2 + DeckAdj + SeatBonus.

wizard_deck_adj(wizard, 2) :- !.
wizard_deck_adj(_, 0).

wizard_seat_bonus(0, 3) :- !.
wizard_seat_bonus(_, 0).

% Trump suit cards
single_card_prob(card(Rank, TrumpColor), Hand, TrumpColor, TrumpCard, HandSize, NumPlayers, SeatIndex, TrumpCount, VoidCount, PressureShift, Prob) :-
    valid_color(TrumpColor), !,
    higher_outside_hand(Rank, TrumpColor, Hand, TrumpCard, HigherOut),
    trump_base_prob(HigherOut, HandSize, Base),
    % Trump length strengthens mid/low trumps (drawing enemy trumps + ruffing voids)
    trump_synergy_shift(TrumpCount, VoidCount, HandSize, HigherOut, SynShift),
    player_count_prob_shift(NumPlayers, Base, PlayerShift),
    seat_prob_shift(SeatIndex, HandSize, true, HigherOut, SeatShift),
    % Unseen wizard risk reduces non-wizard trump certainty slightly
    (TrumpCard == wizard -> WizPen = 2 ; WizPen = 4),
    PressAdj is (PressureShift * 65) // 100,
    Raw is Base + SynShift + PlayerShift + SeatShift + PressAdj - WizPen,
    clamp(5, 95, Raw, Prob).

% Non-trump suit cards (when a trump color exists)
single_card_prob(card(Rank, Color), Hand, TrumpColor, TrumpCard, HandSize, NumPlayers, SeatIndex, _, _, PressureShift, Prob) :-
    valid_color(TrumpColor), !,
    higher_outside_hand(Rank, Color, Hand, TrumpCard, HigherOut),
    count_color(Hand, Color, SuitLen),
    offsuit_base_prob(HigherOut, SuitLen, HandSize, Base),
    player_count_prob_shift(NumPlayers, Base, PlayerShift),
    seat_prob_shift(SeatIndex, HandSize, false, HigherOut, SeatShift),
    underbid_forced_shift(Rank, PressureShift, PressAdj),
    Raw is Base + PlayerShift + SeatShift + PressAdj,
    clamp(0, 88, Raw, Prob).

% No-trump round (TrumpColor == none)
single_card_prob(card(Rank, Color), Hand, none, TrumpCard, HandSize, NumPlayers, SeatIndex, _, _, PressureShift, Prob) :-
    higher_outside_hand(Rank, Color, Hand, TrumpCard, HigherOut),
    count_color(Hand, Color, SuitLen),
    notrump_base_prob(HigherOut, SuitLen, HandSize, Base),
    player_count_prob_shift(NumPlayers, Base, PlayerShift),
    seat_prob_shift(SeatIndex, HandSize, false, HigherOut, SeatShift),
    underbid_forced_shift(Rank, PressureShift, PressAdj),
    Raw is Base + PlayerShift + SeatShift + PressAdj,
    clamp(0, 94, Raw, Prob).

% --- Count cards strictly higher than Rank in Color outside Hand & TrumpCard ---

higher_outside_hand(Rank, Color, Hand, TrumpCard, HigherOut) :-
    Start is Rank + 1,
    higher_outside_acc(Start, Color, Hand, TrumpCard, 0, HigherOut).

higher_outside_acc(R, _, _, _, Acc, Acc) :-
    R > 13, !.
higher_outside_acc(R, Color, Hand, TrumpCard, Acc, Out) :-
    (member(card(R, Color), Hand) ; TrumpCard == card(R, Color)), !,
    NextR is R + 1,
    higher_outside_acc(NextR, Color, Hand, TrumpCard, Acc, Out).
higher_outside_acc(R, Color, Hand, TrumpCard, Acc, Out) :-
    NextAcc is Acc + 1,
    NextR is R + 1,
    higher_outside_acc(NextR, Color, Hand, TrumpCard, NextAcc, Out).

count_offsuit_voids(_, none, 0) :- !.
count_offsuit_voids(Hand, TrumpColor, Voids) :-
    findall(C, (valid_color(C), C \= TrumpColor, count_color(Hand, C, 0)), VoidList),
    length(VoidList, Voids).

% --- Base Probability Curves (calibrated for 4 players) ---

% Trump cards by HigherOut (0 = live boss trump) and HandSize (more cards = more enemy trumps)
trump_base_prob(0, _, 94) :- !.
trump_base_prob(1, HandSize, 88) :- HandSize =< 4, !.
trump_base_prob(1, _, 82) :- !.
trump_base_prob(2, HandSize, 82) :- HandSize =< 3, !.
trump_base_prob(2, HandSize, 74) :- HandSize =< 7, !.
trump_base_prob(2, _, 66) :- !.
trump_base_prob(3, HandSize, 75) :- HandSize =< 3, !.
trump_base_prob(3, HandSize, 62) :- HandSize =< 7, !.
trump_base_prob(3, _, 52) :- !.
trump_base_prob(H, HandSize, P) :-
    HandSize =< 3, !,
    Raw is 74 - H * 4,
    clamp(38, 74, Raw, P).
trump_base_prob(H, HandSize, P) :-
    HandSize =< 7, !,
    Raw is 66 - H * 5,
    clamp(20, 62, Raw, P).
trump_base_prob(H, _, P) :-
    Raw is 56 - H * 5,
    clamp(12, 50, Raw, P).

trump_synergy_shift(TrumpCount, VoidCount, HandSize, HigherOut, Shift) :-
    HandSize >= 4,
    TrumpCount >= 2, !,
    % Long trumps + offsuit voids make mid/low trumps much stronger
    LenBonus is (TrumpCount - 1) * 6,
    void_bonus_rate(HigherOut, Rate),
    Raw is LenBonus + VoidCount * Rate,
    clamp(0, 28, Raw, Shift).
trump_synergy_shift(_, _, _, _, 0).

void_bonus_rate(HigherOut, 9) :- HigherOut >= 3, !.
void_bonus_rate(_, 4).

% Non-trump offsuit cards (with ruffing risk & guard awareness)
offsuit_base_prob(0, SuitLen, HandSize, Base) :- !,
    % Suit boss (e.g. 13, or 12 when holding 13): short suit avoids ruffs
    (HandSize =< 3 -> Base0 = 70
    ; SuitLen =< 2 -> Base0 = 72
    ; SuitLen == 3 -> Base0 = 60
    ; SuitLen == 4 -> Base0 = 46
    ; Base0 = 32),
    % Late rounds (large hands) increase ruff risk slightly
    (HandSize >= 9 -> RuffPen = 8 ; RuffPen = 0),
    Base is Base0 - RuffPen.
offsuit_base_prob(1, SuitLen, HandSize, Base) :- !,
    % Second-highest (e.g. unprotected 12): needs at least 1 guard card!
    (SuitLen == 1 ->
        (HandSize =< 3 -> Base = 36 ; Base = 18)
    ; SuitLen == 2 -> Base = 46
    ; SuitLen == 3 -> Base = 42
    ; Base = 26).
offsuit_base_prob(2, SuitLen, HandSize, Base) :- !,
    % Third-highest (e.g. unprotected 11)
    (SuitLen == 1 ->
        (HandSize =< 3 -> Base = 22 ; Base = 8)
    ; SuitLen == 2 -> Base = 22
    ; SuitLen == 3 -> Base = 24
    ; Base = 14).
offsuit_base_prob(3, _, HandSize, 16) :- HandSize =< 3, !.
offsuit_base_prob(3, _, _, 8) :- !.
offsuit_base_prob(4, _, HandSize, 10) :- HandSize =< 2, !.
offsuit_base_prob(_, _, _, 2).

% No-trump rounds (no ruffing risk, pure suit control + guards)
notrump_base_prob(0, _, _, 90) :- !.
notrump_base_prob(1, SuitLen, HandSize, Base) :- !,
    (SuitLen == 1 -> (HandSize =< 3 -> Base = 56 ; Base = 34)
    ; SuitLen =< 3 -> Base = 70
    ; Base = 62).
notrump_base_prob(2, SuitLen, HandSize, Base) :- !,
    (SuitLen == 1 -> (HandSize =< 3 -> Base = 38 ; Base = 16)
    ; SuitLen == 2 -> Base = 40
    ; Base = 46).
notrump_base_prob(3, SuitLen, HandSize, Base) :- !,
    (HandSize =< 3 -> Base = 26
    ; SuitLen >= 3 -> Base = 24
    ; Base = 12).
notrump_base_prob(4, _, HandSize, 16) :- HandSize =< 3, !.
notrump_base_prob(_, _, _, 3).

% --- Context Shifts: Players, Seat Position, Table Pressure ---

player_count_prob_shift(3, Base, Shift) :- !,
    % 3 players: significantly easier to win tricks
    Raw is ((100 - Base) * 28) // 100,
    clamp(0, 22, Raw, Shift).
player_count_prob_shift(4, _, 0) :- !.
player_count_prob_shift(5, Base, Shift) :- !,
    Shift is -((Base * 14) // 100).
player_count_prob_shift(NumPlayers, Base, Shift) :-
    NumPlayers >= 6, !,
    Shift is -((Base * 24) // 100).
player_count_prob_shift(_, _, 0).

% Leading first (SeatIndex == 0) grants strong tempo advantage, especially in small rounds
seat_prob_shift(0, 1, false, HigherOut, Shift) :- !,
    % Round 1 lead sets the suit! Huge edge for rank 8..13
    (HigherOut =< 2 -> Shift = 22
    ; HigherOut =< 5 -> Shift = 16
    ; Shift = 8).
seat_prob_shift(0, 1, true, _, 10) :- !.
seat_prob_shift(0, HandSize, false, HigherOut, Shift) :-
    HandSize =< 4,
    HigherOut =< 1, !,
    Shift = 10.
seat_prob_shift(0, _, false, 0, 6) :- !.
seat_prob_shift(0, _, true, HigherOut, 4) :-
    HigherOut =< 2, !.
seat_prob_shift(SeatIndex, 1, false, _, -12) :-
    SeatIndex >= 2, !.
seat_prob_shift(_, _, _, _, 0).

% Table pressure: negative = opponents overbid (harder), positive = opponents underbid (forced wins)
table_pressure_shift(_, _, 0, _, 0) :- !.
table_pressure_shift(HandSize, NumPlayers, BidsPlaced, OtherBidsSum, Shift) :-
    BidsPlaced < NumPlayers, !,
    RemainingBidders is NumPlayers - BidsPlaced,
    FairPerPlayerX100 is (HandSize * 100) // NumPlayers,
    RemainingPerPlayerX100 is ((HandSize - OtherBidsSum) * 100) // RemainingBidders,
    DeltaX100 is RemainingPerPlayerX100 - FairPerPlayerX100,
    % Scale to a per-card shift in [-14, +18]
    Raw is (DeltaX100 * 14) // 100,
    clamp(-14, 18, Raw, Shift).
table_pressure_shift(_, _, _, _, 0).

% In heavy underbid tables (PressureShift > 0), medium cards get extra forced-win risk
underbid_forced_shift(Rank, PressureShift, Adj) :-
    PressureShift > 0,
    Rank >= 7, !,
    Adj is (PressureShift * 90) // 100.
underbid_forced_shift(Rank, PressureShift, Adj) :-
    PressureShift > 0,
    Rank >= 4, !,
    Adj is (PressureShift * 45) // 100.
underbid_forced_shift(Rank, PressureShift, Adj) :-
    PressureShift < 0,
    Rank >= 10, !,
    Adj is (PressureShift * 80) // 100.
underbid_forced_shift(_, PressureShift, Adj) :-
    Adj is (PressureShift * 25) // 100.

% --- Discrete Bernoulli Convolution ---
% Dist = [P0, P1, ..., Pm] where sum(Dist) = 10000

convolve_probs([], Dist, Dist).
convolve_probs([0 | Rest], Dist, FinalDist) :- !,
    append(Dist, [0], NextDist),
    convolve_probs(Rest, NextDist, FinalDist).
convolve_probs([100 | Rest], Dist, FinalDist) :- !,
    convolve_probs(Rest, [0 | Dist], FinalDist).
convolve_probs([P | Rest], Dist, FinalDist) :-
    Q is 100 - P,
    convolve_step(Dist, 0, P, Q, NextDist),
    convolve_probs(Rest, NextDist, FinalDist).

convolve_step([], PrevVal, P, _, [LastVal]) :-
    LastVal is (PrevVal * P + 50) // 100.
convolve_step([CurVal | Rest], PrevVal, P, Q, [NewVal | NextRest]) :-
    NewVal is (CurVal * Q + PrevVal * P + 50) // 100,
    convolve_step(Rest, CurVal, P, Q, NextRest).

% ============================================================================
% 3. Jester Control Compression (Exact Mass-Conserving Duck Valve)
% ============================================================================

apply_jester_control(Dist, _, 0, _, Dist) :- !.
apply_jester_control(Dist, _, _, HandSize, Dist) :-
    HandSize =< 1, !.
apply_jester_control(Dist, TargetBid, Jesters, HandSize, ControlledDist) :-
    % First jester gives 45% duck rate, subsequent jesters give 32%
    jester_duck_pass(Dist, 0, TargetBid, 45, Dist1),
    RemJesters is Jesters - 1,
    apply_extra_jesters(RemJesters, Dist1, TargetBid, ControlledDist).

apply_extra_jesters(0, Dist, _, Dist) :- !.
apply_extra_jesters(N, Dist, TargetBid, FinalDist) :-
    jester_duck_pass(Dist, 0, TargetBid, 32, NextDist),
    N1 is N - 1,
    apply_extra_jesters(N1, NextDist, TargetBid, FinalDist).

% Shifts DuckRate% of mass from each bin K > TargetBid down to K - 1
jester_duck_pass([Last], K, TargetBid, DuckRate, [NewLast]) :- !,
    duck_out(K, TargetBid, Last, DuckRate, Out),
    NewLast is Last - Out.
jester_duck_pass([Cur, Next | Rest], K, TargetBid, DuckRate, [NewCur | NewRest]) :-
    duck_out(K, TargetBid, Cur, DuckRate, Out),
    NextK is K + 1,
    duck_out(NextK, TargetBid, Next, DuckRate, In),
    NewCur is Cur - Out + In,
    jester_duck_pass([Next | Rest], NextK, TargetBid, DuckRate, NewRest).

% Mass moved out of bin K (only bins above TargetBid duck)
duck_out(K, TargetBid, Val, DuckRate, Out) :-
    K > TargetBid, !,
    Out is (Val * DuckRate) // 100.
duck_out(_, _, _, _, 0).

% ============================================================================
% 4. Leaderboard & Late-Round Risk-Aware Utility
% ============================================================================
% RiskProfile = risk(PosScaleX100, NegScaleX100, HighBidBonusX10)

risk_profile(_, neutral, risk(100, 100, 0)) :- !.
risk_profile(game_ctx(Round, MaxRounds, _, MyPid, Scores), adaptive, Profile) :-
    extract_score_gap(Scores, MyPid, Deficit),
    RoundsLeft0 is MaxRounds - Round + 1,
    clamp(1, 20, RoundsLeft0, RoundsLeft),
    compute_risk_profile(Deficit, RoundsLeft, Round, MaxRounds, Profile), !.
risk_profile(_, _, risk(100, 100, 0)).

extract_score_gap(Scores, MyPid, Deficit) :-
    member(score(MyPid, MyScore), Scores), !,
    best_opponent_score(Scores, MyPid, -99999, BestOpp),
    (BestOpp == -99999 -> Deficit = 0 ; Deficit is BestOpp - MyScore).
extract_score_gap(_, _, 0).

best_opponent_score([], _, Best, Best).
best_opponent_score([score(Pid, S) | Rest], MyPid, Acc, Best) :-
    Pid \== MyPid,
    S > Acc, !,
    best_opponent_score(Rest, MyPid, S, Best).
best_opponent_score([_ | Rest], MyPid, Acc, Best) :-
    best_opponent_score(Rest, MyPid, Acc, Best).

% Desperate / behind late: risk-seeking (push aggressive higher bids!)
compute_risk_profile(Deficit, RoundsLeft, _, _, risk(PosScale, NegScale, BidBonus)) :-
    Deficit > 0,
    % Urgency = deficit per remaining round
    Urgency is Deficit // RoundsLeft,
    Urgency >= 12, !,
    RawPos is 100 + Urgency,
    clamp(110, 155, RawPos, PosScale),
    RawNeg is 100 - (Urgency // 2),
    clamp(65, 95, RawNeg, NegScale),
    RawBonus is Urgency // 2,
    clamp(5, 35, RawBonus, BidBonus).

% Slightly behind in second half: mild aggression
compute_risk_profile(Deficit, _, Round, MaxRounds, risk(112, 92, 8)) :-
    Deficit >= 25,
    Round * 2 >= MaxRounds, !.

% Comfortable lead late: risk-averse (protect lead, punish misses heavily)
compute_risk_profile(Deficit, RoundsLeft, _, _, risk(95, NegScale, 0)) :-
    Deficit =< -25,
    RoundsLeft =< 5, !,
    Lead is -Deficit,
    RawNeg is 115 + (Lead // 3),
    clamp(115, 160, RawNeg, NegScale).

% Neutral mid-game
compute_risk_profile(_, _, _, _, risk(100, 100, 0)).

% Sum over K = 0..HandSize of P(T=K) * Utility_x10(Bid, K)
expected_utility_x100([], _, _, _, Acc, Acc).
expected_utility_x100([Pk | Rest], K, Bid, RiskProfile, Acc, Total) :-
    round_score(Bid, K, Points),
    apply_risk_utility_x10(Points, Bid, RiskProfile, UtilX10),
    NextAcc is Acc + Pk * UtilX10,
    NextK is K + 1,
    expected_utility_x100(Rest, NextK, Bid, RiskProfile, NextAcc, Total).

apply_risk_utility_x10(Points, Bid, risk(PosScale, _, BidBonus), UtilX10) :-
    Points > 0, !,
    BaseX10 is Points * 10,
    UtilX10 is (BaseX10 * PosScale) // 100 + Bid * BidBonus.
apply_risk_utility_x10(Points, _, risk(_, NegScale, _), UtilX10) :-
    BaseX10 is Points * 10,
    UtilX10 is (BaseX10 * NegScale) // 100.