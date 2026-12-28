"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useWarvis } from "@/components/WarvisProvider";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import {
  parsePaymentMethodsJson,
  type PaymentMethodsConfig,
  type QrisMethod,
  type TransferMethod,
} from "@/lib/payment-methods";
import { PageHeader } from "@/components/ui";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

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
    name: "Asisten Utama Warvis",
    tag: "KOORDINATOR TOKO",
    mascot: "/images/mascots/chat.png",
    role: "Mendengarkan perintah suara atau chat Anda, lalu membantu menyiapkan rencana belanja, cek stok, dan promo toko untuk Anda setujui.",
    example: '"Siapkan belanja seminggu modal Rp 1 juta"',
  },
  {
    name: "Penjaga Stok Toko",
    tag: "CEK STOK HARIAN",
    mascot: "/images/mascots/analyst.png",
    role: "Memantau barang yang paling cepat laku setiap hari dan memberi tahu lebih awal sebelum stok di rak habis.",
    example: '"Barang apa yang stoknya hampir habis?"',
  },
  {
    name: "Pencari Harga Termurah",
    tag: "BANDING HARGA & BELANJA",
    mascot: "/images/mascots/map.png",
    role: "Membantu membandingkan harga di sekitar wilayah Anda dan menyusun daftar kulakan paling hemat sesuai modal toko.",
    example: '"Bandingkan harga beras di sekitar sini"',
  },
  {
    name: "Pencatat Barang Masuk",
    tag: "FOTO BARANG & NOTA",
    mascot: "/images/mascots/intake.png",
    role: "Membaca foto barang dan nota belanja agar jumlah serta harga tercatat otomatis tanpa perlu mengetik satu per satu.",
    example: "Foto barang & nota di menu Barang Masuk",
  },
  {
    name: "Pengatur Promo & Kedaluwarsa",
    tag: "PROMO & TANGGAL EXP",
    mascot: "/images/mascots/promo.png",
    role: "Mengingatkan barang yang mendekati tanggal kedaluwarsa dan menyarankan potongan harga yang pas supaya tetap untung.",
    example: '"Buat saran promo untuk barang hampir habis masa pakai"',
  },
];

export default function PengaturanPage() {
  const { data, refresh, showToast, updatePaymentMethodsLocal } = useWarvis();
  const [storeName, setStoreName] = useState("Toko Berkah Jaya");
  const [ownerName, setOwnerName] = useState("Pak Budi");
  const [province, setProvince] = useState("DI Yogyakarta");
  const [homeRegion, setHomeRegion] = useState("Kab. Sleman");
  const [minMarginPct, setMinMarginPct] = useState("5");
  const [maxPurchaseBudget, setMaxPurchaseBudget] = useState("5000000");
  const [notificationEmail, setNotificationEmail] = useState("");
  const [savedNotificationEmail, setSavedNotificationEmail] = useState("");
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(false);
  const [emailScheduleFreq, setEmailScheduleFreq] = useState<"harian" | "senin_kamis" | "mingguan">("harian");
  const [emailScheduleTime, setEmailScheduleTime] = useState("08:00");
  const [emailLastSentAt, setEmailLastSentAt] = useState<string | null>(null);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [newDeviceName, setNewDeviceName] = useState("");
  const [newDeviceRole, setNewDeviceRole] = useState("Pemindai Kasir / Nota");
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodsConfig>(() =>
    parsePaymentMethodsJson(null, "Pak Budi")
  );
  const [newQrisName, setNewQrisName] = useState("");
  const [newQrisNumber, setNewQrisNumber] = useState("");
  const [newQrisInput, setNewQrisInput] = useState("");
  const [newBankName, setNewBankName] = useState("");
  const [newBankNumber, setNewBankNumber] = useState("");
  const [newBankHolder, setNewBankHolder] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sendingDailySummary, setSendingDailySummary] = useState(false);
  const [sendingAlertsReport, setSendingAlertsReport] = useState(false);
  const [showEmailSettings, setShowEmailSettings] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{
    to: string;
    subject: string;
    bodyText: string;
    mailtoUrl: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [rotatingQr, setRotatingQr] = useState(false);
  const [activeToken, setActiveToken] = useState("WRV-8842-SLM");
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
      const initialEmail = data.settings.notificationEmail || "";
      setNotificationEmail(initialEmail);
      setSavedNotificationEmail(initialEmail);
      setEmailAlertsEnabled(Boolean(data.settings.emailAlertsEnabled));
      const freq = data.settings.emailScheduleFreq;
      setEmailScheduleFreq(
        freq === "senin_kamis" || freq === "mingguan" ? freq : "harian"
      );
      setEmailScheduleTime(data.settings.emailScheduleTime || "08:00");
      setEmailLastSentAt(data.settings.emailLastSentAt || null);
      if (data.settings.syncToken) setActiveToken(data.settings.syncToken);
      try {
        const parsed = JSON.parse(data.settings.devicesJson || "[]");
        setDevices(Array.isArray(parsed) ? parsed : []);
      } catch {
        setDevices([]);
      }
      setPaymentMethods(
        parsePaymentMethodsJson(data.settings.paymentMethodsJson, data.settings.ownerName)
      );
    }
  }, [data.settings]);

  const countyOptions = (PROVINCE_MAPS[province] || PROVINCE_MAPS["DI Yogyakarta"]).counties.map(
    (c) => c.name
  );

  useEffect(() => {
    const token = activeToken || "WRV-8842-SLM";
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
  }, [activeToken]);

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
    if (rotatingQr) return;
    setRotatingQr(true);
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
          emailScheduleFreq,
          emailScheduleTime,
          syncToken: newToken,
          devicesJson: JSON.stringify(devices),
          phoneDeviceName: devices[0]?.name || "",
          phoneDeviceStatus: devices[0]?.status || "terputus",
        }),
      });
      if (!res.ok) throw new Error("Gagal mengganti QR.");
      setActiveToken(newToken);
      showToast(`QR & Token baru dibuat: ${newToken}`, "success");
      void refresh();
    } catch {
      showToast("Gagal memperbarui QR.", "error");
    } finally {
      setRotatingQr(false);
    }
  };

  const removeDevice = (id: string) => {
    setDevices((prev) => prev.filter((d) => d.id !== id));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let finalPaymentMethods = paymentMethods;
      if (newQrisName.trim() && newQrisNumber.trim()) {
        finalPaymentMethods = {
          ...finalPaymentMethods,
          qrisMethods: [
            ...finalPaymentMethods.qrisMethods,
            {
              id: `qris-${Date.now()}`,
              name: newQrisName.trim(),
              merchantId: newQrisNumber.trim(),
              qrisInput: newQrisInput.trim(),
            },
          ],
        };
        setNewQrisName("");
        setNewQrisNumber("");
        setNewQrisInput("");
      }
      if (newBankName.trim() && newBankNumber.trim()) {
        finalPaymentMethods = {
          ...finalPaymentMethods,
          transferMethods: [
            ...finalPaymentMethods.transferMethods,
            {
              id: `bank-${Date.now()}`,
              bankName: newBankName.trim(),
              accountNumber: newBankNumber.trim(),
              accountHolder: newBankHolder.trim() || ownerName || "Pemilik Toko",
            },
          ],
        };
        setNewBankName("");
        setNewBankNumber("");
        setNewBankHolder("");
      }
      setPaymentMethods(finalPaymentMethods);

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
          emailScheduleFreq,
          emailScheduleTime,
          devicesJson: JSON.stringify(devices),
          paymentMethodsJson: JSON.stringify(finalPaymentMethods),
          phoneDeviceName: devices[0]?.name || "Perangkat Utama",
          phoneDeviceStatus: devices[0]?.status || "terhubung",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan");
      updatePaymentMethodsLocal(JSON.stringify(finalPaymentMethods));
      setSavedNotificationEmail(notificationEmail.trim());
      setSaving(false);
      showToast(json.message, "success");
      void refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setSaving(false);
    }
  };

  const persistPaymentMethods = async (nextConfig: PaymentMethodsConfig, msg: string) => {
    setPaymentMethods(nextConfig);
    updatePaymentMethodsLocal(JSON.stringify(nextConfig));
    setSavingPayment(true);
    try {
      const safeStoreName =
        storeName.trim().length >= 2
          ? storeName.trim()
          : data.settings?.storeName || "Toko Berkah Jaya";
      const safeOwnerName =
        ownerName.trim().length >= 2
          ? ownerName.trim()
          : data.settings?.ownerName || "Pemilik Toko";
      const safeProvince =
        province.trim().length >= 2
          ? province.trim()
          : data.settings?.province || "DI Yogyakarta";
      const safeRegion =
        homeRegion.trim().length >= 2
          ? homeRegion.trim()
          : data.settings?.homeRegion || "Kab. Sleman";

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName: safeStoreName,
          ownerName: safeOwnerName,
          province: safeProvince,
          homeRegion: safeRegion,
          minMarginPct: Math.max(0, Math.min(50, Math.round(Number(minMarginPct) || 5))),
          maxPurchaseBudget: Math.max(
            100000,
            Math.round(Number(maxPurchaseBudget) || 5000000)
          ),
          notificationEmail,
          emailAlertsEnabled,
          emailScheduleFreq,
          emailScheduleTime,
          devicesJson: JSON.stringify(devices),
          paymentMethodsJson: JSON.stringify(nextConfig),
          phoneDeviceName: devices[0]?.name || "Perangkat Utama",
          phoneDeviceStatus: devices[0]?.status || "terhubung",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan metode pembayaran");
      showToast(msg, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan", "error");
    } finally {
      setSavingPayment(false);
    }
  };

  const handleUploadQrisImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 360;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setNewQrisInput(canvas.toDataURL("image/png", 0.9));
          showToast("Gambar QRIS berhasil dimuat.", "success");
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleAddQris = () => {
    if (!newQrisName.trim() || !newQrisNumber.trim()) {
      showToast("Isi nama metode dan nomor/NMID QRIS.", "error");
      return;
    }
    const item: QrisMethod = {
      id: `qris-${Date.now()}`,
      name: newQrisName.trim(),
      merchantId: newQrisNumber.trim(),
      qrisInput: newQrisInput.trim(),
    };
    const nextConfig: PaymentMethodsConfig = {
      ...paymentMethods,
      qrisMethods: [...paymentMethods.qrisMethods, item],
    };
    setNewQrisName("");
    setNewQrisNumber("");
    setNewQrisInput("");
    void persistPaymentMethods(nextConfig, `Metode QRIS "${item.name}" ditambahkan.`);
  };

  const handleRemoveQris = (id: string) => {
    const nextConfig: PaymentMethodsConfig = {
      ...paymentMethods,
      qrisMethods: paymentMethods.qrisMethods.filter((q) => q.id !== id),
    };
    void persistPaymentMethods(nextConfig, "Metode QRIS dihapus.");
  };

  const handleAddBank = () => {
    if (!newBankName.trim() || !newBankNumber.trim()) {
      showToast("Isi nama bank dan nomor rekening.", "error");
      return;
    }
    const item: TransferMethod = {
      id: `bank-${Date.now()}`,
      bankName: newBankName.trim(),
      accountNumber: newBankNumber.trim(),
      accountHolder: newBankHolder.trim() || ownerName || "Pemilik Toko",
    };
    const nextConfig: PaymentMethodsConfig = {
      ...paymentMethods,
      transferMethods: [...paymentMethods.transferMethods, item],
    };
    setNewBankName("");
    setNewBankNumber("");
    setNewBankHolder("");
    void persistPaymentMethods(nextConfig, `Bank "${item.bankName}" ditambahkan.`);
  };

  const handleRemoveBank = (id: string) => {
    const nextConfig: PaymentMethodsConfig = {
      ...paymentMethods,
      transferMethods: paymentMethods.transferMethods.filter((b) => b.id !== id),
    };
    void persistPaymentMethods(nextConfig, "Rekening bank dihapus.");
  };

  const fetchEmailWithTimeout = async (url: string, body: Record<string, unknown>) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      return { res, json };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new Error("Pengiriman email melebihi batas waktu (25 detik). Silakan coba lagi.");
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const handleSendTestEmail = async () => {
    if (!notificationEmail.trim() || !notificationEmail.includes("@")) {
      showToast("Isi alamat Email Notifikasi yang valid terlebih dahulu.", "error");
      return;
    }
    setSendingEmail(true);
    try {
      const { res, json } = await fetchEmailWithTimeout("/api/email/notify", {
        to: notificationEmail.trim(),
        type: "test",
      });
      if (!res.ok || !json.success) {
        throw new Error(json.message || json.error || "Gagal mengirim tes email.");
      }

      setEmailPreview(null);
      setSendingEmail(false);
      showToast(json.message || `Tes email berhasil dikirim ke ${notificationEmail.trim()}.`, "success");
    } catch (err) {
      setSendingEmail(false);
      showToast(err instanceof Error ? err.message : "Gagal mengirim tes email.", "error");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSendDailySummary = async () => {
    if (!notificationEmail.trim() || !notificationEmail.includes("@")) {
      showToast("Isi alamat Email Notifikasi yang valid terlebih dahulu.", "error");
      return;
    }
    setSendingDailySummary(true);
    try {
      const { res, json } = await fetchEmailWithTimeout("/api/email/daily-summary", {
        to: notificationEmail.trim(),
      });
      if (!res.ok || !json.success) {
        throw new Error(json.message || json.error || "Gagal mengirim ringkasan kas harian.");
      }

      setEmailPreview(null);
      setSendingDailySummary(false);
      showToast(
        json.message || `Ringkasan kas harian berhasil dikirim ke ${notificationEmail.trim()}.`,
        "success"
      );
    } catch (err) {
      setSendingDailySummary(false);
      showToast(
        err instanceof Error ? err.message : "Gagal mengirim ringkasan kas harian.",
        "error"
      );
    } finally {
      setSendingDailySummary(false);
    }
  };

  const handleSendAlertsReport = async () => {
    if (!notificationEmail.trim() || !notificationEmail.includes("@")) {
      showToast("Isi alamat Email Notifikasi yang valid terlebih dahulu.", "error");
      return;
    }
    setSendingAlertsReport(true);
    try {
      const { res, json } = await fetchEmailWithTimeout("/api/email/alerts", {
        to: notificationEmail.trim(),
      });
      if (!res.ok || !json.success) {
        throw new Error(
          json.message || json.error || "Gagal mengirim laporan stok kritis & persetujuan."
        );
      }

      if (json.sentAt) setEmailLastSentAt(json.sentAt);
      setEmailPreview(null);
      setSendingAlertsReport(false);
      showToast(
        json.message ||
          `Laporan stok kritis, FEFO & persetujuan dikirim ke ${notificationEmail.trim()}.`,
        "success"
      );
    } catch (err) {
      setSendingAlertsReport(false);
      showToast(
        err instanceof Error
          ? err.message
          : "Gagal mengirim laporan stok kritis & persetujuan.",
        "error"
      );
    } finally {
      setSendingAlertsReport(false);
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

  const trimmedEmail = notificationEmail.trim();
  const trimmedSavedEmail = savedNotificationEmail.trim();
  const isEmailDirty = trimmedEmail !== trimmedSavedEmail;
  const isEmailSaved = Boolean(trimmedEmail) && !isEmailDirty;

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader title="Pengaturan" />

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Columns: Profil Toko, Provinsi & Email Notifikasi */}
        <section className="lg:col-span-7 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden flex flex-col">
          <div className="px-5 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center gap-2">
            <MaterialIcon name="storefront" className="material-symbols-outlined text-white text-[20px]" />
            <h2 className="font-headline text-title-md font-bold text-white">
              Profil Toko, Wilayah &amp; Notifikasi Email
            </h2>
          </div>

          <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Nama Toko</label>
              <input
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-body-sm font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Nama Pemilik</label>
              <input
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-body text-body-sm font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Provinsi</label>
              <PixelSelect
                ariaLabel="Provinsi"
                value={province}
                onChange={(nextVal) => handleProvinceChange(nextVal)}
                options={PROVINCE_NAMES.map((p) => ({
                  value: p,
                  label: p,
                }))}
              />
            </div>
            <div>
              <label className="font-label text-[11px] font-bold block mb-1">Kabupaten / Kota</label>
              <PixelSelect
                ariaLabel="Kabupaten / Kota"
                value={homeRegion}
                onChange={(nextVal) => setHomeRegion(nextVal)}
                options={countyOptions.map((c) => ({
                  value: c,
                  label: c,
                }))}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-label text-[11px] font-bold block mb-1">
                Batas Margin Minimum Promo (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={minMarginPct}
                onChange={(e) => setMinMarginPct(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-mono text-body-sm font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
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
                className="w-full px-3 py-2 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] bg-white dark:bg-[#0B1120] font-mono text-body-sm font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
              />
              <p className="font-body text-[11px] text-light-on-surface-variant mt-1">
                Pengaman modal saat Asisten Warvis menyusun rencana belanja. Bisa diubah di sini atau langsung lewat chat AI.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setShowEmailSettings((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-light-surface-container-low dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm hover:bg-light-surface-container dark:hover:bg-[#1E293B] transition-colors cursor-pointer"
            >
              <span className="inline-flex flex-wrap items-center gap-2 font-label text-[12px] font-bold">
                <MaterialIcon name="mail" className="material-symbols-outlined text-[16px]" />
                <span>Notifikasi Email &amp; Penjadwal</span>
                <span
                  className={`px-1.5 py-0.5 rounded-sm border border-light-primary dark:border-[#334155] font-mono text-[10px] font-bold ${
                    emailAlertsEnabled
                      ? "bg-[#4ADE80] text-[#00142F]"
                      : "bg-white dark:bg-[#111C35] text-light-on-surface-variant"
                  }`}
                >
                  {emailAlertsEnabled ? "Aktif" : "Nonaktif"}
                </span>
                {isEmailDirty && (
                  <span className="px-1.5 py-0.5 rounded-sm border border-[#00142F] bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-bold">
                    Belum disimpan
                  </span>
                )}
              </span>
              <span className="inline-flex items-center gap-1 font-label text-[11px] font-bold text-light-on-surface-variant">
                <span>{showEmailSettings ? "Sembunyikan" : "Lihat selengkapnya"}</span>
                <MaterialIcon name={showEmailSettings ? "expand_less" : "expand_more"} className="material-symbols-outlined text-[18px]" />
              </span>
            </button>

            {showEmailSettings && (
              <div className="flex flex-col gap-2.5 pt-1">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="font-label text-[11px] font-bold">
                      Email Notifikasi
                    </label>
                    {isEmailSaved ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border border-[#00142F] bg-[#4ADE80] text-[#00142F] font-mono text-[10px] font-bold">
                        <MaterialIcon name="check_circle" className="material-symbols-outlined text-[12px]" />
                        Tersimpan
                      </span>
                    ) : isEmailDirty ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border border-[#00142F] bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-bold">
                        <MaterialIcon name="edit" className="material-symbols-outlined text-[12px]" />
                        Belum disimpan
                      </span>
                    ) : null}
                  </div>
                  <input
                    type="email"
                    value={notificationEmail}
                    onChange={(e) => setNotificationEmail(e.target.value)}
                    placeholder="tokoberkah@email.com"
                    className={`w-full px-3 py-2 border-2 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-body-sm font-semibold bg-white dark:bg-[#0B1120] outline-none focus:ring-2 focus:ring-[#FDCC22] ${
                      isEmailDirty
                        ? "border-[#B45309] dark:border-[#FACC15]"
                        : "border-[#00142F] dark:border-slate-500"
                    }`}
                  />
                  {isEmailDirty ? (
                    <p className="font-body text-[11px] text-[#92400E] dark:text-[#FDE68A] mt-1">
                      Perubahan belum disimpan. Klik <strong>Simpan Pengaturan</strong> untuk menyimpan email ini.
                    </p>
                  ) : isEmailSaved ? (
                    <p className="font-body text-[11px] text-success mt-1">
                      Email aktif tersimpan: <strong>{trimmedSavedEmail}</strong>
                    </p>
                  ) : null}
                </div>

                <label className="flex items-start gap-2.5 p-3 bg-light-surface-container-low dark:bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailAlertsEnabled}
                    onChange={(e) => setEmailAlertsEnabled(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#00142F]"
                  />
                  <span className="font-body text-[12px] text-light-on-surface">
                    Aktifkan penjadwal otomatis laporan <strong>stok kritis</strong>,{" "}
                    <strong>batch mendekati kedaluwarsa (FEFO)</strong>, dan{" "}
                    <strong>usulan persetujuan</strong> ke email.
                  </span>
                </label>

                <div
                  className={`p-3 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md flex flex-col gap-2.5 transition-opacity ${
                    emailAlertsEnabled ? "opacity-100" : "opacity-60"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-label text-[11px] font-bold uppercase tracking-wide text-light-primary dark:text-[#F8FAFC] flex items-center gap-1.5">
                      <MaterialIcon name="schedule_send" className="material-symbols-outlined text-[15px]" />
                      Penjadwal Laporan Email
                    </span>
                    <span className="font-body text-[11px] text-light-on-surface-variant">
                      Terakhir terkirim:{" "}
                      {emailLastSentAt
                        ? new Date(emailLastSentAt).toLocaleString("id-ID", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "Belum pernah"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-label text-[11px] font-bold block mb-1">
                        Frekuensi Kirim
                      </label>
                      <PixelSelect
                        ariaLabel="Frekuensi Kirim"
                        value={emailScheduleFreq}
                        onChange={(nextVal) =>
                          setEmailScheduleFreq(
                            nextVal as "harian" | "senin_kamis" | "mingguan"
                          )
                        }
                        options={[
                          { value: "harian", label: "Setiap hari" },
                          { value: "senin_kamis", label: "2x seminggu (Senin & Kamis)" },
                          { value: "mingguan", label: "Mingguan (setiap Senin)" },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="font-label text-[11px] font-bold block mb-1">
                        Jam Pengiriman (WITA)
                      </label>
                      <input
                        type="time"
                        value={emailScheduleTime}
                        onChange={(e) => setEmailScheduleTime(e.target.value)}
                        className="w-full px-3 py-1.5 border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-body-sm font-bold bg-white dark:bg-[#0B1120] outline-none focus:ring-2 focus:ring-[#FDCC22]"
                      />
                    </div>
                  </div>
                  <p className="font-body text-[11px] text-light-on-surface-variant">
                    Berjalan otomatis melalui Vercel Cron (<code>/api/cron/alerts</code>) sesuai jadwal di atas. Email hanya dikirim jika ada stok kritis, batch hampir EXP, atau usulan menunggu.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={
                      sendingEmail ||
                      sendingDailySummary ||
                      sendingAlertsReport ||
                      !notificationEmail.trim()
                    }
                    onClick={handleSendTestEmail}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-light-surface-container-low dark:hover:bg-[#1E293B] active:translate-y-[1px] transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap ${
                      sendingEmail ? "disabled:cursor-wait" : "disabled:cursor-not-allowed"
                    }`}
                  >
                    <MaterialIcon name={sendingEmail ? "progress_activity" : "mail"} className={`material-symbols-outlined text-[16px] ${
                        sendingEmail ? "animate-spin" : ""
                      }`} />
                    <span>{sendingEmail ? "Mengirim..." : "Kirim Tes Email"}</span>
                  </button>
                  <button
                    type="button"
                    title="Kirim laporan stok kritis, FEFO & usulan persetujuan"
                    disabled={
                      sendingEmail ||
                      sendingDailySummary ||
                      sendingAlertsReport ||
                      !notificationEmail.trim()
                    }
                    onClick={handleSendAlertsReport}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white dark:bg-[#0B1120] text-light-primary dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-light-surface-container-low dark:hover:bg-[#1E293B] active:translate-y-[1px] transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap ${
                      sendingAlertsReport ? "disabled:cursor-wait" : "disabled:cursor-not-allowed"
                    }`}
                  >
                    <MaterialIcon name={sendingAlertsReport ? "progress_activity" : "notifications_active"} className={`material-symbols-outlined text-[16px] ${
                        sendingAlertsReport ? "animate-spin" : ""
                      }`} />
                    <span>
                      {sendingAlertsReport ? "Mengirim..." : "Laporan Kritis & FEFO"}
                    </span>
                  </button>
                  <button
                    type="button"
                    title="Kirim ringkasan kas harian ke email"
                    disabled={
                      sendingEmail ||
                      sendingDailySummary ||
                      sendingAlertsReport ||
                      !notificationEmail.trim()
                    }
                    onClick={handleSendDailySummary}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-light-primary text-white dark:bg-[#1E293B] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:opacity-90 active:translate-y-[1px] transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap ${
                      sendingDailySummary ? "disabled:cursor-wait" : "disabled:cursor-not-allowed"
                    }`}
                  >
                    <MaterialIcon name={sendingDailySummary ? "progress_activity" : "summarize"} className={`material-symbols-outlined text-[16px] ${
                        sendingDailySummary ? "animate-spin" : ""
                      }`} />
                    <span>
                      {sendingDailySummary ? "Mengirim..." : "Ringkasan Kas Hari Ini"}
                    </span>
                  </button>
                </div>

                {emailPreview && (
                  <div className="p-3 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[12px] font-bold text-light-primary">
                        Ringkasan Siap Dikirim ke {emailPreview.to}
                      </span>
                      <a
                        href={emailPreview.mailtoUrl}
                        className="px-3 py-1 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-label text-[11px] font-bold"
                      >
                        Buka Aplikasi Email
                      </a>
                    </div>
                    <pre className="whitespace-pre-wrap font-body text-[11px] text-light-on-surface-variant max-h-40 overflow-y-auto">
                      {emailPreview.bodyText}
                    </pre>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-light-primary/15 dark:border-[#334155]">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto px-5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-headline text-[14px] font-bold pixel-shadow-sm hover:bg-dark-secondary active:translate-y-[1px] transition-all cursor-pointer"
              >
                {saving ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </div>
          </div>
          </div>
        </section>

        {/* Right 5 Columns: Tambah & Kelola Perangkat */}
        <section className="lg:col-span-5 bg-white dark:bg-[#111C35] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden flex flex-col">
          <div className="px-4 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MaterialIcon name="qr_code_scanner" className="material-symbols-outlined text-white text-[20px]" />
              <h2 className="font-headline text-title-md font-bold text-white">
                Perangkat Terhubung ({devices.length})
              </h2>
            </div>
            <span className="px-2 py-0.5 bg-[#091930] border border-[#2B4570] rounded-sm font-mono text-[10px] font-bold text-white">
              {activeToken}
            </span>
          </div>

          <div className="flex-1 p-4 flex flex-col gap-3.5">
            {/* QR Code & Link Pairing Otomatis */}
            <div className="p-3.5 bg-light-surface-container-low border-2 border-light-primary rounded-md pixel-shadow-sm flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row items-center gap-3.5">
                <div className="w-40 h-40 shrink-0 bg-white border-2 border-light-primary rounded-md p-2 flex items-center justify-center">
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
                    Scan QR dengan HP untuk langsung terhubung sebagai pemindai toko.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="px-2.5 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm hover:bg-light-secondary-container/40 active:translate-y-[1px] transition-all text-center"
                    >
                      Salin Link
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyToken()}
                      className="px-2.5 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm hover:bg-light-secondary-container/40 active:translate-y-[1px] transition-all text-center"
                    >
                      Salin Token
                    </button>
                    <Link
                      href={`/hp-pemindai?token=${encodeURIComponent(activeToken)}`}
                      className="px-2.5 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm hover:bg-light-secondary-container/40 active:translate-y-[1px] transition-all text-center"
                    >
                      Buka
                    </Link>
                    <button
                      type="button"
                      disabled={rotatingQr}
                      onClick={() => void handleRotateQr()}
                      className="px-2.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-sm font-label text-[11px] font-bold pixel-shadow-sm hover:bg-dark-secondary active:translate-y-[1px] transition-all text-center disabled:opacity-50"
                    >
                      {rotatingQr ? "Mengganti..." : "Ganti QR & Token"}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-1 flex flex-col gap-2">
              {devices.length === 0 ? (
                <div className="flex-1 min-h-[112px] px-4 py-6 flex flex-col items-center justify-center gap-1.5 text-center bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-dashed border-light-primary/40 dark:border-[#334155] rounded-md">
                  <MaterialIcon name="devices" className="material-symbols-outlined text-[24px] text-light-on-surface-variant" />
                  <p className="font-label text-[12px] font-bold text-light-primary dark:text-[#F8FAFC]">
                    Belum ada perangkat terhubung
                  </p>
                </div>
              ) : (
                devices.map((dev) => (
                <div
                  key={dev.id}
                  className="p-3 bg-white border-2 border-light-primary rounded-md pixel-shadow-sm flex items-center justify-between gap-2"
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
                        className="px-2.5 py-1 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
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

      {/* Pengaturan Suara (Mic & TTS) */}
      <section className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden">
        <div className="px-5 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center gap-2">
          <MaterialIcon name="mic" className="material-symbols-outlined text-white text-[20px]" />
          <h2 className="font-headline text-title-md font-bold text-white">
            Pengaturan Suara
          </h2>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="p-3.5 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm flex items-center justify-between gap-3 cursor-pointer">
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

          <label className="p-3.5 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm flex items-center justify-between gap-3 cursor-pointer">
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

          <div className="p-3.5 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm flex flex-col gap-2">
            <label className="font-label text-[12px] font-bold text-light-primary dark:text-[#F8FAFC]">
              Pilih Speaker (Output) & Volume
            </label>
            <PixelSelect
              ariaLabel="Pilih Speaker (Output)"
              value={selectedSpeakerId}
              onChange={(nextVal) => {
                setSelectedSpeakerId(nextVal);
                window.localStorage.setItem("warvis-voice-output-device", nextVal);
              }}
              options={[
                { value: "", label: "Default Sistem" },
                ...audioOutputs.map((s) => ({
                  value: s.deviceId,
                  label: s.label,
                })),
              ]}
            />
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

          <div className="p-3.5 bg-light-surface-container-low dark:bg-[#0B1120] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow-sm flex flex-col gap-2">
            <label className="font-label text-[12px] font-bold text-light-primary dark:text-[#F8FAFC]">
              Pilih Mikrofon (Input)
            </label>
            <PixelSelect
              ariaLabel="Pilih Mikrofon (Input)"
              value={selectedMicId}
              onChange={(nextVal) => {
                setSelectedMicId(nextVal);
                window.localStorage.setItem("warvis-voice-input-device", nextVal);
              }}
              options={[
                { value: "", label: "Default Sistem" },
                ...audioInputs.map((m) => ({
                  value: m.deviceId,
                  label: m.label,
                })),
              ]}
            />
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
      </section>

      {/* Pengaturan Metode Pembayaran: QRIS & Transfer Bank */}
      <section className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden">
        <div className="px-5 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MaterialIcon name="payments" className="material-symbols-outlined text-white text-[20px]" />
            <h2 className="font-headline text-title-md font-bold text-white">
              Metode Pembayaran
            </h2>
          </div>
          {savingPayment && (
            <span className="font-mono text-[11px] text-white/80">Menyimpan...</span>
          )}
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Kolom QRIS */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[14px] font-bold text-light-primary">
                Daftar QRIS
              </h3>
              <span className="px-2 py-0.5 bg-light-primary text-white font-mono text-[10px] font-bold rounded-sm">
                {paymentMethods.qrisMethods.length}
              </span>
            </div>
            <div className="flex flex-col gap-2.5">
              {paymentMethods.qrisMethods.map((q) => (
                <div
                  key={q.id}
                  className="p-3 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] rounded-md shadow-[3px_3px_0_#00142F] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {q.qrisInput.startsWith("data:image/") ? (
                      <img
                        src={q.qrisInput}
                        alt={q.name}
                        className="w-11 h-11 object-contain rounded-sm border-2 border-light-primary bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-sm border-2 border-light-primary bg-light-secondary-container flex items-center justify-center shrink-0">
                        <MaterialIcon name="qr_code_2" className="material-symbols-outlined text-[20px] text-light-on-secondary-container" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-label text-[13px] font-bold text-light-primary truncate">
                        {q.name}
                      </p>
                      <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
                        NMID: {q.merchantId}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveQris(q.id)}
                    className="px-3 py-1 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all shrink-0 cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>

            <div className="p-3.5 bg-light-surface-container-low border-2 border-[#00142F] rounded-md shadow-[3px_3px_0_#00142F] flex flex-col gap-2.5">
              <p className="font-headline text-[12px] font-bold text-light-primary">
                + Tambah / Ganti QRIS Sendiri
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newQrisName}
                  onChange={(e) => setNewQrisName(e.target.value)}
                  placeholder="Nama (mis. QRIS Toko)"
                  className="px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
                <input
                  type="text"
                  value={newQrisNumber}
                  onChange={(e) => setNewQrisNumber(e.target.value)}
                  placeholder="Nomor / NMID"
                  className="px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[12px] font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
              </div>
              <input
                type="text"
                value={newQrisInput.startsWith("data:image/") ? "[Gambar QRIS siap dipakai]" : newQrisInput}
                onChange={(e) => setNewQrisInput(e.target.value)}
                placeholder="Tempel kode string QRIS (opsional) atau upload gambar"
                className="px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[11px] font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-light-primary border-2 border-light-primary rounded-md font-label text-[11px] font-bold pixel-shadow-sm hover:bg-light-surface-container-low">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadQrisImage}
                    className="hidden"
                  />
                  <MaterialIcon name="upload" className="material-symbols-outlined text-[15px]" />
                  <span>Upload Gambar QRIS</span>
                </label>
                <button
                  type="button"
                  disabled={savingPayment}
                  onClick={handleAddQris}
                  className="px-3.5 py-1.5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary"
                >
                  Simpan QRIS
                </button>
              </div>
            </div>
          </div>

          {/* Kolom Transfer Bank */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[14px] font-bold text-light-primary">
                Daftar Bank Transfer
              </h3>
              <span className="px-2 py-0.5 bg-light-primary text-white font-mono text-[10px] font-bold rounded-sm">
                {paymentMethods.transferMethods.length}
              </span>
            </div>
            <div className="flex flex-col gap-2.5">
              {paymentMethods.transferMethods.map((b) => (
                <div
                  key={b.id}
                  className="p-3 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] rounded-md shadow-[3px_3px_0_#00142F] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-label text-[13px] font-bold text-light-primary truncate">
                      {b.bankName} — {b.accountNumber}
                    </p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
                      a.n. {b.accountHolder}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveBank(b.id)}
                    className="px-3 py-1 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all shrink-0 cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>

            <div className="p-3.5 bg-light-surface-container-low border-2 border-[#00142F] rounded-md shadow-[3px_3px_0_#00142F] flex flex-col gap-2.5">
              <p className="font-headline text-[12px] font-bold text-light-primary">
                + Tambah Bank Transfer
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  placeholder="Nama Bank (mis. BNI, SeaBank)"
                  className="px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
                <input
                  type="text"
                  value={newBankNumber}
                  onChange={(e) => setNewBankNumber(e.target.value)}
                  placeholder="Nomor Rekening"
                  className="px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[12px] font-bold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={newBankHolder}
                  onChange={(e) => setNewBankHolder(e.target.value)}
                  placeholder={`Atas Nama (default: ${ownerName})`}
                  className="flex-1 min-w-[160px] px-3 py-2 bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-[12px] font-semibold outline-none focus:ring-2 focus:ring-[#FDCC22]"
                />
                <button
                  type="button"
                  disabled={savingPayment}
                  onClick={handleAddBank}
                  className="px-3.5 py-2 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-md font-label text-[12px] font-bold pixel-shadow-sm hover:bg-dark-secondary"
                >
                  Simpan Bank
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Menu Bundles: Agent Guide, Cara Kerja Web, About Us */}
      <section className="flex flex-col gap-3.5">
        {/* 1. Panduan Agen AI (Wrapped inside accordion!) */}
        <div className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection("agents")}
            className={`w-full px-4 py-3 flex items-center justify-between gap-3 transition-colors text-left ${
              openSection === "agents"
                ? "bg-light-primary text-white"
                : "bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] hover:bg-light-surface-container-low"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`w-7 h-7 rounded-sm border-2 border-light-primary flex items-center justify-center shrink-0 ${
                  openSection === "agents"
                    ? "bg-light-secondary-container text-light-on-secondary-container"
                    : "bg-light-secondary-container text-light-on-secondary-container"
                }`}
              >
                <MaterialIcon name="menu_book" className="material-symbols-outlined text-[16px]" />
              </span>
              <span className="font-headline text-[15px] font-bold">
                Panduan Agen AI Warvis
              </span>
            </div>
            <MaterialIcon name={openSection === "agents" ? "expand_less" : "expand_more"} className="material-symbols-outlined text-[20px]" />
          </button>

          {openSection === "agents" && (
            <div className="p-4 border-t-2 border-light-primary flex flex-col gap-4 bg-light-surface-container-low/50">
              {/* Central Hub: Orchestrator */}
              <article className="bg-[#00142F] text-white border-2 border-light-primary rounded-md pixel-shadow-sm p-4 pixel-grid-navy flex flex-col sm:flex-row items-center sm:items-start gap-4">
                <div className="w-16 h-16 shrink-0 bg-[#091930] border-2 border-[#FDCC22] rounded-md p-1.5 flex items-center justify-center">
                  <img
                    src={AGENT_GUIDES[0].mascot}
                    alt={AGENT_GUIDES[0].name}
                    className="w-full h-full object-contain"
                    style={{ imageRendering: "pixelated" }}
                  />
                </div>
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-bold rounded-sm">
                      {AGENT_GUIDES[0].tag}
                    </span>
                    <h3 className="font-headline text-[15px] font-bold text-white">
                      {AGENT_GUIDES[0].name}
                    </h3>
                  </div>
                  <p className="font-body text-[12px] text-[#CBD5E1] mt-1.5 leading-relaxed">
                    {AGENT_GUIDES[0].role}
                  </p>
                  <p className="mt-2 inline-block px-2.5 py-1 bg-[#091930] border border-[#2B4570] rounded-sm font-mono text-[11px] text-white">
                    Contoh: {AGENT_GUIDES[0].example}
                  </p>
                </div>
              </article>

              {/* 4 Specialist Agents (Symmetrical 2x2 / 4-col grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {AGENT_GUIDES.slice(1).map((ag, idx) => (
                  <article
                    key={ag.name}
                    className="bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="px-3.5 py-2 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border border-black rounded-sm font-mono text-[9px] font-extrabold tracking-wide">
                          ASISTEN {idx + 1}
                        </span>
                        <span className="font-mono text-[9px] font-bold text-slate-300 truncate">
                          {ag.tag}
                        </span>
                      </div>

                      <div className="p-3.5 flex flex-col gap-2.5">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 shrink-0 bg-[#FEF9C3] dark:bg-[#162744] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] p-1 flex items-center justify-center">
                            <img
                              src={ag.mascot}
                              alt={ag.name}
                              className="w-full h-full object-contain"
                              style={{ imageRendering: "pixelated" }}
                            />
                          </div>
                          <h3 className="font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white leading-snug">
                            {ag.name}
                          </h3>
                        </div>
                        <p className="font-body text-[12px] text-light-on-surface-variant dark:text-slate-300 leading-relaxed">
                          {ag.role}
                        </p>
                      </div>
                    </div>

                    <div className="mx-3.5 mb-3.5 px-2.5 py-2 bg-[#FEF9C3]/70 dark:bg-[#162744] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[10px] font-bold text-[#00142F] dark:text-[#FDCC22] leading-snug">
                      {ag.example}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 2. Cara Kerja Web Ini */}
        <div className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection("howto")}
            className={`w-full px-4 py-3 flex items-center justify-between gap-3 transition-colors text-left ${
              openSection === "howto"
                ? "bg-light-primary text-white"
                : "bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] hover:bg-light-surface-container-low"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-sm border-2 border-light-primary bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                <MaterialIcon name="route" className="material-symbols-outlined text-[16px]" />
              </span>
              <span className="font-headline text-[15px] font-bold">
                Cara Kerja Web Ini
              </span>
            </div>
            <MaterialIcon name={openSection === "howto" ? "expand_less" : "expand_more"} className="material-symbols-outlined text-[20px]" />
          </button>

          {openSection === "howto" && (
            <div className="p-5 border-t-2 border-[#00142F] dark:border-slate-500 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
              {[
                {
                  step: "1",
                  tag: "STOK MASUK",
                  icon: "inventory_2",
                  title: "Catat Barang Masuk",
                  desc: "Foto barang yang baru datang atau catat manual, lalu cocokkan dengan foto nota agar stok dan modal otomatis tercatat.",
                  menu: "Barang Masuk",
                  href: "/barang-masuk",
                },
                {
                  step: "2",
                  tag: "PENJUALAN",
                  icon: "point_of_sale",
                  title: "Layani di Kasir",
                  desc: "Scan atau pilih barang belanjaan pembeli. Barang yang sedang promo atau mendekati tanggal EXP otomatis ditandai.",
                  menu: "Kasir",
                  href: "/kasir",
                },
                {
                  step: "3",
                  tag: "PANTAU TOKO",
                  icon: "monitoring",
                  title: "Cek Analisis & Wilayah",
                  desc: "Lihat perkembangan omzet, produk terlaris, serta bandingkan harga kebutuhan pokok antar kota di provinsi Anda.",
                  menu: "Analisis AI",
                  href: "/analisis-ai",
                },
                {
                  step: "4",
                  tag: "KENDALI PEMILIK",
                  icon: "verified_user",
                  title: "Setujui Usulan AI",
                  desc: "AI hanya memberi usulan belanja, stok masuk, dan diskon. Perubahan kas, stok, dan harga baru berlaku setelah Anda klik Setujui.",
                  menu: "Kotak Persetujuan",
                  href: "/",
                },
                {
                  step: "5",
                  tag: "PAKAI HP",
                  icon: "qr_code_scanner",
                  title: "Hubungkan HP Pemindai",
                  desc: "Scan kode QR di menu Pengaturan memakai HP agar kamera HP langsung terhubung dan hasil scan masuk ke laptop.",
                  menu: "HP Pemindai",
                  href: "/hp-pemindai",
                },
              ].map((s) => (
                <article
                  key={s.step}
                  className="bg-white dark:bg-[#0B1120] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="px-3.5 py-2 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] border border-black rounded-sm font-mono text-[9px] font-extrabold tracking-wide">
                        LANGKAH {s.step}
                      </span>
                      <span className="font-mono text-[9px] font-bold text-slate-300 truncate">
                        {s.tag}
                      </span>
                    </div>

                    <div className="p-3.5 flex flex-col gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 shrink-0 bg-[#FEF9C3] dark:bg-[#162744] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] flex items-center justify-center text-[#00142F] dark:text-[#FDCC22]">
                          <MaterialIcon name={s.icon} className="material-symbols-outlined text-[18px]" />
                        </div>
                        <h3 className="font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white leading-snug">
                          {s.title}
                        </h3>
                      </div>
                      <p className="font-body text-[12px] text-light-on-surface-variant dark:text-slate-300 leading-relaxed">
                        {s.desc}
                      </p>
                    </div>
                  </div>

                  <Link
                    href={s.href}
                    className="mx-3.5 mb-3.5 px-2.5 py-1.5 bg-[#FEF9C3]/75 dark:bg-[#162744] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[10px] font-bold text-[#00142F] dark:text-[#FDCC22] hover:bg-[#FDCC22] hover:text-[#00142F] transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="truncate">Buka {s.menu}</span>
                    <span>→</span>
                  </Link>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* 3. About Us (Tentang Warvis) */}
        <div className="bg-white dark:bg-[#111C35] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md pixel-shadow overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection("about")}
            className={`w-full px-4 py-3 flex items-center justify-between gap-3 transition-colors text-left ${
              openSection === "about"
                ? "bg-light-primary text-white"
                : "bg-white dark:bg-[#111C35] text-light-primary dark:text-[#F8FAFC] hover:bg-light-surface-container-low"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-sm border-2 border-light-primary bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                <MaterialIcon name="info" className="material-symbols-outlined text-[16px]" />
              </span>
              <span className="font-headline text-[15px] font-bold">
                Tentang Kami (About Warvis)
              </span>
            </div>
            <MaterialIcon name={openSection === "about" ? "expand_less" : "expand_more"} className="material-symbols-outlined text-[20px]" />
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
