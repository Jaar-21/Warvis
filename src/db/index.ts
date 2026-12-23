import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

export const DEMO_STORE_ID = "store-demo";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const globalForDb = globalThis as unknown as {
  postgresClient?: ReturnType<typeof postgres>;
};

export const client =
  globalForDb.postgresClient ??
  postgres(connectionString, {
    prepare: false,
    max: 5,
    idle_timeout: 20,
    connect_timeout: 15,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.postgresClient = client;
}

export const db = drizzle(client, { schema });

let initialization: Promise<void> | null = null;

export async function ensureTables() {
  if (!initialization) {
    initialization = client`SELECT 1`
      .then(() => undefined)
      .catch((error) => {
        initialization = null;
        throw error;
      });
  }
  await initialization;
}
