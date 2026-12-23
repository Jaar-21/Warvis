"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

type ScannerMode = "nota" | "barcode" | "keluar";

interface QueueEvent {
  id: string;
  deviceName: string;
  mode: ScannerMode;
  status: "pending" | "consumed";
  createdAt: string;
  payload: Record<string, unknown>;
}

const DEVICE_STORAGE_KEY = "warvis-scanner-device-name";
const TOKEN_STORAGE_KEY = "warvis-scanner-sync-token";
const BARCODE_READER_ID = "warvis-barcode-reader";

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

export default function HpPemindaiPage() {
  const [mode, setMode] = useState<ScannerMode>("barcode");
  const [intakeStage, setIntakeStage] = useState<"kemasan" | "nota">("kemasan");
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [storeName, setStoreName] = useState("Laptop Toko");
  const [deviceName, setDeviceName] = useState("HP Pemindai");
  const [syncTokenInput, setSyncTokenInput] = useState("");
  const [pairOpen, setPairOpen] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [pairedOk, setPairedOk] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: "ok" | "err" | "info";
    text: string;
  } | null>(null);
  const [queue, setQueue] = useState<QueueEvent[]>([]);

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const loadQueue = useCallback(async (tokenOverride?: string) => {
    try {
      const token =
        tokenOverride ||
        syncTokenInput ||
        (typeof window !== "undefined"
          ? window.localStorage.getItem(TOKEN_STORAGE_KEY) || ""
          : "");
      const res = await fetch("/api/scanner/events", {
        cache: "no-store",
        headers: token ? { "x-warvis-sync-token": token } : undefined,
      });
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json.events)) {
        setQueue(json.events);
      }
    } catch {
      // abaikan error jaringan sementara
    }
  }, [syncTokenInput]);

  useEffect(() => {
    void (async () => {
      try {
        const urlToken =
          new URLSearchParams(window.location.search).get("token")?.trim() || "";
        const savedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY) || "";
        const activeToken = urlToken || savedToken;
        if (urlToken) {
          window.localStorage.setItem(TOKEN_STORAGE_KEY, urlToken);
        }
        if (activeToken) {
          setSyncTokenInput(activeToken);
        }

        const savedName = window.localStorage.getItem(DEVICE_STORAGE_KEY) || "HP Pemindai";
        setDeviceName(savedName);

        const pairQuery = activeToken
          ? `/api/scanner/pair?token=${encodeURIComponent(activeToken)}`
          : "/api/scanner/pair";
        const res = await fetch(pairQuery, {
          cache: "no-store",
          headers: activeToken ? { "x-warvis-sync-token": activeToken } : undefined,
        });
        if (res.ok) {
          const json = await res.json();
          if (json.storeName) setStoreName(json.storeName);
          if (json.syncToken) {
            setSyncTokenInput(json.syncToken);
            window.localStorage.setItem(TOKEN_STORAGE_KEY, json.syncToken);
          }

          // Auto-pair immediately when opened from QR Code (?token=...)
          if (urlToken) {
            const autoRes = await fetch("/api/scanner/pair", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-warvis-sync-token": urlToken,
              },
              body: JSON.stringify({
                deviceName: savedName,
                syncToken: urlToken,
                role: "HP Pemindai (QR)",
              }),
            });
            if (autoRes.ok) {
              setPairedOk(true);
              setNotice({
                type: "ok",
                text: `Otomatis terhubung ke ${json.storeName || "Toko"}! Siap scan tanpa login.`,
              });
            }
          } else if (Array.isArray(json.devices) && json.devices.length > 0) {
            setPairedOk(true);
          }
        }
        await loadQueue(activeToken);
      } catch {
        // ignore
      }
    })();
  }, [loadQueue]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadQueue();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadQueue]);

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        await inst.stop();
      } catch {
        // already stopped
      }
      try {
        inst.clear();
      } catch {
        // ignore
      }
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      const inst = scannerRef.current;
      scannerRef.current = null;
      if (inst) {
        void inst
          .stop()
          .catch(() => undefined)
          .finally(() => {
            try {
              inst.clear();
            } catch {
              // ignore
            }
          });
      }
    };
  }, []);

  const sendBarcode = useCallback(
    async (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) return;
      setBusy(true);
      try {
        const token =
          syncTokenInput ||
          (typeof window !== "undefined"
            ? window.localStorage.getItem(TOKEN_STORAGE_KEY) || ""
            : "");
        const res = await fetch("/api/scanner/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "x-warvis-sync-token": token } : {}),
          },
          body: JSON.stringify({
            mode: "barcode",
            deviceName: deviceName.trim() || "HP Pemindai",
            payload: { code: trimmed },
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Gagal mengirim barcode.");
        const matchedName = json.event?.payload?.matchedProductName;
        setNotice({
          type: matchedName ? "ok" : "info",
          text: matchedName
            ? `Terkirim ke Kasir: ${matchedName} (${trimmed})`
            : `Barcode ${trimmed} terkirim (belum terdaftar di katalog toko).`,
        });
        setManualCode("");
        await loadQueue();
      } catch (err) {
        setNotice({
          type: "err",
          text: err instanceof Error ? err.message : "Gagal mengirim barcode.",
        });
      } finally {
        setBusy(false);
      }
    },
    [deviceName, loadQueue]
  );

  const startCamera = async () => {
    setNotice(null);
    await stopCamera();
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode(BARCODE_READER_ID);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 320, height: 210 } },
        (decodedText) => {
          const now = Date.now();
          if (
            lastScanRef.current.code === decodedText &&
            now - lastScanRef.current.at < 2000
          ) {
            return;
          }
          lastScanRef.current = { code: decodedText, at: now };
          void sendBarcode(decodedText);
        },
        () => {
          // abaikan error frame tanpa barcode
        }
      );
      setCameraActive(true);
    } catch (err) {
      scannerRef.current = null;
      setCameraActive(false);
      setNotice({
        type: "err",
        text:
          err instanceof Error
            ? `Kamera gagal dibuka: ${err.message}. Gunakan input manual di bawah.`
            : "Kamera gagal dibuka. Gunakan input manual di bawah.",
      });
    }
  };

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/scanner/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceName: deviceName.trim(),
          role: "Pemindai Kasir / Nota",
          ...(syncTokenInput.trim() ? { syncToken: syncTokenInput.trim() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menghubungkan perangkat.");
      window.localStorage.setItem(DEVICE_STORAGE_KEY, json.device.name);
      setDeviceName(json.device.name);
      if (json.storeName) setStoreName(json.storeName);
      setPairedOk(true);
      setPairOpen(false);
      setNotice({
        type: "ok",
        text: `Perangkat "${json.device.name}" terhubung ke ${json.storeName}.`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menghubungkan perangkat.",
      });
    } finally {
      setPairing(false);
    }
  };

  const handleIntakeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setNotice({
      type: "info",
      text:
        intakeStage === "kemasan"
          ? "Membaca foto kemasan dengan AI..."
          : "Membaca nota & mencocokkan dengan foto kemasan...",
    });
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", intakeStage);
      if (activeDraftId) formData.append("draftId", activeDraftId);

      const res = await fetch("/api/intake/extract", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal membaca foto.");

      const draftId = String(json.draftId || "");
      setActiveDraftId(intakeStage === "nota" ? null : draftId);

      await fetch("/api/scanner/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "nota",
          deviceName: deviceName.trim() || "HP Pemindai",
          payload: {
            draftId,
            stage: intakeStage,
            itemsCount: Array.isArray(json.items) ? json.items.length : 0,
            mismatches: json.summary?.mismatches ?? 0,
          },
        }),
      });

      setNotice({
        type: "ok",
        text:
          intakeStage === "kemasan"
            ? `Foto kemasan terkirim (${json.items?.length ?? 0} item di draf ${draftId}). Lanjut foto nota saat selesai.`
            : `Nota terkirim & dicocokkan (${json.items?.length ?? 0} item, ${json.summary?.mismatches ?? 0} selisih). Cek laptop Barang Masuk.`,
      });
      await loadQueue();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memproses foto.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStockOutFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setNotice({
      type: "info",
      text: "Membaca foto barang keluar dengan AI...",
    });
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/stock-out/extract", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal membaca foto barang.");

      await fetch("/api/scanner/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "keluar",
          deviceName: deviceName.trim() || "HP Pemindai",
          payload: json,
        }),
      });

      setNotice({
        type: "ok",
        text: `Barang keluar terkirim: ${json.productName || json.rawName}. Cek laptop untuk konfirmasi.`,
      });
      await loadQueue();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memproses foto.",
      });
    } finally {
      setBusy(false);
    }
  };

  const queueLabel = (q: QueueEvent) => {
    if (q.mode === "barcode") {
      return `Barcode: ${String(
        q.payload.matchedProductName || q.payload.code || "-"
      )}`;
    }
    if (q.mode === "nota") {
      const stage = q.payload.stage === "kemasan" ? "Kemasan Masuk" : "Nota Masuk";
      return `${stage} (${Number(q.payload.itemsCount || 0)} item)`;
    }
    return `Barang Keluar: ${String(
      q.payload.productName || q.payload.rawName || "-"
    )}`;
  };

  return (
    <div className="min-h-screen bg-light-primary text-white flex flex-col items-center justify-between p-4 pixel-grid-navy">
      <div className="w-full max-w-md flex flex-col gap-4">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b-2 border-light-primary-container pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/images/mascot.png"
              alt="Warvis"
              className="w-10 h-10 rounded-md border-2 border-light-secondary-container object-cover shrink-0"
            />
            <div className="min-w-0">
              <p className="font-headline text-title-md font-bold text-light-secondary-container truncate">
                WARVIS HP PEMINDAI
              </p>
              <p className="font-mono text-[10px] text-success-container truncate">
                ● {pairedOk ? `${deviceName} → ${storeName}` : `Terhubung ke ${storeName}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void stopCamera();
                if (typeof window !== "undefined") {
                  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
                }
                setSyncTokenInput("");
                setPairedOk(false);
                setQueue([]);
                setNotice({
                  type: "info",
                  text: "Perangkat keluar dari sesi pemindai. Scan QR lagi untuk menghubungkan.",
                });
              }}
              className="px-2.5 py-1.5 bg-light-error-container text-light-on-error-container border-2 border-light-error rounded-md font-label text-label-sm font-bold"
            >
              Keluar
            </button>
            <Link
              href="/"
              className="px-2.5 py-1.5 bg-light-primary-container border-2 border-light-on-primary-container rounded-md font-label text-label-sm font-bold"
            >
              Dashboard
            </Link>
          </div>
        </header>

        {/* Collapsible Pairing Bar */}
        <section className="bg-light-primary-container border-2 border-light-on-primary-container/50 rounded-md overflow-hidden">
          <button
            type="button"
            onClick={() => setPairOpen((prev) => !prev)}
            className="w-full px-3 py-2 flex items-center justify-between font-label text-[12px] font-bold text-light-secondary-container"
          >
            <span>Hubungkan Perangkat ({deviceName})</span>
            <span>{pairOpen ? "▲" : "▼"}</span>
          </button>
          {pairOpen && (
            <form onSubmit={handlePair} className="p-3 border-t border-light-on-primary-container/40 flex flex-col gap-2">
              <input
                type="text"
                required
                minLength={2}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Nama perangkat (cth: Redmi Note 13)"
                className="w-full px-2.5 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-sm font-body text-[12px]"
              />
              <input
                type="text"
                value={syncTokenInput}
                onChange={(e) => setSyncTokenInput(e.target.value)}
                placeholder="Token sinkronisasi dari Pengaturan (opsional)"
                className="w-full px-2.5 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-sm font-mono text-[12px]"
              />
              <button
                type="submit"
                disabled={pairing}
                className="w-full py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-sm font-label text-[12px] font-bold disabled:opacity-50"
              >
                {pairing ? "Menghubungkan..." : "Simpan & Hubungkan"}
              </button>
            </form>
          )}
        </section>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "barcode", label: "Barcode Kasir" },
              { id: "nota", label: "Nota Masuk" },
              { id: "keluar", label: "Barang Keluar" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                if (m.id !== "barcode") void stopCamera();
                setMode(m.id);
                setNotice(null);
              }}
              className={`py-2 px-1 border-2 rounded-md font-label text-[12px] font-bold ${
                mode === m.id
                  ? "bg-light-secondary-container text-light-on-secondary-container border-white"
                  : "bg-light-primary-container text-white border-light-on-primary-container/50"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Status Notice */}
        {notice && (
          <div
            className={`p-2.5 border-2 rounded-md font-body text-[12px] ${
              notice.type === "ok"
                ? "bg-success-container text-on-success-container border-success"
                : notice.type === "err"
                ? "bg-light-error-container text-light-on-error-container border-light-error"
                : "bg-warning-container text-on-warning-container border-warning"
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Active Scanner Workspace */}
        {mode === "barcode" && (
          <section className="flex flex-col gap-3">
            <div className="relative w-full min-h-[380px] sm:min-h-[420px] bg-black border-4 border-light-secondary-container rounded-md overflow-hidden pixel-shadow-yellow flex items-center justify-center">
              <div id={BARCODE_READER_ID} className="w-full" />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                  <span className="material-symbols-outlined text-4xl text-light-secondary-container mb-2">
                    barcode_scanner
                  </span>
                  <p className="font-mono text-[11px] text-light-secondary-container">
                    Klik tombol di bawah untuk membuka kamera barcode
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
              className="w-full py-3 bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-headline text-title-md font-bold flex items-center justify-center gap-2 pixel-shadow-sm"
            >
              <span className="material-symbols-outlined">
                {cameraActive ? "stop_circle" : "photo_camera"}
              </span>
              <span>{cameraActive ? "Hentikan Kamera" : "Buka Kamera Barcode"}</span>
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendBarcode(manualCode);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Atau ketik barcode / SKU..."
                className="flex-1 px-3 py-2 bg-white text-light-primary border-2 border-light-secondary-container rounded-md font-mono text-[12px]"
              />
              <button
                type="submit"
                disabled={busy || !manualCode.trim()}
                className="px-4 py-2 bg-light-primary-container border-2 border-white rounded-md font-label text-[12px] font-bold disabled:opacity-50"
              >
                Kirim
              </button>
            </form>
          </section>
        )}

        {mode === "nota" && (
          <section className="flex flex-col gap-3 bg-light-primary-container border-2 border-light-secondary-container rounded-md p-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIntakeStage("kemasan")}
                className={`py-2 border-2 rounded-sm font-label text-[12px] font-bold ${
                  intakeStage === "kemasan"
                    ? "bg-light-secondary-container text-light-on-secondary-container border-white"
                    : "bg-light-primary text-white border-light-on-primary-container/50"
                }`}
              >
                1. Foto Kemasan
              </button>
              <button
                type="button"
                onClick={() => setIntakeStage("nota")}
                className={`py-2 border-2 rounded-sm font-label text-[12px] font-bold ${
                  intakeStage === "nota"
                    ? "bg-light-secondary-container text-light-on-secondary-container border-white"
                    : "bg-light-primary text-white border-light-on-primary-container/50"
                }`}
              >
                2. Foto Nota
              </button>
            </div>

            {activeDraftId && (
              <div className="flex items-center justify-between px-2.5 py-1.5 bg-light-primary border border-light-secondary-container rounded-sm font-mono text-[10px]">
                <span>Draf aktif: {activeDraftId}</span>
                <button
                  type="button"
                  onClick={() => setActiveDraftId(null)}
                  className="underline text-light-secondary-container"
                >
                  Reset
                </button>
              </div>
            )}

            <p className="font-body text-[12px] text-light-on-primary-container">
              {intakeStage === "kemasan"
                ? "Foto kemasan barang satu per satu. Semua item akan dikumpulkan ke draf aktif."
                : "Foto nota belanja supplier. AI akan mencocokkannya 1-per-1 terhadap foto kemasan."}
            </p>

            <label
              className={`w-full py-3.5 text-center cursor-pointer bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-headline text-title-md font-bold flex items-center justify-center gap-2 pixel-shadow-sm ${
                busy ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={busy}
                className="hidden"
                onChange={handleIntakeFile}
              />
              <span className="material-symbols-outlined">photo_camera</span>
              <span>
                {busy
                  ? "Memproses AI..."
                  : intakeStage === "kemasan"
                  ? "Foto Kemasan & Kirim"
                  : "Foto Nota & Cocokkan"}
              </span>
            </label>
          </section>
        )}

        {mode === "keluar" && (
          <section className="flex flex-col gap-3 bg-light-primary-container border-2 border-light-secondary-container rounded-md p-4">
            <p className="font-body text-[12px] text-light-on-primary-container">
              Foto barang rusak, bocor, atau mendekati kedaluwarsa. AI akan mengenali barang &amp; mengirimnya ke form Barang Keluar di laptop.
            </p>
            <label
              className={`w-full py-3.5 text-center cursor-pointer bg-light-secondary-container text-light-on-secondary-container border-2 border-white rounded-md font-headline text-title-md font-bold flex items-center justify-center gap-2 pixel-shadow-sm ${
                busy ? "opacity-50 pointer-events-none" : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={busy}
                className="hidden"
                onChange={handleStockOutFile}
              />
              <span className="material-symbols-outlined">photo_camera</span>
              <span>{busy ? "Memproses AI..." : "Foto Barang Keluar & Kirim"}</span>
            </label>
          </section>
        )}

        {/* Sync Queue */}
        <section className="bg-light-primary-container border-2 border-light-on-primary-container/40 rounded-md p-3.5">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-headline text-label-lg font-bold text-light-secondary-container">
              Antrean Sinkron Laptop ({queue.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadQueue()}
              className="font-mono text-[10px] underline text-light-on-primary-container"
            >
              Segarkan
            </button>
          </div>
          <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
            {queue.length === 0 ? (
              <p className="font-body text-[12px] text-light-on-primary-container">
                Belum ada hasil pindai yang dikirim.
              </p>
            ) : (
              queue.map((q) => (
                <div
                  key={q.id}
                  className="flex items-center justify-between gap-2 p-2 bg-light-primary border border-light-on-primary-container/30 rounded-sm font-mono text-[11px]"
                >
                  <span className="truncate">
                    {queueLabel(q)} • {formatTime(q.createdAt)}
                  </span>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded-sm font-bold ${
                      q.status === "consumed"
                        ? "bg-success-container text-on-success-container"
                        : "bg-warning-container text-on-warning-container"
                    }`}
                  >
                    {q.status === "consumed" ? "Diterima Laptop" : "Menunggu Laptop"}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
