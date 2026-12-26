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
};

// prepare: false is required when connecting through Supabase Transaction Pooler (PgBouncer).
// Keep pool small and cache on globalThis to avoid exhausting pooler connections in dev/HMR.
export const client =
  globalForDb.__warvisPgClient ??
  postgres(
    connectionString || "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
    {
      prepare: false,
      max: 4,
      idle_timeout: 20,
      connect_timeout: 10,
    }
  );

if (process.env.NODE_ENV !== "production") {
  globalForDb.__warvisPgClient = client;
}

export const db = drizzle(client, { schema });

let initialization: Promise<void> | null = null;

export async function ensureTables() {
  if (!initialization) {
    initialization = initializeTables().catch((error) => {
      initialization = null;
      throw error;
    });
  }
  await initialization;
}

async function initializeTables() {
  // Schema is managed via Supabase migrations (`create_warvis_schema`).
  // Here we only ensure the demo store row exists for seeding compatibility.
  const now = new Date().toISOString();
  await client`
    ALTER TABLE public.store_settings
    ADD COLUMN IF NOT EXISTS payment_methods_json text NOT NULL DEFAULT '{}'
  `;
  await client`
    ALTER TABLE public.store_settings
    ADD COLUMN IF NOT EXISTS email_schedule_freq text NOT NULL DEFAULT 'harian'
  `;
  await client`
    ALTER TABLE public.store_settings
    ADD COLUMN IF NOT EXISTS email_schedule_time text NOT NULL DEFAULT '08:00'
  `;
  await client`
    ALTER TABLE public.store_settings
    ADD COLUMN IF NOT EXISTS email_last_sent_at text
  `;
  await client`
    INSERT INTO public.stores (id, name, province, county, created_at)
    VALUES (${DEMO_STORE_ID}, 'Toko Berkah Jaya', 'DI Yogyakarta', 'Kab. Sleman', ${now})
    ON CONFLICT (id) DO NOTHING
  `;
}
