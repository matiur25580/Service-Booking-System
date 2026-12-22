import { createClient } from "redis";
import { RedisStore } from "rate-limit-redis";

let redisClient;
let defaultAdapterClients;

const attachRedisErrorLogging = (client, label) => {
  client.on("error", (error) => {
    // Never log connection URLs or credentials.
    console.error(`Redis ${label} error:`, error.message);
  });
};

export const isRedisConfigured = () => Boolean(process.env.REDIS_URL) && process.env.NODE_ENV !== "test";

export const createRedisAdapterClients = async () => {
  if (!redisClient?.isReady) {
    throw new Error("Redis must be connected before creating Socket.IO adapter clients.");
  }

  const pubClient = redisClient.duplicate();
  const subClient = redisClient.duplicate();
  attachRedisErrorLogging(pubClient, "Socket.IO publisher");
  attachRedisErrorLogging(subClient, "Socket.IO subscriber");

  await Promise.all([pubClient.connect(), subClient.connect()]);
  return { pubClient, subClient };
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
  attachRedisErrorLogging(client, "client");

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
    clients.pubClient?.isOpen ? clients.pubClient.quit() : Promise.resolve(),
    clients.subClient?.isOpen ? clients.subClient.quit() : Promise.resolve()
  ]);
};

export const closeRedis = async () => {
  await closeRedisAdapterClients(defaultAdapterClients);
  defaultAdapterClients = undefined;
  if (redisClient?.isOpen) await redisClient.quit().catch(() => {});
  redisClient = undefined;
};
