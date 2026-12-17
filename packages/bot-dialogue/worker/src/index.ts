import { createDialogueDirector } from "@wizard/bot-dialogue";
import { Redis } from "ioredis";

import { createHttpLobbyDirectory } from "./adapters/httpLobbyDirectory.ts";
import {
  createPgPool,
  createPostgresCatalog,
} from "./adapters/postgresCatalog.ts";
import { createRedisDialogueStore } from "./adapters/redisDialogueStore.ts";
import { createDialogueWorker } from "./worker.ts";

const REDIS_HOST = process.env.REDIS_HOST ?? "localhost";
const REDIS_PORT = Number(process.env.REDIS_PORT ?? 6379);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
const ENGINE_INTERNAL_URL =
  process.env.ENGINE_INTERNAL_URL ?? "http://localhost:5001";
const DIALOGUE_DB_URL = process.env.DIALOGUE_DB_URL;
const DIALOGUE_COOLDOWN_MS = Number(process.env.DIALOGUE_COOLDOWN_MS ?? 3_500);
const DIALOGUE_MIN_TRICKS_GAP = Number(
  process.env.DIALOGUE_MIN_TRICKS_GAP ?? 4,
);

if (!DIALOGUE_DB_URL) {
  console.error("[dialogue-worker] Missing required DIALOGUE_DB_URL. Exiting.");
  process.exit(1);
}

const redisOpts = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
  maxRetriesPerRequest: null,
};

const subClient = new Redis(redisOpts);
const cmdClient = new Redis(redisOpts);
subClient.on("error", (err) =>
  console.error("[dialogue-worker] Redis subClient error:", err.message),
);
cmdClient.on("error", (err) =>
  console.error("[dialogue-worker] Redis cmdClient error:", err.message),
);

const dbPool = createPgPool(DIALOGUE_DB_URL);
const catalog = createPostgresCatalog({ db: dbPool });
const store = createRedisDialogueStore(cmdClient);
const lobbyDirectory = createHttpLobbyDirectory({
  engineBaseUrl: ENGINE_INTERNAL_URL,
});
const director = createDialogueDirector({
  catalog,
  memory: store,
  cooldownMs: DIALOGUE_COOLDOWN_MS,
  minTricksBetweenLines: DIALOGUE_MIN_TRICKS_GAP,
});
const worker = createDialogueWorker({
  director,
  store,
  lobbyDirectory,
  publish: async (channel, payload) => {
    await cmdClient.publish(channel, payload);
  },
});

await catalog.reload();
await subClient.psubscribe("channel:*");

subClient.on("pmessage", (_pattern, channel, payload) => {
  void worker.handleMessage(channel, payload);
});

const shutdown = async (): Promise<void> => {
  await Promise.allSettled([subClient.quit(), cmdClient.quit(), dbPool.end()]);
  process.exit(0);
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
