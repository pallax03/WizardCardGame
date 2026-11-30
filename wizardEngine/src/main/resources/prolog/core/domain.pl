% WIZARD CORE DOMAIN -> Card representation, validation & 60-card deck

valid_color(red).
valid_color(green).
valid_color(yellow).
valid_color(blue).

valid_rank(Rank) :- in_range(1, 13, Rank).

valid_card(wizard) :- !.
valid_card(jester) :- !.
valid_card(card(Rank, Color)) :-
    valid_rank(Rank),
    valid_color(Color), !.

validate_cards([]).
validate_cards([Card | Rest]) :-
    valid_card(Card),
    validate_cards(Rest).

card_of_color(card(_, Color), Color).

card_value(jester, 0).
card_value(card(Rank, _), Rank).
card_value(wizard, 14).

% full_deck(-Deck) -> exact 60-card Wizard multiset (4 wizards, 4 jesters, 52 standard)
full_deck([wizard, wizard, wizard, wizard, jester, jester, jester, jester | SuitCards]) :-
    build_suit_cards([red, green, yellow, blue], SuitCards).

build_suit_cards([], []).
build_suit_cards([Color | RestColors], Cards) :-
    build_rank_cards(1, Color, Cards, Tail),
    build_suit_cards(RestColors, Tail).

build_rank_cards(14, _, Tail, Tail) :- !.
build_rank_cards(Rank, Color, [card(Rank, Color) | Rest], Tail) :-
    NextRank is Rank + 1,
    build_rank_cards(NextRank, Color, Rest, Tail).