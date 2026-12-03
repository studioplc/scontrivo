import IORedis from "ioredis";

let conn: IORedis | null = null;
export function redis() {
  if (!conn) conn = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null, lazyConnect: false });
  return conn;
}
