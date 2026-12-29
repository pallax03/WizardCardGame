## [2.6.1](https://github.com/pallax03/WizardCardGame/compare/v2.6.0...v2.6.1) (2026-12-29)

### Bug Fixes

* **ws:** use valid RFC 6455 close codes on WebSocket auth rejection ([#315](https://github.com/pallax03/WizardCardGame/issues/315)) ([c3f5b54](https://github.com/pallax03/WizardCardGame/commit/c3f5b547fc2f47df13ed36dbcb3ad3ad72637194)), closes [#313](https://github.com/pallax03/WizardCardGame/issues/313)

## [2.6.0](https://github.com/pallax03/WizardCardGame/compare/v2.5.0...v2.6.0) (2026-12-24)

### Features

* **app:** add /studio interactive dialogue authoring UI ([21404e9](https://github.com/pallax03/WizardCardGame/commit/21404e92468668ad3b78e73c4b5bc9d537d91b8a))
* **app:** add isolated dialogue-studio model and server layer ([f850af7](https://github.com/pallax03/WizardCardGame/commit/f850af7d671ebfc7375fd4a3247f59ac5ae21c0d))
* **dialogue-core:** export shared catalog metadata for authoring UI ([ea01697](https://github.com/pallax03/WizardCardGame/commit/ea0169795ff718e98a642177f8f9a596cf5d1364))
* **dialogue-db:** grant service_role write privileges for authoring UI ([d2b44bf](https://github.com/pallax03/WizardCardGame/commit/d2b44bf7a03f7dd21af77dcaf01b0af904ed8ef4))

## [2.5.0](https://github.com/pallax03/WizardCardGame/compare/v2.4.0...v2.5.0) (2026-12-23)

### Features

* **dialogue-core:** add score-aware BOT_SPOKE chains and deferred decision commit ([453ded9](https://github.com/pallax03/WizardCardGame/commit/453ded9a423390df0463c90a1ee13a4114e04902))
* **dialogue-worker:** add human-like delay, 3-epoch staleness, and score-aware 1-hop replies ([8ce28a4](https://github.com/pallax03/WizardCardGame/commit/8ce28a4c4a7ec52de28def847835b8470fd9cf47))

### Bug Fixes

* **app:** bypass translation cache in local dev ([#305](https://github.com/pallax03/WizardCardGame/issues/305)) ([0b8d269](https://github.com/pallax03/WizardCardGame/commit/0b8d2695400bdc22a16653d45197679d42891232)), closes [#304](https://github.com/pallax03/WizardCardGame/issues/304)

## [2.4.0](https://github.com/pallax03/WizardCardGame/compare/v2.3.0...v2.4.0) (2026-12-15)

### Features

* **dialogue:** add silence curve pacing, tilt/grudge escalation, and auto-UUID lines ([#292](https://github.com/pallax03/WizardCardGame/issues/292)) ([#293](https://github.com/pallax03/WizardCardGame/issues/293)) ([b5f15fd](https://github.com/pallax03/WizardCardGame/commit/b5f15fd236dde4dc5e2bcaa54245aa573f228d9e))

## [2.3.0](https://github.com/pallax03/WizardCardGame/compare/v2.2.0...v2.3.0) (2026-12-15)

### Features

* **dialogue:** add gameplay and system facts with rule specificity ([#291](https://github.com/pallax03/WizardCardGame/issues/291)) ([89dc686](https://github.com/pallax03/WizardCardGame/commit/89dc68613c841de081c054fbb88686e471daed90)), closes [#290](https://github.com/pallax03/WizardCardGame/issues/290)

## [2.2.0](https://github.com/pallax03/WizardCardGame/compare/v2.1.0...v2.2.0) (2026-12-14)

### Features

* **ui:** in-game chat bubbles, swipe dismiss, and persistent desktop chat ([#289](https://github.com/pallax03/WizardCardGame/issues/289)) ([3ee8c96](https://github.com/pallax03/WizardCardGame/commit/3ee8c9631b139b40b22c32d844bd03d65c55c474)), closes [#288](https://github.com/pallax03/WizardCardGame/issues/288)

## [2.1.0](https://github.com/pallax03/WizardCardGame/compare/v2.0.0...v2.1.0) (2026-12-11)

### Features

* **app:** load bot dialogue translations server-side via Supabase ([02b9f91](https://github.com/pallax03/WizardCardGame/commit/02b9f91e95fda0498dbdcd79639ad1cea0306a3a))
* **dialogue-db:** add isolated bot_dialogue Supabase migration and local setup ([1c8eed1](https://github.com/pallax03/WizardCardGame/commit/1c8eed1f8920b72a979f0a25ee46983a6845b49c))
* **dialogue-worker:** swap local catalog for read-only PostgresCatalog adapter ([73b5a8e](https://github.com/pallax03/WizardCardGame/commit/73b5a8eb347bbbea6d8937506163801583e3cfb2))

## [2.0.0](https://github.com/pallax03/WizardCardGame/compare/v1.11.0...v2.0.0) (2026-12-10)

### ⚠ BREAKING CHANGES

* **ui:** replace ambiguous mute option in BotTone with lobby presets (#281)

### Features

* **ui:** replace ambiguous mute option in BotTone with lobby presets ([#281](https://github.com/pallax03/WizardCardGame/issues/281)) ([c56e952](https://github.com/pallax03/WizardCardGame/commit/c56e95294d1d56f0bde6a3b478a1d2b02bf3bd6e)), closes [#279](https://github.com/pallax03/WizardCardGame/issues/279)

### Bug Fixes

* **release:** enable conventionalcommits preset in semantic-release ([#283](https://github.com/pallax03/WizardCardGame/issues/283)) ([7490afd](https://github.com/pallax03/WizardCardGame/commit/7490afde894a66cd7f7cb4c3a3c11e492270e025)), closes [#282](https://github.com/pallax03/WizardCardGame/issues/282) [#281](https://github.com/pallax03/WizardCardGame/issues/281)

# [1.11.0](https://github.com/pallax03/WizardCardGame/compare/v1.10.2...v1.11.0) (2026-12-09)


### Bug Fixes

* **dialogue-core:** include overbid_delta in BID_PLACED template params ([c82c317](https://github.com/pallax03/WizardCardGame/commit/c82c317c93de242a006db40df659ae16a79f02cd))


### Features

* **ui:** add live bot tone controls and localized bot chat messages ([cbfe9c3](https://github.com/pallax03/WizardCardGame/commit/cbfe9c30d29b6535c93c2ac3b60c003bb79c0977))

## [1.10.2](https://github.com/pallax03/WizardCardGame/compare/v1.10.1...v1.10.2) (2026-12-09)


### Bug Fixes

* **bot:** overlap bot turn delay timer with AI resolution ([#277](https://github.com/pallax03/WizardCardGame/issues/277)) ([671f266](https://github.com/pallax03/WizardCardGame/commit/671f266b0635adc6c6f7908aea8f25a64d279bf2)), closes [#276](https://github.com/pallax03/WizardCardGame/issues/276)

## [1.10.1](https://github.com/pallax03/WizardCardGame/compare/v1.10.0...v1.10.1) (2026-12-09)


### Bug Fixes

* **app:** preserve trick-won reveal across RoundStarted and GameEnded ([#275](https://github.com/pallax03/WizardCardGame/issues/275)) ([7179796](https://github.com/pallax03/WizardCardGame/commit/7179796dd5affb59abd381e987d80d2098d24a64)), closes [#261](https://github.com/pallax03/WizardCardGame/issues/261)

# [1.10.0](https://github.com/pallax03/WizardCardGame/compare/v1.9.2...v1.10.0) (2026-12-08)


### Features

* **dialogue-worker:** add @wizard/bot-dialogue-worker with Redis Hash store and vertical-slice ACL ([7fa382a](https://github.com/pallax03/WizardCardGame/commit/7fa382a48705c05d78d86c75fb345808b169a5d2))

## [1.9.2](https://github.com/pallax03/WizardCardGame/compare/v1.9.1...v1.9.2) (2026-12-02)


### Bug Fixes

* **lobby:** replace Lobby.version CAS with raw-value CAS ([#246](https://github.com/pallax03/WizardCardGame/issues/246)) ([5beddb6](https://github.com/pallax03/WizardCardGame/commit/5beddb6460a18f1e9ab3114b620648fa6da197f9)), closes [#243](https://github.com/pallax03/WizardCardGame/issues/243) [#243](https://github.com/pallax03/WizardCardGame/issues/243)

## [1.9.1](https://github.com/pallax03/WizardCardGame/compare/v1.9.0...v1.9.1) (2026-12-02)


### Bug Fixes

* **engine:** compose discarded async futures and add GameEngine.hasEvent ([af2bca7](https://github.com/pallax03/WizardCardGame/commit/af2bca75eab702bee751768d182ca9d2e6c48051))

# [1.9.0](https://github.com/pallax03/WizardCardGame/compare/v1.8.0...v1.9.0) (2026-12-01)


### Features

* **bot:** model BotConfig/BotTone, move SystemEvent to lobby, and expose tone endpoint ([aa41cdb](https://github.com/pallax03/WizardCardGame/commit/aa41cdb2ef3f268857bec35fb0b64a718f17cb38))
* **model:** emit public RoundStarted event before CardsDealt ([a1d4fba](https://github.com/pallax03/WizardCardGame/commit/a1d4fbacac337d038ae6b6bf5080df29a67c8c33))

# [1.8.0](https://github.com/pallax03/WizardCardGame/compare/v1.7.0...v1.8.0) (2026-11-30)


### Features

* **ai:** improve prolog theories and fixup ([#241](https://github.com/pallax03/WizardCardGame/issues/241)) ([b349e85](https://github.com/pallax03/WizardCardGame/commit/b349e85712b546c912e23b472903bed745c0de9c)), closes [#240](https://github.com/pallax03/WizardCardGame/issues/240) [#221](https://github.com/pallax03/WizardCardGame/issues/221) [#222](https://github.com/pallax03/WizardCardGame/issues/222)

# [1.7.0](https://github.com/pallax03/WizardCardGame/compare/v1.6.1...v1.7.0) (2026-11-29)


### Features

* **dialogue-core:** add KISS @wizard/bot-dialogue pure domain package ([e392cd7](https://github.com/pallax03/WizardCardGame/commit/e392cd70ae665e606b76b9a6aefa4c206c203849))

## [1.6.1](https://github.com/pallax03/WizardCardGame/compare/v1.6.0...v1.6.1) (2026-11-28)


### Bug Fixes

* **redis:** wrap forceFallbackAction in withRecovery, ignore benign races, and guard writes with CAS ([#234](https://github.com/pallax03/WizardCardGame/issues/234)) ([2c647a0](https://github.com/pallax03/WizardCardGame/commit/2c647a0cf01c5bc51b58e71ecf5733d61c613076)), closes [#228](https://github.com/pallax03/WizardCardGame/issues/228)

# [1.6.0](https://github.com/pallax03/WizardCardGame/compare/v1.5.1...v1.6.0) (2026-11-28)


### Features

* **ai:** add basic and Impossible Prolog theories with trick-history memory ([d39f136](https://github.com/pallax03/WizardCardGame/commit/d39f136e7d3c7a45f1bfbe86d90a4bda687fe846))
* **ai:** unify 3-tier bot difficulties across AIPort, Prolog adapter, and lobby ([1840daa](https://github.com/pallax03/WizardCardGame/commit/1840daa4afa35a8d4ee4928d8c6b6a42731c58ec))
* **application:** support 3-tier bot difficulties and responsive lobby selector ([a095c2a](https://github.com/pallax03/WizardCardGame/commit/a095c2a3cb3b65c3b2e4cbf35c8c13213ef8797a))
* **domain:** track trick history in Playing state and hide it from player JSON ([bd6c24f](https://github.com/pallax03/WizardCardGame/commit/bd6c24f0802b58ef1aec370c2b51660a48e69ab9))

## [1.5.1](https://github.com/pallax03/WizardCardGame/compare/v1.5.0...v1.5.1) (2026-11-28)


### Bug Fixes

* **application:** stabilize trick reveal, turn leader, final scoreboard, and winner confetti ([e9e4bd1](https://github.com/pallax03/WizardCardGame/commit/e9e4bd188b1315b58b3605fe58e1b886f48e1235))
* **redis:** publish outbound game events sequentially in fifo order ([57ff835](https://github.com/pallax03/WizardCardGame/commit/57ff83571879bb80916e14744f3ad1f95b2fb23a))

# [1.5.0](https://github.com/pallax03/WizardCardGame/compare/v1.4.0...v1.5.0) (2026-11-28)


### Features

* **ai:** expand Prolog context with opponent bids, table plays, and seat position ([#231](https://github.com/pallax03/WizardCardGame/issues/231)) ([ab2f586](https://github.com/pallax03/WizardCardGame/commit/ab2f586e6c61597076a00bab790e3b3cd46d1948)), closes [#222](https://github.com/pallax03/WizardCardGame/issues/222) [#223](https://github.com/pallax03/WizardCardGame/issues/223)

# [1.4.0](https://github.com/pallax03/WizardCardGame/compare/v1.3.0...v1.4.0) (2026-11-27)


### Features

* **ai:** unify hand-aware fallback heuristic in FallbackStrategy and DumbBot ([#229](https://github.com/pallax03/WizardCardGame/issues/229)) ([72fa025](https://github.com/pallax03/WizardCardGame/commit/72fa02501dd9092f4f63055c3eed723cecf9113d)), closes [#223](https://github.com/pallax03/WizardCardGame/issues/223)

# [1.3.0](https://github.com/pallax03/WizardCardGame/compare/v1.2.4...v1.3.0) (2026-11-27)


### Features

* **ai:** strengthen Prolog strategies with weighted trump and continuous bidding ([79ed346](https://github.com/pallax03/WizardCardGame/commit/79ed3462a894232cf972413a4a718aeb1a579c4b))
* **domain:** unify Deck.create with optional Random for deterministic dealing ([1a08c9f](https://github.com/pallax03/WizardCardGame/commit/1a08c9fe8a6f3d96d1d726288e4bb9e543ff6e2f))

## [1.2.4](https://github.com/pallax03/WizardCardGame/compare/v1.2.3...v1.2.4) (2026-11-27)


### Bug Fixes

* **util:** avoid SLF4J startup race in TestWizardLogger ([#227](https://github.com/pallax03/WizardCardGame/issues/227)) ([d227970](https://github.com/pallax03/WizardCardGame/commit/d2279701f70c45ec3f34e1f0998ec27b604c3a07)), closes [#226](https://github.com/pallax03/WizardCardGame/issues/226) [#225](https://github.com/pallax03/WizardCardGame/issues/225)

## [1.2.3](https://github.com/pallax03/WizardCardGame/compare/v1.2.2...v1.2.3) (2026-11-24)


### Bug Fixes

* **repo:** guard husky prepare script and pin engines.node to 24.x for Vercel ([#215](https://github.com/pallax03/WizardCardGame/issues/215)) ([e57786f](https://github.com/pallax03/WizardCardGame/commit/e57786f501f34cb9079a1beada7932096e55df2d)), closes [#200](https://github.com/pallax03/WizardCardGame/issues/200)

## [1.2.2](https://github.com/pallax03/WizardCardGame/compare/v1.2.1...v1.2.2) (2026-11-24)


### Bug Fixes

* **deploy:** resolve previous release tag in path filter and harden Azure deploy ([#213](https://github.com/pallax03/WizardCardGame/issues/213)) ([8f103ed](https://github.com/pallax03/WizardCardGame/commit/8f103ed702d0cbdbf7fbe336e6656782d5119ce9)), closes [#212](https://github.com/pallax03/WizardCardGame/issues/212)

## [1.2.1](https://github.com/pallax03/WizardCardGame/compare/v1.2.0...v1.2.1) (2026-11-24)


### Bug Fixes

* **application:** on game resume timer thread does not count down ([#211](https://github.com/pallax03/WizardCardGame/issues/211)) ([12770f7](https://github.com/pallax03/WizardCardGame/commit/12770f787876d4ffc88b13bb9234beaf6e5fa886)), closes [#194](https://github.com/pallax03/WizardCardGame/issues/194) [#127](https://github.com/pallax03/WizardCardGame/issues/127)

# [1.2.0](https://github.com/pallax03/WizardCardGame/compare/v1.1.0...v1.2.0) (2026-11-23)


### Features

* **http:** version REST and WebSocket routes under v1 with API specifications ([#199](https://github.com/pallax03/WizardCardGame/issues/199)) ([28823c8](https://github.com/pallax03/WizardCardGame/commit/28823c88864a6a4c8a9a05582619389db7bd5970)), closes [#159](https://github.com/pallax03/WizardCardGame/issues/159)

# [1.1.0](https://github.com/pallax03/WizardCardGame/compare/v1.0.3...v1.1.0) (2026-11-23)


### Features

* **ui:** add report and GitHub links to home page and update report URLs ([#198](https://github.com/pallax03/WizardCardGame/issues/198)) ([e67f2b0](https://github.com/pallax03/WizardCardGame/commit/e67f2b071110bb4ebdc3634696fb983d04f6e6db)), closes [#180](https://github.com/pallax03/WizardCardGame/issues/180)

## [1.0.3](https://github.com/pallax03/WizardCardGame/compare/v1.0.2...v1.0.3) (2026-11-21)


### Bug Fixes

* **bot:** recover bot stream consumers and handle worker node outages ([#195](https://github.com/pallax03/WizardCardGame/issues/195)) ([e0c6e36](https://github.com/pallax03/WizardCardGame/commit/e0c6e361755b6714297b0a88ff19edc4fab56d12)), closes [#117](https://github.com/pallax03/WizardCardGame/issues/117) [#193](https://github.com/pallax03/WizardCardGame/issues/193)

## [1.0.2](https://github.com/pallax03/WizardCardGame/compare/v1.0.1...v1.0.2) (2026-11-20)


### Bug Fixes

* **repo:** run lint-staged ESLint inside application directory ([#193](https://github.com/pallax03/WizardCardGame/issues/193)) ([1baaf4e](https://github.com/pallax03/WizardCardGame/commit/1baaf4e20e86c36ca5b58e17fcb074a963dfd050)), closes [#192](https://github.com/pallax03/WizardCardGame/issues/192)

## [1.0.1](https://github.com/pallax03/WizardCardGame/compare/v1.0.0...v1.0.1) (2026-11-19)


### Bug Fixes

* **model:** make SpecialCard ID generation deterministic in Deck and tests ([#186](https://github.com/pallax03/WizardCardGame/issues/186)) ([3769c6b](https://github.com/pallax03/WizardCardGame/commit/3769c6b41ffb2b16d4b8fba30fe456dba54caab7)), closes [#179](https://github.com/pallax03/WizardCardGame/issues/179) [#161](https://github.com/pallax03/WizardCardGame/issues/161) [#160](https://github.com/pallax03/WizardCardGame/issues/160) [#176](https://github.com/pallax03/WizardCardGame/issues/176)

# Changelog

All notable changes to this project will be documented in this file. See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.0.0](https://github.com/pallax03/WizardCardGame/releases/tag/v1.0.0) (2026-10-27)

### Features

* **domain:** implement core Wizard hexagonal domain model, ports, and lobby state ([151d352](https://github.com/pallax03/WizardCardGame/commit/151d352))
* **ai:** integrate tuProlog symbolic engine, theories, and bot adapter ([ce10942](https://github.com/pallax03/WizardCardGame/commit/ce10942))
* **codecs:** implement JSON serialization codecs for domain state and events ([1be48c2](https://github.com/pallax03/WizardCardGame/commit/1be48c2))
* **redis:** implement distributed lobby state, CAS Lua scripts, Pub/Sub, and recovery adapters ([9512fe7](https://github.com/pallax03/WizardCardGame/commit/9512fe7))
* **http:** expose Vert.x REST endpoints, OpenAPI specs, WebSockets, and bot verticles ([fe154a1](https://github.com/pallax03/WizardCardGame/commit/fe154a1))
* **ui:** add Next.js prototypal web client for distributed multiplayer sessions ([1374cc4](https://github.com/pallax03/WizardCardGame/commit/1374cc4))

### Build & Infrastructure

* **repo:** initialize multi-platform repository structure and build configs ([70a2d7c](https://github.com/pallax03/WizardCardGame/commit/70a2d7c))
* **docker:** add Dockerfiles, Caddy reverse proxy, compose, and baseline CI workflows ([3bd15e9](https://github.com/pallax03/WizardCardGame/commit/3bd15e9))
