import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Server-only. Never import this file from client components.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  // Fail loudly and clearly rather than silently skipping persistence.
  // The history feature is additive — if this is missing, routes using it
  // should catch the error and degrade gracefully (see route.ts changes).
  console.warn(
    "[db] DATABASE_URL is not set. History/persistent duplicate checks will fail until it is configured."
  );
}

// `prepare: false` is required for connection poolers like Supabase's
// transaction pooler (pgbouncer), which don't support prepared statements.
const client = connectionString
  ? postgres(connectionString, { prepare: false, max: 1 })
  : null;

export const db = client ? drizzle(client, { schema }) : null;