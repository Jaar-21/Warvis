import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export const DEMO_STORE_ID = "store-demo";

const connectionString = process.env.DATABASE_URL;
if (!connectionString || !connectionString.startsWith("postgres")) {
  // Allow Next.js build-time evaluation when env is not yet loaded.
  console.warn("DATABASE_URL (PostgreSQL/Supabase) belum diatur.");
}

const globalForDb = globalThis as unknown as {
  __warvisPgClient?: ReturnType<typeof postgres>;
  __warvisDbInitialized?: boolean;
  __warvisDbInitPromise?: Promise<void> | null;
};

// prepare: false is required when connecting through Supabase Transaction Pooler (PgBouncer).
// Keep pool small and cache on globalThis to avoid exhausting pooler connections in dev/HMR.
export const client =
  globalForDb.__warvisPgClient ??
  postgres(
    connectionString || "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
    {
      prepare: false,
      max: 6,
      idle_timeout: 20,
      connect_timeout: 10,
    }
  );

if (process.env.NODE_ENV !== "production") {
  globalForDb.__warvisPgClient = client;
}

export const db = drizzle(client, { schema });

export async function ensureTables() {
  if (globalForDb.__warvisDbInitialized) return;
  if (!globalForDb.__warvisDbInitPromise) {
    globalForDb.__warvisDbInitPromise = initializeTables()
      .then(() => {
        globalForDb.__warvisDbInitialized = true;
      })
      .catch((error) => {
        globalForDb.__warvisDbInitPromise = null;
        throw error;
      });
  }
  await globalForDb.__warvisDbInitPromise;
}

async function initializeTables() {
  // Schema & columns are already managed via Supabase migrations.
  // Only ensure the demo store row exists without taking ACCESS EXCLUSIVE locks.
  const now = new Date().toISOString();
  await client`
    INSERT INTO public.stores (id, name, province, county, created_at)
    VALUES (${DEMO_STORE_ID}, 'Toko Berkah Jaya', 'DI Yogyakarta', 'Kab. Sleman', ${now})
    ON CONFLICT (id) DO NOTHING
  `;
}
