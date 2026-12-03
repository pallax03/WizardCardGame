package io.github.pallax03.wizard.presentation.domain.model.basic

import io.circe.*

import io.github.pallax03.wizard.domain.model.basic.PlayerId

import sttp.tapir.Schema

/** Circe codecs, map key codecs, and Tapir schema for [[PlayerId]] numeric identifiers. */
object PlayerIdCodecs:

  given Encoder[PlayerId] = Encoder.encodeInt.contramap(_.toInt)
  given Decoder[PlayerId] = Decoder.decodeInt.map(PlayerId(_))

  given Codec[PlayerId] = Codec.from(Decoder[PlayerId], Encoder[PlayerId])

  given KeyEncoder[PlayerId] = KeyEncoder.instance(_.toString)
  given KeyDecoder[PlayerId] = KeyDecoder.instance(_.toIntOption.map(_.asInstanceOf[PlayerId]))

  given Schema[PlayerId] = Schema.schemaForInt.map(v => Some(PlayerId(v)))(_.toInt)
