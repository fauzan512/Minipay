import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  // Close idle connections quickly so the pool doesn't hand out connections
  // that the server (Neon) has already closed due to its own idle timeout.
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
  allowExitOnIdle: false,
  keepAlive: true,
});

// Prevent unhandled errors on idle clients from crashing the process.
pool.on("error", (err) => {
  console.error("[DB Pool] Unexpected error on idle client:", err);
});

export const db = drizzle(pool, { schema });

export * from "./schema";
