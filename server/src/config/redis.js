import { createClient } from "redis";
import IORedis from "ioredis";
import { RedisStore } from "rate-limit-redis";

let redisClient;
let defaultAdapterClients;

const attachRedisErrorLogging = (client, label) => {
  client.on("error", (error) => {
    // Never log connection URLs or credentials.
    console.error(`Redis ${label} error:`, error.message);
  });
};

const waitForReady = (client) => new Promise((resolve, reject) => {
  if (client.status === "ready") return resolve();
  const timer = setTimeout(() => {
    cleanup();
    reject(new Error("Redis Socket.IO adapter connection timed out."));
  }, 10000);
  timer.unref?.();
  const cleanup = () => {
    clearTimeout(timer);
    client.off("ready", onReady);
    client.off("error", onError);
  };
  const onReady = () => {
    cleanup();
    resolve();
  };
  const onError = (error) => {
    cleanup();
    reject(error);
  };
  client.once("ready", onReady);
  client.once("error", onError);
});

export const isRedisConfigured = () => Boolean(process.env.REDIS_URL) && process.env.NODE_ENV !== "test";
export const isRedisReady = () => !isRedisConfigured() || Boolean(redisClient?.isReady);

export const createRedisAdapterClients = async () => {
  if (!redisClient?.isReady) {
    throw new Error("Redis must be connected before creating Socket.IO adapter clients.");
  }

  const pubClient = new IORedis(process.env.REDIS_URL, {
    retryStrategy: (retries) => Math.min(retries * 100, 3000)
  });
  const subClient = pubClient.duplicate();
  attachRedisErrorLogging(pubClient, "Socket.IO publisher");
  attachRedisErrorLogging(subClient, "Socket.IO subscriber");

  try {
    await Promise.all([waitForReady(pubClient), waitForReady(subClient)]);
    return { pubClient, subClient };
  } catch (error) {
    await Promise.allSettled([pubClient.quit(), subClient.quit()]);
    throw error;
  }
};

export const connectRedis = async ({ force = false } = {}) => {
  if (!process.env.REDIS_URL || (!force && !isRedisConfigured())) return null;
  if (redisClient?.isReady && defaultAdapterClients) {
    return { client: redisClient, ...defaultAdapterClients };
  }

  const client = createClient({
    url: process.env.REDIS_URL,
    socket: {
      reconnectStrategy: (retries) => Math.min(retries * 100, 3000)
    }
  });
  attachRedisErrorLogging(client, "rate-limit client");

  await client.connect();
  redisClient = client;

  try {
    defaultAdapterClients = await createRedisAdapterClients();
    return { client, ...defaultAdapterClients };
  } catch (error) {
    await client.quit().catch(() => {});
    redisClient = undefined;
    throw error;
  }
};

export const createRedisRateLimitStore = (prefix, { force = false } = {}) => {
  if (!isRedisConfigured() && !force) return undefined;

  return new RedisStore({
    prefix,
    sendCommand: (...args) => {
      if (!redisClient?.isReady) {
        return Promise.reject(new Error("Redis is unavailable; rate limiting is failing closed."));
      }
      return redisClient.sendCommand(args);
    }
  });
};

export const closeRedisAdapterClients = async (clients) => {
  if (!clients) return;
  await Promise.allSettled([
    clients.pubClient && clients.pubClient.status !== "end" ? clients.pubClient.quit() : Promise.resolve(),
    clients.subClient && clients.subClient.status !== "end" ? clients.subClient.quit() : Promise.resolve()
  ]);
};

export const closeRedis = async () => {
  await closeRedisAdapterClients(defaultAdapterClients);
  defaultAdapterClients = undefined;
  if (redisClient?.isOpen) await redisClient.quit().catch(() => {});
  redisClient = undefined;
};
