package io.github.pallax03.wizard.presentation.domain.model.basic

import io.circe.*

import io.github.pallax03.wizard.domain.model.basic.*

import sttp.tapir.Schema

/** Circe codecs and Tapir schemas for player bids and trick counts per round. */
object BiddingCodecs:
  import bidding.*
  import PlayerIdCodecs.given

  given Encoder[Bids] = Encoder.encodeMap[PlayerId, Bid].asInstanceOf[Encoder[Bids]]
  given Decoder[Bids] = Decoder.decodeMap[PlayerId, Bid].asInstanceOf[Decoder[Bids]]

  given Encoder[Tricks] = Encoder.encodeMap[PlayerId, Trick].asInstanceOf[Encoder[Tricks]]
  given Decoder[Tricks] = Decoder.decodeMap[PlayerId, Trick].asInstanceOf[Decoder[Tricks]]

  given Schema[Bid] = Schema.schemaForInt
  given Schema[Bids] =
    Schema.schemaForMap[PlayerId, Bid](_.toString).as[Bids].name(Schema.SName("Bids"))
  given Schema[Tricks] =
    Schema.schemaForMap[PlayerId, Trick](_.toString).as[Tricks].name(Schema.SName("Tricks"))
