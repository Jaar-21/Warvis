"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { PageHeader } from "@/components/ui";

interface PairedDevice {
  id: string;
  name: string;
  role: string;
  status: "terhubung" | "terputus";
  ip?: string;
  os?: string;
}

const AGENT_GUIDES = [
  {
    name: "Orchestrator (Koordinator)",
    mascot: "/images/mascots/chat.png",
    role: "Menerima perintah bahasa natural, memecah tugas ke agen spesialis, dan menyusun usulan belanja/tindakan.",
    tools: "parse_user_intent, call_specialist_agent, create_pending_action",
  },
  {
    name: "1. Stock & Demand Agent",
    mascot: "/images/mascots/analyst.png",
    role: "Menghitung laju jual harian, sisa hari cakupan stok, serta menentukan produk Kritis (<3 hari) & Waspada (<7 hari).",
    tools: "get_stock, get_sales_history, calculate_stock_cover",
  },
  {
    name: "2. Regional Price & Belanja Agent",
    mascot: "/images/mascots/map.png",
    role: "Membandingkan harga kabupaten/kota (PIHPS/BPS/sintetis) dan merakit daftar belanja optimal sesuai batas modal.",
    tools: "get_regional_prices, optimize_purchase_basket",
  },
  {
    name: "3. Intake Agent (Foto & Nota)",
    mascot: "/images/mascots/intake.png",
    role: "Membaca foto barang dari produsen & nota belanja sebagai draf, lalu mencocokkan selisih jumlah/harga 1 per 1.",
    tools: "extract_package, extract_receipt, match_with_po",
  },
  {
    name: "4. Expiry & Promo Agent",
    mascot: "/images/mascots/promo.png",
    role: "Mendeteksi batch mendekati kedaluwarsa dan mengusulkan diskon bertahap 10%–30% dengan pengaman margin minimum.",
    tools: "get_batches_by_expiry, calculate_promo_price",
  },
];

export default function PengaturanPage() {
  const { data, refresh, showToast } = useWarvis();
  const [storeName, setStoreName] = useState("Toko Berkah Jaya");
  const [ownerName, setOwnerName] = useState("Pak Budi");
  const [province, setProvince] = useState("DI Yogyakarta");
  const [homeRegion, setHomeRegion] = useState("Kab. Sleman");
  const [minMarginPct, setMinMarginPct] = useState("5");
  const [maxPurchaseBudget, setMaxPurchaseBudget] = useState("5000000");
  const [notificationEmail, setNotificationEmail] = useState("");
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(false);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [newDeviceName, setNewDeviceName] = useState("");
  const [newDeviceRole, setNewDeviceRole] = useState("Pemindai Kasir / Nota");
  const [saving, setSaving] = useState(false);
  const [audioInputs, setAudioInputs] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [audioOutputs, setAudioOutputs] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedMicId, setSelectedMicId] = useState("");
  const [selectedSpeakerId, setSelectedSpeakerId] = useState("");

  const loadAudioInputs = async () => {
    try {
      if (!navigator?.mediaDevices?.enumerateDevices) return;
      const list = await navigator.mediaDevices.enumerateDevices();
      const mics = list
        .filter((d) => d.kind === "audioinput")
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Mikrofon ${i + 1}`,
        }));
      const speakers = list
        .filter((d) => d.kind === "audiooutput")
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Speaker ${i + 1}`,
        }));
      setAudioInputs(mics);
      setAudioOutputs(speakers);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setSelectedMicId(window.localStorage.getItem("warvis-voice-input-device") || "");
    setSelectedSpeakerId(window.localStorage.getItem("warvis-voice-output-device") || "");
    void loadAudioInputs();
  }, []);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [pairUrl, setPairUrl] = useState<string>("");

  // Clean collapsible info drawers (not dumped open all at once)
  const [openSection, setOpenSection] = useState<"agents" | "howto" | "about" | null>(null);

  useEffect(() => {
    if (data.settings) {
      setStoreName(data.settings.storeName);
      setOwnerName(data.settings.ownerName);
      setProvince(data.settings.province || "DI Yogyakarta");
      setHomeRegion(data.settings.homeRegion);
      setMinMarginPct(String(data.settings.minMarginPct));
      const savedBudget = (data.settings as { maxPurchaseBudget?: number }).maxPurchaseBudget;
      if (typeof savedBudget === "number" && Number.isFinite(savedBudget)) {
        setMaxPurchaseBudget(String(savedBudget));
      }
      setNotificationEmail(data.settings.notificationEmail || "");
      setEmailAlertsEnabled(Boolean(data.settings.emailAlertsEnabled));
      try {
        const parsed = JSON.parse(data.settings.devicesJson || "[]");
        setDevices(Array.isArray(parsed) ? parsed : []);
      } catch {
        setDevices([]);
      }
    }
  }, [data.settings]);

  const countyOptions = (PROVINCE_MAPS[province] || PROVINCE_MAPS["DI Yogyakarta"]).counties.map(
    (c) => c.name
  );

  useEffect(() => {
    const token = data.settings?.syncToken || "WRV-8842-SLM";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/hp-pemindai?token=${encodeURIComponent(token)}`;
    setPairUrl(url);
    QRCode.toDataURL(url, {
      width: 180,
      margin: 1,
      color: { dark: "#00142F", light: "#FFFFFF" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [data.settings?.syncToken]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void fetch("/api/scanner/pair", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json && Array.isArray(json.devices)) {
            setDevices(json.devices);
          }
        })
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCopyLink = async () => {
    if (!pairUrl) return;
    try {
      await navigator.clipboard.writeText(pairUrl);
      showToast("Link pairing HP Pemindai berhasil disalin.", "success");
    } catch {
      showToast("Gagal menyalin link.", "error");
    }
  };

  const handleProvinceChange = (nextProv: string) => {
    setProvince(nextProv);
    const firstCounty = PROVINCE_MAPS[nextProv]?.counties[0]?.name || "";
    if (firstCounty) setHomeRegion(firstCounty);
  };

  const handleAddDevice = () => {
    if (!newDeviceName.trim()) {
      showToast("Masukkan nama perangkat terlebih dahulu.", "error");
      return;
    }
    const created: PairedDevice = {
      id: `dev-${Date.now()}`,
      name: newDeviceName.trim(),
      role: newDeviceRole,
      status: "terhubung",
    };
    setDevices((prev) => [...prev, created]);
    setNewDeviceName("");
    showToast(`Perangkat "${created.name}" ditambahkan. Klik Simpan Pengaturan.`, "info");
  };

  const toggleDevice = async (id: string) => {
    const target = devices.find((d) => d.id === id);
    if (!target) return;
    if (target.status === "terhubung") {
      setDevices((prev) => prev.filter((d) => d.id !== id));
      try {
        await fetch("/api/scanner/pair", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceName: target.name,
            ip: target.ip,
            syncToken: data?.settings?.syncToken || "",
          }),
        });
        showToast(`Perangkat "${target.name}" diputuskan.`, "info");
      } catch {
        showToast("Gagal memutus perangkat.", "error");
      }
      return;
    }
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: "terhubung" } : d))
    );
  };

  const handleRotateQr = async () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const part1 = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    const part2 = Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    const newToken = `WRV-${part1}-${part2}`;
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName,
          ownerName,
          province,
          homeRegion,
          minMarginPct: Number(minMarginPct) || 5,
          maxPurchaseBudget: Number(maxPurchaseBudget) || 5000000,
          notificationEmail,
          emailAlertsEnabled,
          syncToken: newToken,
          devicesJson: JSON.stringify(devices),
          phoneDeviceName: devices[0]?.name || "",
          phoneDeviceStatus: devices[0]?.status || "terputus",
        }),
      });
      if (!res.ok) throw new Error("Gagal mengganti QR.");
      await refresh();
      showToast(`QR & Token baru dibuat: ${newToken}`, "success");
    } catch {
      showToast("Gagal memperbarui QR.", "error");
    }
  };

  const removeDevice = (id: string) => {
    setDevices((prev) => prev.filter((d) => d.id !== id));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName,
          ownerName,
          province,
          homeRegion,
          minMarginPct: Number(minMarginPct) || 5,
          maxPurchaseBudget: Number(maxPurchaseBudget) || 5000000,
          notificationEmail,
          emailAlertsEnabled,
          devicesJson: JSON.stringify(devices),
          phoneDeviceName: devices[0]?.name || "Perangkat Utama",
          phoneDeviceStatus: devices[0]?.status || "terhubung",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan");
      showToast(json.message, "success");
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyToken = async () => {
    const token = data.settings?.syncToken || "WRV-8842-SLM";
    try {
      await navigator.clipboard.writeText(token);
      showToast(`Token ${token} disalin.`, "success");
    } catch {
      showToast(`Token perangkat: ${token}`, "info");
    }
  };

  const toggleSection = (key: "agents" | "howto" | "about") => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader title="Pengaturan" />

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Profil Toko, Provinsi & Email Notifikasi */}
        <section className="lg:col-span-7 bg-white border-[1.5px] border-light-primary rounded-md p-5 flex flex-col gap-4">
          <h2 className="font-headline text-title-md font-bold text-light-primary border-b-2 border-light-outline-variant pb-2">
            Profil Toko, Wilayah &amp; Notifikasi Email
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Nama Toko</label>
              <input
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Nama Pemilik</label>
              <input
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Provinsi</label>
              <select
                value={province}
                onChange={(e) => handleProvinceChange(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm bg-white"
              >
                {PROVINCE_NAMES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Kabupaten / Kota</label>
              <select
                value={homeRegion}
                onChange={(e) => setHomeRegion(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm bg-white"
              >
                {countyOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">
                Batas Margin Minimum Promo (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={minMarginPct}
                onChange={(e) => setMinMarginPct(e.target.value)}
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Email Notifikasi</label>
              <input
                type="email"
                value={notificationEmail}
                onChange={(e) => setNotificationEmail(e.target.value)}
                placeholder="tokoberkah@email.com"
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-body text-body-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-label text-[11px] font-bold block mb-1">
                Batas Belanja Maksimal AI (Rp)
              </label>
              <input
                type="number"
                min={100000}
                max={2000000000}
                step={100000}
                value={maxPurchaseBudget}
                onChange={(e) => setMaxPurchaseBudget(e.target.value)}
                placeholder="Contoh: 5000000"
                className="w-full px-3 py-2 border-2 border-light-primary rounded-md font-mono text-body-sm"
              />
              <p className="font-body text-[11px] text-light-on-surface-variant mt-1">
                Pengaman modal saat Asisten Warvis menyusun rencana belanja. Bisa diubah di sini atau langsung lewat chat AI.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border border-light-primary dark:border-[#334155] rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={emailAlertsEnabled}
              onChange={(e) => setEmailAlertsEnabled(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#00142F]"
            />
            <span className="font-body text-[12px] text-light-on-surface">
              Kirim pemberitahuan stok kritis, mendekati kedaluwarsa, dan usulan persetujuan ke email.
            </span>
          </label>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-headline text-[14px] font-bold pixel-shadow-sm"
            >
              {saving ? "Menyimpan..." : "Simpan Pengaturan"}
            </button>
          </div>
        </section>

        {/* Right 5 Columns: Tambah & Kelola Perangkat */}
        <section className="lg:col-span-5 bg-white border-[1.5px] border-light-primary rounded-md overflow-hidden">
          <div className="px-4 py-3 bg-light-primary text-white border-b-[1.5px] border-light-primary flex items-center justify-between">
            <h2 className="font-headline text-title-md font-bold text-light-secondary-container">
              Perangkat Terhubung ({devices.length})
            </h2>
            <span className="font-mono text-[10px] text-light-on-primary-container">
              Token: {data.settings?.syncToken || "WRV-8842-SLM"}
            </span>
          </div>

          <div className="p-4 flex flex-col gap-3.5">
            {/* Langkah 1 & 2: QR Code & Link Pairing Otomatis (Tanpa Login di HP) */}
            <div className="p-3.5 bg-light-surface-container-low border-2 border-light-primary rounded-md flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[10px] font-bold rounded-sm">
                  LANGKAH 1 • SCAN QR DARI HP
                </span>
                <span className="font-mono text-[10px] font-bold text-success">
                  Tanpa Login di HP
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3.5">
                <div className="w-44 h-44 shrink-0 bg-white border-2 border-light-primary rounded-md p-2 flex items-center justify-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="QR Code Pairing HP Pemindai"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="font-mono text-[10px] text-light-on-surface-variant">
                      Membuat QR...
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-2 text-center sm:text-left">
                  <p className="font-body text-[12px] text-light-on-surface leading-snug">
                    Arahkan kamera HP ke QR ini. HP akan <strong>langsung terhubung</strong> ke toko dan siap scan barcode/nota tanpa perlu login ulang.
                  </p>
                  <div className="flex flex-wrap justify-center sm:justify-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="px-2.5 py-1 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm"
                    >
                      Salin Link HP
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyToken()}
                      className="px-2.5 py-1 bg-white text-light-primary border border-light-primary rounded-sm font-mono text-[10px] font-bold"
                    >
                      Salin Token
                    </button>
                    <Link
                      href={`/hp-pemindai?token=${encodeURIComponent(data.settings?.syncToken || "WRV-8842-SLM")}`}
                      className="px-2.5 py-1 bg-white text-light-primary border border-light-primary rounded-sm font-mono text-[10px] font-bold"
                    >
                      Buka
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleRotateQr()}
                      className="px-2.5 py-1 bg-white text-light-primary border border-light-primary rounded-sm font-mono text-[10px] font-bold"
                    >
                      Ganti QR
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {devices.length === 0 ? (
                <div className="p-4 text-center bg-light-surface-container-low border-2 border-dashed border-light-outline-variant rounded-md">
                  <p className="font-label text-[12px] font-bold text-light-primary">
                    Menunggu HP terhubung...
                  </p>
                  <p className="font-body text-[11px] text-light-on-surface-variant mt-0.5">
                    Scan QR di atas dari HP Anda, perangkat akan muncul otomatis di sini.
                  </p>
                </div>
              ) : (
                devices.map((dev) => (
                <div
                  key={dev.id}
                  className="p-3 bg-white border-2 border-light-primary rounded-md flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-label text-[12px] font-bold text-light-primary truncate">
                      {dev.name}
                    </p>
                    <p className="font-mono text-[10px] text-light-on-surface-variant">
                      {dev.role}
                      {dev.ip ? ` • IP: ${dev.ip}` : ""}
                      {" • "}
                      <span className={dev.status === "terhubung" ? "text-success font-bold" : "text-light-error font-bold"}>
                        {dev.status.toUpperCase()}
                      </span>
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleDevice(dev.id)}
                      className="px-2 py-1 border border-light-primary dark:border-[#334155] rounded-sm font-mono text-[10px] font-bold bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC]"
                    >
                      {dev.status === "terhubung" ? "Putuskan" : "Hubungkan"}
                    </button>
                    {devices.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeDevice(dev.id)}
                        className="px-2 py-1 border border-light-error text-light-error rounded-sm font-mono text-[10px] font-bold"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
                ))
              )}
            </div>
          </div>
        </section>
      </form>

      {/* Pengaturan Perintah Suara (Mic & TTS) */}
      <section className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-[1.5px] border-light-primary dark:border-[#334155] rounded-md p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className="material-symbols-outlined text-light-primary">mic</span>
          <h2 className="font-headline text-[16px] font-bold text-light-primary dark:text-[#F8FAFC]">
            Pengaturan Perintah Suara (Voice Command)
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="p-3 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="font-label text-[13px] font-bold text-light-primary dark:text-[#F8FAFC]">
                Aktifkan Tombol Mic di Header
              </p>
              <p className="font-body text-[11px] text-light-on-surface-variant dark:text-[#94A3B8]">
                Sekali klik aktif terus sampai dimatikan.
              </p>
            </div>
            <input
              type="checkbox"
              defaultChecked={
                typeof window === "undefined"
                  ? true
                  : window.localStorage.getItem("warvis-voice-enabled") !== "false"
              }
              onChange={(e) => {
                window.localStorage.setItem(
                  "warvis-voice-enabled",
                  e.target.checked ? "true" : "false"
                );
                window.dispatchEvent(new Event("warvis-voice-settings"));
              }}
              className="w-5 h-5 accent-light-primary"
            />
          </label>

          <label className="p-3 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="font-label text-[13px] font-bold text-light-primary dark:text-[#F8FAFC]">
                Suara Balasan Asisten (TTS)
              </p>
              <p className="font-body text-[11px] text-light-on-surface-variant dark:text-[#94A3B8]">
                Warvis membacakan konfirmasi saat berpindah halaman.
              </p>
            </div>
            <input
              type="checkbox"
              defaultChecked={
                typeof window === "undefined"
                  ? true
                  : window.localStorage.getItem("warvis-voice-tts") !== "false"
              }
              onChange={(e) => {
                window.localStorage.setItem(
                  "warvis-voice-tts",
                  e.target.checked ? "true" : "false"
                );
              }}
              className="w-5 h-5 accent-light-primary"
            />
          </label>

          <div className="p-3 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md flex flex-col gap-2">
            <label className="font-label text-[12px] font-bold text-light-primary dark:text-[#F8FAFC]">
              Pilih Speaker (Output) & Volume
            </label>
            <select
              value={selectedSpeakerId}
              onChange={(e) => {
                setSelectedSpeakerId(e.target.value);
                window.localStorage.setItem("warvis-voice-output-device", e.target.value);
              }}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-sm font-body text-[12px]"
            >
              <option value="">Default Sistem</option>
              {audioOutputs.map((s) => (
                <option key={s.deviceId} value={s.deviceId}>
                  {s.label}
                </option>
              ))}
            </select>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              defaultValue={
                typeof window === "undefined"
                  ? "1"
                  : window.localStorage.getItem("warvis-voice-volume") ?? "1"
              }
              onChange={(e) => {
                window.localStorage.setItem("warvis-voice-volume", e.target.value);
              }}
              className="w-full accent-light-primary"
            />
          </div>

          <div className="p-3 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md flex flex-col gap-2">
            <label className="font-label text-[12px] font-bold text-light-primary dark:text-[#F8FAFC]">
              Pilih Mikrofon (Input)
            </label>
            <select
              value={selectedMicId}
              onChange={(e) => {
                setSelectedMicId(e.target.value);
                window.localStorage.setItem("warvis-voice-input-device", e.target.value);
              }}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-sm font-body text-[12px]"
            >
              <option value="">Default Sistem</option>
              {audioInputs.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={async () => {
                try {
                  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                  stream.getTracks().forEach((t) => t.stop());
                  await loadAudioInputs();
                  showToast("Mikrofon aktif & daftar perangkat diperbarui!", "success");
                } catch {
                  showToast("Izin mikrofon ditolak browser.", "error");
                }
              }}
              className="px-3 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm self-start"
            >
              Tes & Izinkan Mikrofon
            </button>
          </div>
        </div>

        <div className="p-3 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-dashed border-light-primary/50 dark:border-[#334155] rounded-md">
          <p className="font-label text-[12px] font-bold text-light-primary dark:text-[#FACC15] mb-1">
            Daftar Perintah Suara (AI Berjalan)
          </p>
          <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-[#CBD5E1] leading-relaxed">
            • Navigasi: &quot;buka keuangan&quot;, &quot;cek stok&quot;, &quot;buka kasir&quot;, &quot;laporan&quot;, &quot;promo&quot;
            <br />
            • Kontrol Layar: &quot;scroll ke bawah&quot;, &quot;scroll ke atas&quot;, &quot;paling bawah&quot;, &quot;kembali&quot;, &quot;mode gelap&quot;
            <br />
            • Kasir Otomatis: &quot;tambah beras 2 pembayaran qris&quot;, &quot;bayar tunai&quot;, &quot;kosongkan keranjang&quot;, &quot;bayar sekarang&quot;
          </p>
        </div>
      </section>

      {/* Collapsible Menu Bundles: Agent Guide, Cara Kerja Web, About Us */}
      <section className="flex flex-col gap-3">
        {/* 1. Panduan Agen AI (Wrapped inside accordion!) */}
        <div className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-[1.5px] border-light-primary dark:border-[#334155] rounded-md overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection("agents")}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-3 bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] dark:border-[#334155] hover:bg-light-secondary-container/30 transition-colors text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-light-primary">smart_toy</span>
              <span className="font-headline text-[16px] font-bold text-light-primary">
                Panduan Agen AI Warvis
              </span>
            </div>
            <span className="material-symbols-outlined text-light-primary">
              {openSection === "agents" ? "expand_less" : "expand_more"}
            </span>
          </button>

          {openSection === "agents" && (
            <div className="p-4 border-t-2 border-light-primary grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {AGENT_GUIDES.map((ag) => (
                <article
                  key={ag.name}
                  className="bg-light-surface-container-low border-2 border-light-primary rounded-md p-3.5 flex items-start gap-3"
                >
                  <img
                    src={ag.mascot}
                    alt={ag.name}
                    className="w-14 h-14 object-contain shrink-0"
                    style={{ imageRendering: "pixelated" }}
                  />
                  <div className="min-w-0">
                    <h3 className="font-headline text-[13px] font-bold text-light-primary">
                      {ag.name}
                    </h3>
                    <p className="font-body text-[12px] text-light-on-surface mt-1 leading-snug">
                      {ag.role}
                    </p>
                    <p className="font-mono text-[10px] text-light-on-surface-variant mt-1 break-words">
                      Tools: {ag.tools}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* 2. Cara Kerja Web Ini */}
        <div className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-[1.5px] border-light-primary dark:border-[#334155] rounded-md overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection("howto")}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-3 bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] dark:border-[#334155] hover:bg-light-secondary-container/30 transition-colors text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-light-primary">route</span>
              <span className="font-headline text-[16px] font-bold text-light-primary">
                Cara Kerja Web Ini
              </span>
            </div>
            <span className="material-symbols-outlined text-light-primary">
              {openSection === "howto" ? "expand_less" : "expand_more"}
            </span>
          </button>

          {openSection === "howto" && (
            <div className="p-5 border-t-2 border-light-primary grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {[
                { step: "1", title: "Barang Masuk (G2)", desc: "Foto barang dari produsen satu per satu, lanjut foto nota untuk dicocokkan AI 1-per-1. Konfirmasi agar stok & HPP terbarui." },
                { step: "2", title: "Kasir FEFO", desc: "Layani penjualan di Kasir. Scan barang untuk mengecek apakah ada batch mendekati EXP yang sedang diskon, lalu konfirmasi sebelum cetak struk." },
                { step: "3", title: "Analisis & Wilayah", desc: "Lihat tren omzet, margin, kecepatan jual, serta bandingkan harga antar kabupaten/kota dari provinsi pilihan Anda." },
                { step: "4", title: "3 Gerbang Persetujuan", desc: "Agen AI hanya mengusulkan belanja (G1), barang masuk (G2), dan diskon EXP (G3). Kas, stok, & harga berubah permanen setelah Anda menekan Setujui." },
                { step: "5", title: "Login & HP Pemindai", desc: "Login di HP menggunakan akun pemilik atau karyawan, buka /hp-pemindai, lalu hubungkan dengan token toko agar hasil scan sinkron otomatis ke laptop." },
              ].map((s) => (
                <div key={s.step} className="p-3.5 bg-light-surface-container-low border-2 border-light-primary rounded-md">
                  <span className="inline-flex w-6 h-6 items-center justify-center bg-light-primary text-light-secondary-container font-mono text-[11px] font-bold rounded-sm mb-2">
                    {s.step}
                  </span>
                  <h3 className="font-headline text-[14px] font-bold text-light-primary">{s.title}</h3>
                  <p className="font-body text-[12px] text-light-on-surface mt-1 leading-snug">{s.desc}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. About Us (Tentang Warvis) */}
        <div className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-[1.5px] border-light-primary dark:border-[#334155] rounded-md overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection("about")}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-3 bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] dark:border-[#334155] hover:bg-light-secondary-container/30 transition-colors text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-light-primary">info</span>
              <span className="font-headline text-[16px] font-bold text-light-primary">
                Tentang Kami (About Warvis)
              </span>
            </div>
            <span className="material-symbols-outlined text-light-primary">
              {openSection === "about" ? "expand_less" : "expand_more"}
            </span>
          </button>

          {openSection === "about" && (
            <div className="p-5 border-t-2 border-light-primary flex flex-col gap-2.5 font-body text-[13px] text-light-on-surface leading-relaxed">
              <p>
                <strong>Warvis</strong> adalah sistem kasir web dan asisten keputusan berbasis{" "}
                <strong>Multi-Agent AI (Human-in-the-Loop)</strong> yang dirancang khusus untuk membantu pemilik{" "}
                <strong>toko sembako skala kecil</strong> mengelola stok, pencatatan barang masuk, perbandingan harga antar kabupaten/kota, serta promo berbasis tanggal kedaluwarsa.
              </p>
              <p>
                <strong>Prinsip utama:</strong> seluruh angka penting (stok, HPP, sisa hari cakupan, selisih harga, batas margin) dihitung oleh kode deterministik — bukan tebakan LLM. AI membantu membaca foto, memahami instruksi, dan menjelaskan alasan, sedangkan keputusan akhir tetap di tangan pemilik toko.
              </p>
              <p className="text-[12px] text-light-on-surface-variant">
                Catatan transparansi: data produk, transaksi, dan komoditas non-strategis pada versi demo menggunakan data sintetis. Data harga PIHPS merupakan acuan eceran pasar tradisional, bukan harga kulakan grosir.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
