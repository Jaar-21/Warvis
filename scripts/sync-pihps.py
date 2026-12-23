import os
import re
import sys
import duckdb
import psycopg

PRICE_URL = "https://github.com/v0rein/harga-pangan/releases/download/data/price.parquet"
COMMODITY_URL = "https://github.com/v0rein/harga-pangan/releases/download/data/dim_commodity.parquet"
REGION_URL = "https://github.com/v0rein/harga-pangan/releases/download/data/dim_region.parquet"

TIER_PEDAGANG_BESAR = 3


def normalize_name(value: str) -> str:
    text = value.lower().strip()
    text = re.sub(r"^(kabupaten|kab\.?|kota)\s+", "", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return " ".join(text.split())


def main() -> None:
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        print("ERROR: DATABASE_URL environment variable is not set.", file=sys.stderr)
        sys.exit(1)

    # Ambil daftar wilayah aktif dari tabel regions Supabase
    with psycopg.connect(db_url, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name, province FROM regions")
            warvis_regions = cur.fetchall()

    if not warvis_regions:
        print("Tidak ada baris di tabel regions. Selesai tanpa perubahan.")
        return

    region_lookup = {normalize_name(name): (rid, name) for rid, name, _ in warvis_regions}
    print(f"Target wilayah Warvis ({len(region_lookup)}): {[n for _, n in region_lookup.values()]}")

    # Query langsung Parquet release v0rein/harga-pangan via DuckDB httpfs
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs;")

    rows = con.execute(
        f"""
        WITH latest AS (
            SELECT
                p.date,
                p.commodity_id,
                c.name AS commodity_name,
                c.denomination AS unit,
                r.name AS bi_region_name,
                p.price_idr,
                ROW_NUMBER() OVER (
                    PARTITION BY p.region_id, p.commodity_id
                    ORDER BY p.date DESC
                ) AS rn
            FROM '{PRICE_URL}' p
            JOIN '{COMMODITY_URL}' c
              ON c.commodity_id = p.commodity_id AND c.tier = p.tier
            JOIN '{REGION_URL}' r
              ON r.region_id = p.region_id
            WHERE p.tier = {TIER_PEDAGANG_BESAR}
              AND p.region_level = 2
              AND p.withdrawn = false
              AND p.price_idr > 0
              AND p.date >= CURRENT_DATE - INTERVAL '30 days'
        )
        SELECT
            commodity_id,
            commodity_name,
            unit,
            bi_region_name,
            price_idr,
            CAST(date AS VARCHAR) AS price_date
        FROM latest
        WHERE rn = 1
        ORDER BY bi_region_name, commodity_name
        """
    ).fetchall()

    print(f"Total baris terbaru Pedagang Besar (30 hari terakhir) dari PIHPS: {len(rows)}")

    upserts = []
    for commodity_id, commodity_name, unit, bi_region_name, price_idr, price_date in rows:
        matched = region_lookup.get(normalize_name(bi_region_name))
        if not matched:
            continue
        warvis_region_id, warvis_region_name = matched
        row_id = f"pihps-t3-{warvis_region_id}-{commodity_id}"
        upserts.append(
            (
                row_id,
                warvis_region_id,
                warvis_region_name,
                commodity_name,
                unit or "kg",
                int(price_idr),
                price_date,
                "PIHPS",
            )
        )

    if not upserts:
        print("PERINGATAN: Tidak ada wilayah yang cocok dengan nama di tabel regions.")
        return

    # Upsert ke Supabase regional_prices (aman dijalankan ulang tanpa duplikat)
    with psycopg.connect(db_url, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO regional_prices
                    (id, region_id, region_name, commodity, unit, price, price_date, source)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (id) DO UPDATE SET
                    region_name = EXCLUDED.region_name,
                    commodity = EXCLUDED.commodity,
                    unit = EXCLUDED.unit,
                    price = EXCLUDED.price,
                    price_date = EXCLUDED.price_date,
                    source = EXCLUDED.source
                """,
                upserts,
            )
        conn.commit()

    print(f"SUKSES: {len(upserts)} harga Pedagang Besar PIHPS tersimpan/diperbarui di Supabase.")


if __name__ == "__main__":
    main()
