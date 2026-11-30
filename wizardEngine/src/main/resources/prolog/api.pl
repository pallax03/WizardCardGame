% WIZARD API -> Unified facade for dumb / hard / impossible tiers

% choose_trump(+Difficulty, +Hand, +GameCtx, +Seed, -TrumpColor).
choose_trump(dumb, Hand, GameCtx, Seed, TrumpColor) :- !, dumb_tier_choose_trump(Hand, GameCtx, Seed, TrumpColor).
choose_trump(hard, Hand, GameCtx, Seed, TrumpColor) :- !, hard_tier_choose_trump(Hand, GameCtx, Seed, TrumpColor).
choose_trump(impossible, Hand, GameCtx, Seed, TrumpColor) :- !, impossible_tier_choose_trump(Hand, GameCtx, Seed, TrumpColor).

% place_bid(+Difficulty, +BidState, +GameCtx, +Seed, -Bid).
place_bid(dumb, BidState, GameCtx, Seed, Bid) :- !, dumb_tier_place_bid(BidState, GameCtx, Seed, Bid).
place_bid(hard, BidState, GameCtx, Seed, Bid) :- !, hard_tier_place_bid(BidState, GameCtx, Seed, Bid).
place_bid(impossible, BidState, GameCtx, Seed, Bid) :- !, impossible_tier_place_bid(BidState, GameCtx, Seed, Bid).

% adjust_bid(+Difficulty, +BidState, +GameCtx, +RejectedBid, +Seed, -FinalBid).
adjust_bid(dumb, BidState, GameCtx, RejectedBid, Seed, FinalBid) :- !, dumb_tier_adjust_bid(BidState, GameCtx, RejectedBid, Seed, FinalBid).
adjust_bid(hard, BidState, GameCtx, RejectedBid, Seed, FinalBid) :- !, hard_tier_adjust_bid(BidState, GameCtx, RejectedBid, Seed, FinalBid).
adjust_bid(impossible, BidState, GameCtx, RejectedBid, Seed, FinalBid) :- !, impossible_tier_adjust_bid(BidState, GameCtx, RejectedBid, Seed, FinalBid).

% play_card(+Difficulty, +PlayState, +GameCtx, +Seed, -BestCard).
play_card(dumb, PlayState, GameCtx, Seed, BestCard) :- !, dumb_tier_play_card(PlayState, GameCtx, Seed, BestCard).
play_card(hard, PlayState, GameCtx, Seed, BestCard) :- !, hard_tier_play_card(PlayState, GameCtx, Seed, BestCard).
play_card(impossible, PlayState, GameCtx, Seed, BestCard) :- !, impossible_tier_play_card(PlayState, GameCtx, Seed, BestCard).