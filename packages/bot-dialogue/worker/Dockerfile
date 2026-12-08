FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/protocol/package.json ./packages/protocol/
COPY packages/bot-dialogue/core/package.json ./packages/bot-dialogue/core/
COPY packages/bot-dialogue/worker/package.json ./packages/bot-dialogue/worker/

RUN npm ci --omit=dev --workspace=@wizard/protocol --workspace=@wizard/bot-dialogue --workspace=@wizard/bot-dialogue-worker

COPY packages/protocol/src ./packages/protocol/src
COPY packages/bot-dialogue/core/src ./packages/bot-dialogue/core/src
COPY packages/bot-dialogue/worker/src ./packages/bot-dialogue/worker/src

ENV NODE_ENV=production
USER node

CMD ["node", "--max-old-space-size=64", "packages/bot-dialogue/worker/src/index.ts"]
