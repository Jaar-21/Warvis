"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { compressImageForUpload, parseVisionApiResponse } from "@/lib/imageCompress";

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
const DEVICE_ID_STORAGE_KEY = "warvis-scanner-device-id";
const TOKEN_STORAGE_KEY = "warvis-scanner-sync-token";

function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY) || "";
  if (!id) {
    id = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
  }
  return id;
}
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
  const [storeName, setStoreName] = useState("");
  const [deviceName, setDeviceName] = useState("HP Pemindai");
  const [syncTokenInput, setSyncTokenInput] = useState("");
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

  const disconnectLocal = useCallback((message?: string) => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.history.replaceState({}, "", "/hp-pemindai");
    }
    setSyncTokenInput("");
    setStoreName("");
    setPairedOk(false);
    setQueue([]);
    if (message) setNotice({ type: "info", text: message });
  }, []);

  const loadQueue = useCallback(async (tokenOverride?: string) => {
    try {
      const token =
        tokenOverride ||
        syncTokenInput ||
        (typeof window !== "undefined"
          ? window.localStorage.getItem(TOKEN_STORAGE_KEY) || ""
          : "");
      if (!token) return;
      const res = await fetch("/api/scanner/events", {
        cache: "no-store",
        headers: { "x-warvis-sync-token": token },
      });
      if (res.status === 401 || res.status === 403) {
        disconnectLocal("Sesi pemindai berakhir atau token tidak valid. Masukkan token baru untuk terhubung.");
        return;
      }
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json.events)) {
        setQueue(json.events);
      }
    } catch {
      // abaikan error jaringan sementara
    }
  }, [syncTokenInput, disconnectLocal]);

  useEffect(() => {
    void (async () => {
      try {
        const urlToken =
          new URLSearchParams(window.location.search).get("token")?.trim() || "";
        const savedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY) || "";
        const activeToken = urlToken || savedToken;
        const savedName = window.localStorage.getItem(DEVICE_STORAGE_KEY) || "HP Pemindai";
        setDeviceName(savedName);

        // Never silently re-pair using main login cookie without an explicit token
        if (!activeToken) {
          setPairedOk(false);
          setStoreName("");
          return;
        }

        if (urlToken) {
          window.localStorage.setItem(TOKEN_STORAGE_KEY, urlToken);
        }
        setSyncTokenInput(activeToken);

        const res = await fetch(
          `/api/scanner/pair?token=${encodeURIComponent(activeToken)}`,
          {
            cache: "no-store",
            headers: { "x-warvis-sync-token": activeToken },
          }
        );
        if (res.status === 401 || res.status === 403) {
          disconnectLocal("Token sinkronisasi tidak lagi valid. Masukkan token terbaru dari Pengaturan.");
          return;
        }
        if (!res.ok) return;

        const json = await res.json();
        if (json.storeName) setStoreName(json.storeName);
        if (json.syncToken) {
          setSyncTokenInput(json.syncToken);
          window.localStorage.setItem(TOKEN_STORAGE_KEY, json.syncToken);
        }

        if (urlToken) {
          const autoRes = await fetch("/api/scanner/pair", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-warvis-sync-token": urlToken,
            },
            body: JSON.stringify({
              deviceId: getOrCreateDeviceId(),
              deviceName: savedName,
              syncToken: urlToken,
              role: "HP Pemindai (QR)",
            }),
          });
          if (autoRes.ok) {
            setPairedOk(true);
            setNotice({
              type: "ok",
              text: `Otomatis terhubung ke ${json.storeName || "Toko"}! Siap scan.`,
            });
          }
        } else {
          const myId = getOrCreateDeviceId();
          const devices = Array.isArray(json.devices) ? json.devices : [];
          const stillPaired = devices.some(
            (d: { id?: string; name?: string }) =>
              d.id === myId || d.name === savedName
          );
          if (stillPaired) {
            setPairedOk(true);
          } else {
            disconnectLocal("Perangkat ini telah diputus dari toko. Masukkan token untuk menghubungkan lagi.");
            return;
          }
        }
        await loadQueue(activeToken);
      } catch {
        // ignore
      }
    })();
  }, [loadQueue, disconnectLocal]);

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
        if (res.status === 401 || res.status === 403) {
          disconnectLocal("Sesi pemindai berakhir atau token tidak valid. Hubungkan ulang perangkat.");
          return;
        }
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
    [deviceName, loadQueue, syncTokenInput, disconnectLocal]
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
    const token = syncTokenInput.trim();
    if (!token) {
      setNotice({ type: "err", text: "Masukkan Token Sinkronisasi dari menu Pengaturan toko." });
      return;
    }
    setPairing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/scanner/pair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-warvis-sync-token": token,
        },
        body: JSON.stringify({
          deviceId: getOrCreateDeviceId(),
          deviceName: deviceName.trim() || "HP Pemindai",
          role: "Pemindai Kasir / Nota",
          syncToken: token,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menghubungkan perangkat.");
      window.localStorage.setItem(DEVICE_STORAGE_KEY, json.device.name);
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      setDeviceName(json.device.name);
      if (json.storeName) setStoreName(json.storeName);
      setPairedOk(true);
      setNotice({
        type: "ok",
        text: `Perangkat "${json.device.name}" terhubung ke ${json.storeName}.`,
      });
      await loadQueue(token);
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
      const compressedFile = await compressImageForUpload(file);
      const formData = new FormData();
      formData.append("file", compressedFile);
      formData.append("mode", intakeStage);
      if (activeDraftId) formData.append("draftId", activeDraftId);

      const res = await fetch("/api/intake/extract", {
        method: "POST",
        body: formData,
      });
      const json = await parseVisionApiResponse<{
        draftId?: string;
        items?: unknown[];
        summary?: { mismatches?: number };
      }>(res, "Gagal membaca foto.");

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
      const compressedFile = await compressImageForUpload(file);
      const formData = new FormData();
      formData.append("file", compressedFile);
      const res = await fetch("/api/stock-out/extract", {
        method: "POST",
        body: formData,
      });
      const json = await parseVisionApiResponse<{
        productName?: string;
        rawName?: string;
      }>(res, "Gagal membaca foto barang.");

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
    <div className="min-h-screen bg-[#00142F] text-white flex flex-col items-center p-3 sm:p-5 pixel-grid-navy">
      <div className="w-full max-w-md flex flex-col gap-3.5">
        {/* Top Bar */}
        <header className="bg-[#091930] border-2 border-[#2B4570] rounded-md p-3 flex items-center justify-between gap-2 shadow-[3px_3px_0_#000B1A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/images/mascot.png"
              alt="Warvis"
              className="w-10 h-10 rounded-sm border-2 border-[#FDCC22] bg-[#00142F] object-cover shrink-0"
              style={{ imageRendering: "pixelated" }}
            />
            <div className="min-w-0">
              <p className="font-headline text-[15px] font-bold text-white tracking-tight truncate">
                WARVIS PEMINDAI
              </p>
              <p className={`font-mono text-[10px] truncate flex items-center gap-1 ${pairedOk ? "text-[#86EFAC]" : "text-[#FDE68A]"}`}>
                <span className={`inline-block w-1.5 h-1.5 rounded-full ${pairedOk ? "bg-[#4ADE80]" : "bg-[#FACC15]"}`} />
                <span className="truncate">
                  {pairedOk ? `${deviceName} · ${storeName || "Toko"}` : "Belum terhubung"}
                </span>
              </p>
            </div>
          </div>
          {pairedOk && (
            <button
              type="button"
              onClick={async () => {
                void stopCamera();
                const token =
                  syncTokenInput ||
                  (typeof window !== "undefined"
                    ? window.localStorage.getItem(TOKEN_STORAGE_KEY) || ""
                    : "");
                if (token) {
                  await fetch("/api/scanner/pair", {
                    method: "DELETE",
                    headers: {
                      "Content-Type": "application/json",
                      "x-warvis-sync-token": token,
                    },
                    body: JSON.stringify({
                      deviceId: getOrCreateDeviceId(),
                      deviceName,
                      syncToken: token,
                    }),
                  }).catch(() => undefined);
                }
                disconnectLocal("Perangkat keluar dari sesi pemindai. Masukkan token atau scan QR lagi untuk menghubungkan.");
              }}
              className="px-3 py-1.5 bg-[#DC2626]/20 text-[#FCA5A5] border border-[#EF4444]/60 rounded-sm font-label text-[11px] font-bold hover:bg-[#DC2626]/30 shrink-0 cursor-pointer"
            >
              Putus
            </button>
          )}
        </header>

        {/* Status Notice */}
        {notice && (
          <div
            className={`px-3 py-2 border rounded-md font-body text-[12px] ${
              notice.type === "ok"
                ? "bg-[#22C55E]/15 text-[#86EFAC] border-[#22C55E]/50"
                : notice.type === "err"
                ? "bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/50"
                : "bg-[#FDCC22]/15 text-[#FDE68A] border-[#FDCC22]/50"
            }`}
          >
            {notice.text}
          </div>
        )}

        {!pairedOk ? (
          <section className="bg-[#091930] border-2 border-[#FDCC22] rounded-md p-5 flex flex-col gap-4 shadow-[4px_4px_0_#000B1A]">
            <div>
              <h1 className="font-headline text-[18px] font-bold text-white">
                Hubungkan Perangkat
              </h1>
              <p className="font-body text-[12px] text-[#CBD5E1] mt-1">
                Masukkan Token Sinkronisasi dari menu Pengaturan di laptop toko, atau scan QR pairing langsung.
              </p>
            </div>
            <form onSubmit={handlePair} className="flex flex-col gap-3">
              <div>
                <label className="font-mono text-[10px] font-bold uppercase text-[#FDCC22] block mb-1">
                  Nama Perangkat
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="HP Kasir / HP Gudang"
                  className="w-full px-3 py-2.5 !bg-white !text-[#00142F] placeholder:!text-slate-500 border-2 border-[#2B4570] rounded-sm font-body text-[13px] font-bold"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase text-[#FDCC22] block mb-1">
                  Token Sinkronisasi
                </label>
                <input
                  type="text"
                  value={syncTokenInput}
                  onChange={(e) => setSyncTokenInput(e.target.value)}
                  placeholder="Contoh: WRV-A1B2C3D4"
                  className="w-full px-3 py-2.5 !bg-white !text-[#00142F] placeholder:!text-slate-500 border-2 border-[#2B4570] rounded-sm font-mono text-[13px] font-bold uppercase"
                />
              </div>
              <button
                type="submit"
                disabled={pairing || !syncTokenInput.trim()}
                className="w-full py-3 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[14px] font-extrabold shadow-[3px_3px_0_#000B1A] disabled:opacity-50 cursor-pointer"
              >
                {pairing ? "Menghubungkan..." : "Hubungkan Perangkat"}
              </button>
            </form>
            <Link href="/" className="text-center font-mono text-[11px] text-[#94A3B8] underline hover:text-[#FDCC22]">
              ← Kembali ke Dashboard
            </Link>
          </section>
        ) : (
        <>
        {/* Mode Switcher */}
        <div className="bg-[#091930] border-2 border-[#2B4570] rounded-md p-1 grid grid-cols-3 gap-1">
          {(
            [
              { id: "barcode", label: "Barcode" },
              { id: "nota", label: "Nota Masuk" },
              { id: "keluar", label: "Brg Keluar" },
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
              className={`py-2 px-2 rounded-sm font-label text-[12px] font-bold transition-colors whitespace-nowrap ${
                mode === m.id
                  ? "bg-[#FDCC22] text-[#00142F] shadow-[2px_2px_0_#000B1A]"
                  : "text-[#CBD5E1] hover:bg-[#0F2342]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Active Scanner Workspace */}
        {mode === "barcode" && (
          <section className="flex flex-col gap-3">
            <div className="relative w-full min-h-[300px] sm:min-h-[340px] bg-[#060E1A] border-2 border-[#FDCC22] rounded-md overflow-hidden shadow-[4px_4px_0_#000B1A] flex items-center justify-center">
              <div id={BARCODE_READER_ID} className="w-full" />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-2.5">
                  <div className="w-14 h-14 rounded-md border-2 border-[#FDCC22]/50 bg-[#0F2342] flex items-center justify-center">
                    <MaterialIcon name="barcode_scanner" className="material-symbols-outlined text-3xl text-[#FDCC22]" />
                  </div>
                  <p className="font-label text-[12px] font-bold text-white">
                    Kamera Siap Memindai
                  </p>
                  <p className="font-body text-[11px] text-[#94A3B8]">
                    Tekan tombol di bawah untuk mulai scan barcode ke Kasir
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
              className={`w-full py-3 border-2 rounded-md font-headline text-[14px] font-bold flex items-center justify-center gap-2 shadow-[3px_3px_0_#000B1A] active:translate-y-[1px] transition-all ${
                cameraActive
                  ? "bg-[#DC2626] text-white border-[#FCA5A5]"
                  : "bg-[#FDCC22] text-[#00142F] border-[#00142F] hover:bg-[#FACC15]"
              }`}
            >
              <MaterialIcon name={cameraActive ? "stop_circle" : "photo_camera"} className="material-symbols-outlined text-[20px]" />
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
                placeholder="Atau ketik kode barcode..."
                className="flex-1 px-3 py-2 !bg-white !text-[#00142F] placeholder:!text-slate-500 border-2 border-[#2B4570] rounded-md font-mono text-[12px]"
              />
              <button
                type="submit"
                disabled={busy || !manualCode.trim()}
                className="px-4 py-2 bg-[#0F2342] text-[#FDCC22] border-2 border-[#2B4570] rounded-md font-label text-[12px] font-bold hover:bg-[#163661] disabled:opacity-50"
              >
                Kirim
              </button>
            </form>
          </section>
        )}

        {mode === "nota" && (
          <section className="flex flex-col gap-3 bg-[#091930] border-2 border-[#2B4570] rounded-md p-4 shadow-[3px_3px_0_#000B1A]">
            <div className="grid grid-cols-2 gap-1.5 bg-[#00142F] p-1 rounded-sm border border-[#2B4570]">
              <button
                type="button"
                onClick={() => setIntakeStage("kemasan")}
                className={`py-2 rounded-sm font-label text-[12px] font-bold transition-colors ${
                  intakeStage === "kemasan"
                    ? "bg-[#FDCC22] text-[#00142F]"
                    : "text-[#CBD5E1] hover:bg-[#0F2342]"
                }`}
              >
                1. Foto Kemasan
              </button>
              <button
                type="button"
                onClick={() => setIntakeStage("nota")}
                className={`py-2 rounded-sm font-label text-[12px] font-bold transition-colors ${
                  intakeStage === "nota"
                    ? "bg-[#FDCC22] text-[#00142F]"
                    : "text-[#CBD5E1] hover:bg-[#0F2342]"
                }`}
              >
                2. Foto Nota
              </button>
            </div>

            {activeDraftId && (
              <div className="flex items-center justify-between px-3 py-1.5 bg-[#0F2342] border border-[#2B4570] rounded-sm font-mono text-[10px]">
                <span className="text-[#CBD5E1]">Draf aktif: {activeDraftId}</span>
                <button
                  type="button"
                  onClick={() => setActiveDraftId(null)}
                  className="underline text-[#FDCC22] font-bold"
                >
                  Reset
                </button>
              </div>
            )}

            <p className="font-body text-[12px] text-[#CBD5E1] leading-snug">
              {intakeStage === "kemasan"
                ? "Foto kemasan barang satu per satu untuk dikumpulkan ke draf masuk."
                : "Foto nota supplier agar AI mencocokkan barang 1-per-1."}
            </p>

            <label
              className={`w-full py-3 text-center cursor-pointer bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[14px] font-bold flex items-center justify-center gap-2 shadow-[3px_3px_0_#000B1A] ${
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
              <MaterialIcon name="photo_camera" className="material-symbols-outlined text-[20px]" />
              <span>
                {busy
                  ? "Memproses AI..."
                  : intakeStage === "kemasan"
                  ? "Ambil Foto Kemasan"
                  : "Ambil Foto Nota"}
              </span>
            </label>
          </section>
        )}

        {mode === "keluar" && (
          <section className="flex flex-col gap-3 bg-[#091930] border-2 border-[#2B4570] rounded-md p-4 shadow-[3px_3px_0_#000B1A]">
            <p className="font-body text-[12px] text-[#CBD5E1] leading-snug">
              Foto barang rusak, bocor, atau lewat EXP. AI akan mengenali barang dan mengisi form Barang Keluar di laptop.
            </p>
            <label
              className={`w-full py-3 text-center cursor-pointer bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[14px] font-bold flex items-center justify-center gap-2 shadow-[3px_3px_0_#000B1A] ${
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
              <MaterialIcon name="photo_camera" className="material-symbols-outlined text-[20px]" />
              <span>{busy ? "Memproses AI..." : "Foto Barang Keluar"}</span>
            </label>
          </section>
        )}

        {/* Sync Queue */}
        <section className="bg-[#091930] border-2 border-[#2B4570] rounded-md p-3.5 shadow-[3px_3px_0_#000B1A]">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <h2 className="font-headline text-[13px] font-bold text-white">
                Riwayat Kirim
              </h2>
              <span className="px-1.5 py-0.5 bg-[#0F2342] border border-[#2B4570] rounded-sm font-mono text-[10px] font-bold text-white">
                {queue.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void loadQueue()}
              className="font-mono text-[10px] underline text-[#94A3B8] hover:text-[#FDCC22]"
            >
              Segarkan
            </button>
          </div>
          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
            {queue.length === 0 ? (
              <p className="font-body text-[12px] text-[#94A3B8] text-center py-3">
                Belum ada hasil pindai yang dikirim.
              </p>
            ) : (
              queue.map((q) => (
                <div
                  key={q.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#0F2342] border border-[#2B4570] rounded-sm font-mono text-[11px]"
                >
                  <span className="truncate text-white">
                    {queueLabel(q)} · {formatTime(q.createdAt)}
                  </span>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded-sm text-[10px] font-bold ${
                      q.status === "consumed"
                        ? "bg-[#22C55E]/20 text-[#86EFAC]"
                        : "bg-[#FDCC22]/20 text-[#FDCC22]"
                    }`}
                  >
                    {q.status === "consumed" ? "Diterima" : "Menunggu"}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
        </>
        )}
      </div>
    </div>
  );
}
