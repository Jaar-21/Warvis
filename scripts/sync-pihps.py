import os
import re
import sys
import duckdb
import psycopg

PRICE_URL = "https://github.com/v0rein/harga-pangan/releases/download/data/price.parquet"
COMMODITY_URL = "https://github.com/v0rein/harga-pangan/releases/download/data/dim_commodity.parquet"
REGION_URL = "https://github.com/v0rein/harga-pangan/releases/download/data/dim_region.parquet"

TIER_PEDAGANG_BESAR = 3

# Kota-kota besar lintas pulau yang disurvei PIHPS BI (tetap ringan untuk Supabase Free & Vercel)
EXTRA_MAJOR_CITIES = [
    "balikpapan",
    "tarakan",
    "banjarmasin",
    "pontianak",
    "palangkaraya",
    "jakarta pusat",
    "bandung",
    "semarang",
    "surakarta",
    "surabaya",
    "malang",
    "serang",
    "denpasar",
    "medan",
    "palembang",
    "pekanbaru",
    "bandar lampung",
    "padang",
    "makassar",
    "manado",
]


def normalize_name(value: str) -> str:
    text = value.lower().strip()
    text = re.sub(r"^(kabupaten|kab\.?|kota)\s+", "", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return " ".join(text.split())


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower().strip()).strip("-")


def main() -> None:
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        print("ERROR: DATABASE_URL environment variable is not set.", file=sys.stderr)
        sys.exit(1)

    # 1. Ambil wilayah yang sudah ada di tabel regions Supabase
    with psycopg.connect(db_url, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name, province FROM regions")
            warvis_regions = cur.fetchall()

    region_lookup = {normalize_name(name): (rid, name) for rid, name, _ in warvis_regions}
    target_names = set(region_lookup.keys()) | set(EXTRA_MAJOR_CITIES)
    print(f"Total target nama wilayah: {len(target_names)}")

    # 2. Query langsung Parquet release v0rein/harga-pangan via DuckDB httpfs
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
                COALESCE(prov.name, 'Indonesia') AS province_name,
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
            LEFT JOIN '{REGION_URL}' prov
              ON prov.region_id = r.province_id AND prov.region_level = 1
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
            province_name,
            price_idr,
            CAST(date AS VARCHAR) AS price_date
        FROM latest
        WHERE rn = 1
        ORDER BY bi_region_name, commodity_name
        """
    ).fetchall()

    print(f"Total baris terbaru Pedagang Besar dari PIHPS: {len(rows)}")

    new_regions: dict[str, tuple[str, str, str, bool, bool]] = {}
    upserts = []

    for commodity_id, commodity_name, unit, bi_region_name, province_name, price_idr, price_date in rows:
        norm = normalize_name(bi_region_name)
        if norm not in target_names:
            continue

        matched = region_lookup.get(norm)
        if matched:
            warvis_region_id, warvis_region_name = matched
        else:
            warvis_region_id = f"reg-{slugify(bi_region_name)}"
            warvis_region_name = bi_region_name
            region_lookup[norm] = (warvis_region_id, warvis_region_name)
            new_regions[warvis_region_id] = (
                warvis_region_id,
                warvis_region_name,
                province_name,
                False,
                True,
            )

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
        print("PERINGATAN: Tidak ada wilayah yang cocok dengan data PIHPS.")
        return

    # 3. Simpan kota baru ke regions, lalu upsert harga ke regional_prices
    with psycopg.connect(db_url, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            if new_regions:
                cur.executemany(
                    """
                    INSERT INTO regions (id, name, province, is_home_region, pihps_available)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    list(new_regions.values()),
                )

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

    print(
        f"SUKSES: {len(new_regions)} kota baru ditambahkan ke regions, "
        f"{len(upserts)} harga Pedagang Besar PIHPS tersimpan/diperbarui di regional_prices."
    )


if __name__ == "__main__":
    main()
