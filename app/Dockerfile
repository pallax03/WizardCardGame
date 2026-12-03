# Stage 1: Build Next.js
FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY app/package.json ./app/
COPY packages/protocol/package.json ./packages/protocol/
RUN npm ci --workspace=app --workspace=@wizard/protocol
COPY packages/protocol ./packages/protocol
COPY app ./app
ENV STANDALONE_BUILD=true
RUN npm -w app run build

# Stage 2: Run standalone Next.js
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/app/.next/standalone ./
COPY --from=builder --chown=node:node /app/app/.next/static ./app/.next/static
COPY --from=builder --chown=node:node /app/app/public ./app/public
USER node
EXPOSE 3000
CMD ["node", "app/server.js"]
