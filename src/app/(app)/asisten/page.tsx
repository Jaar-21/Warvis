"use client";

import React, { useEffect, useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { PageHeader } from "@/components/ui";
import { PixelDateInput } from "@/components/ui/PixelDateInput";
import {
  formatCoverEstimate,
  formatRupiah,
  normalizeApprovalText,
} from "@/lib/utils";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

interface PlanItem {
  productId?: string;
  productName?: string;
  name?: string;
  qty?: number;
  needQty?: number;
  unit?: string;
  estPrice?: number;
  hpp?: number;
  subtotal?: number;
  coverDays?: number | null;
  daysCover?: number | null;
}

interface DeferredItem {
  productName?: string;
  reason?: string;
}

interface ActionPayload {
  days?: number;
  suggestedDate?: string;
  supplierName?: string;
  budgetLimit?: number;
  requestedBudget?: number;
  totalAmount?: number;
  items?: PlanItem[];
  deferred?: DeferredItem[];
  promoPrice?: number;
  discountPct?: number;
  label?: string;
  productName?: string;
  oldSellPrice?: number;
  newSellPrice?: number;
}

function parsePayload(raw?: string | null): ActionPayload {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-light-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderMessageContent(content: string): React.ReactNode {
  const lines = content.split("\n");
  return (
    <div className="flex flex-col gap-1.5">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-light-primary shrink-0" />
              <span>{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export default function AsistenPage() {
  const {
    data,
    loading: bootstrapLoading,
    error: bootstrapError,
    refresh,
    showToast,
    assistantMessages: messages,
    assistantLoading: loading,
    assistantActiveSteps: activeSteps,
    assistantElapsedMs: elapsedMs,
    assistantThinkingIdx: thinkingIdx,
    sendAssistantMessage,
    stopAssistantMessage,
    resetAssistantChat,
  } = useWarvis();
  const sentInitialQueryRef = React.useRef(false);
  const [prompt, setPrompt] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);
  const voiceRecRef = React.useRef<{
    lang: string;
    interimResults: boolean;
    maxAlternatives: number;
    onresult: ((e: {
      results: {
        length: number;
        [idx: number]: { isFinal?: boolean; 0: { transcript: string } };
      };
    }) => void) | null;
    onerror: (() => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  } | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const [scheduleDates, setScheduleDates] = useState<Record<string, string>>({});
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const ownerName = data.settings?.ownerName || "Pemilik Toko";
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const promptInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const draft = params.get("draft");
    if (draft) {
      params.delete("draft");
      const nextUrl =
        window.location.pathname + (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", nextUrl);
      const timer = window.setTimeout(() => {
        setPrompt(draft);
        promptInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      voiceRecRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!queueModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setQueueModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [queueModalOpen]);

  const sendPrompt = async (textToSend?: string) => {
    const value = (textToSend ?? prompt).trim();
    if (!value || loading) return;
    if (!textToSend) setPrompt("");
    await sendAssistantMessage(value);
  };

  const handleVoiceChat = () => {
    if (voiceListening) {
      voiceRecRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => NonNullable<typeof voiceRecRef.current>;
      webkitSpeechRecognition?: new () => NonNullable<typeof voiceRecRef.current>;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      showToast("Browser belum mendukung input suara.", "error");
      return;
    }
    const rec = new Rec();
    rec.lang = "id-ID";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let fullText = "";
      let isFinal = false;
      for (let i = 0; i < e.results.length; i++) {
        const resItem = e.results[i];
        fullText += (resItem?.[0]?.transcript || "") + " ";
        if (resItem?.isFinal) isFinal = true;
      }
      const cleaned = fullText.trim();
      if (cleaned) setPrompt(cleaned);
      if (isFinal && cleaned) {
        setVoiceListening(false);
        rec.stop();
        setPrompt("");
        void sendAssistantMessage(cleaned);
      }
    };
    rec.onerror = () => {
      setVoiceListening(false);
      showToast("Suara tidak terbaca, silakan coba lagi.", "info");
    };
    rec.onend = () => {
      setVoiceListening(false);
    };
    voiceRecRef.current = rec;
    try {
      setVoiceListening(true);
      rec.start();
    } catch {
      setVoiceListening(false);
      showToast("Gagal menyalakan mikrofon.", "error");
    }
  };

  // Jalankan ?q= dari tombol Suara global jika ada
  useEffect(() => {
    if (!sentInitialQueryRef.current) {
      const params = new URLSearchParams(window.location.search);
      const initialQ = params.get("q")?.trim();
      if (initialQ) {
        sentInitialQueryRef.current = true;
        window.history.replaceState({}, "", "/asisten");
        window.setTimeout(() => {
          void sendAssistantMessage(initialQ);
        }, 50);
      }
    }
  }, [sendAssistantMessage]);

  const handleResetChat = () => {
    setConfirmClearOpen(false);
    setPrompt("");
    setClearingChat(true);
    window.setTimeout(() => {
      resetAssistantChat();
      setClearingChat(false);
    }, 180);
  };

  const handleDecision = async (
    actionId: string,
    decision: "disetujui" | "ditolak",
    scheduledDate?: string
  ) => {
    setDecidingId(actionId);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionId,
          decision,
          actor: ownerName,
          ...(scheduledDate ? { scheduledDate } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses");
      showToast(json.message, decision === "disetujui" ? "success" : "info");
      if (expandedId === actionId) setExpandedId(null);
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setDecidingId(null);
    }
  };

  const pendingList = data.pendingActions.filter((a) => a.status === "menunggu");

  const renderQueueItems = (isEnlarged = false) => {
    if (bootstrapLoading) {
      return (
        <div
          aria-busy="true"
          className={
            isEnlarged
              ? "grid grid-cols-1 md:grid-cols-2 gap-4 items-start animate-pulse"
              : "flex flex-col gap-2.5 animate-pulse"
          }
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={`sk-q-${idx}`}
              className="p-3 bg-white dark:bg-[#0B1120] border-2 border-[#00142F]/20 dark:border-slate-700 rounded-md flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-4 w-3/4 bg-slate-300 dark:bg-slate-600 rounded-sm" />
                <div className="h-4 w-7 bg-slate-200 dark:bg-slate-700 rounded-sm" />
              </div>
              <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm" />
              <div className="h-8 w-full bg-slate-100 dark:bg-slate-800 rounded-sm" />
              <div className="flex gap-2 pt-1">
                <div className="h-8 flex-1 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                <div className="h-8 flex-1 bg-amber-200/70 dark:bg-slate-600 rounded-sm" />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (bootstrapError) {
      return (
        <div className="p-5 text-center bg-light-surface-container-low border-2 border-light-error/40 rounded-md flex flex-col items-center gap-2">
          <MaterialIcon name="error" className="material-symbols-outlined text-[24px] text-light-error" />
          <p className={`font-label font-bold text-light-primary ${isEnlarged ? "text-[14px]" : "text-[11px]"}`}>
            Gagal memuat Surat Antrean
          </p>
          <p className="font-body text-[11px] text-light-on-surface-variant">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-1 px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      );
    }

    if (pendingList.length === 0) {
      return (
        <div className="p-6 text-center bg-light-surface-container-low border-2 border-dashed border-light-outline-variant rounded-md flex flex-col items-center gap-2">
          <p className={`font-label font-bold text-light-primary ${isEnlarged ? "text-[14px]" : "text-[11px]"}`}>
            Antrean kosong
          </p>
          <p className={`font-body text-light-on-surface-variant ${isEnlarged ? "text-[12px]" : "text-[10px]"}`}>
            Minta rencana belanja di chat untuk membuat usulan.
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              if (isEnlarged) setQueueModalOpen(false);
              void sendPrompt("Siapkan belanja 7 hari modal Rp 1.000.000");
            }}
            className="mt-1 px-3 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-60 transition-all cursor-pointer"
          >
            Buat Rencana Belanja →
          </button>
        </div>
      );
    }

    return (
      <div
        className={
          isEnlarged
            ? "grid grid-cols-1 md:grid-cols-2 gap-4 items-start"
            : "flex flex-col gap-2.5"
        }
      >
        {pendingList.map((act) => {
          const isExpanded = isEnlarged ? true : expandedId === act.id;
          const payload = parsePayload(act.payloadJson);
          const items = Array.isArray(payload.items) ? payload.items : [];
          const deferred = Array.isArray(payload.deferred) ? payload.deferred : [];
          const totalAmount = Number(payload.totalAmount || 0);
          const budgetLimit = Number(payload.budgetLimit ?? payload.requestedBudget ?? 0);

          return (
            <article
              key={`${isEnlarged ? "modal" : "side"}-${act.id}`}
              className={`${
                isEnlarged ? "p-4 gap-3" : "p-3 gap-2.5"
              } bg-white dark:bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] flex flex-col`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3
                  className={`font-headline font-extrabold text-light-primary dark:text-light-secondary-container leading-snug ${
                    isEnlarged ? "text-[16px]" : "text-[13px]"
                  }`}
                >
                  {act.title}
                </h3>
                <span className="px-1.5 py-0.5 bg-[#00142F] text-[#FDCC22] border border-[#00142F] font-mono text-[9px] font-bold rounded-sm shrink-0">
                  {act.gate === "gerbang_1_belanja"
                    ? "G1"
                    : act.gate === "gerbang_2_intake"
                    ? "G2"
                    : act.gate === "gerbang_4_harga"
                    ? "G4"
                    : "G3"}
                </span>
              </div>

              {!isEnlarged && (
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : act.id)}
                  className="self-start cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[10px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 focus:outline-none focus-visible:outline-none active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                >
                  <span>{isExpanded ? "Tutup Detail" : "Lihat Detail"}</span>
                  <span>{isExpanded ? "▲" : "▼"}</span>
                </button>
              )}

              {isExpanded && (
                <div
                  className={`pt-3 mt-0.5 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-3 ${
                    isEnlarged ? "text-[12px]" : "text-[11px]"
                  }`}
                >
                  {(act.summary || (act.gate === "gerbang_1_belanja" && items.length > 0)) && (
                    <p className="font-body text-light-on-surface dark:text-slate-200 leading-relaxed">
                      {act.gate === "gerbang_1_belanja" &&
                      items.length > 0 &&
                      (!act.summary || /Budget diminta:|item lain\)/i.test(act.summary))
                        ? `Rekomendasi restock untuk ${items.length} barang berdasarkan kebutuhan ${payload.days ?? 7} hari.`
                        : normalizeApprovalText(act.summary || "")}
                    </p>
                  )}
                  {act.reason && (
                    <div className="border-l-2 border-amber-400 bg-amber-50/60 dark:bg-amber-950/30 pl-3 py-2 rounded-r flex flex-col gap-1">
                      <p className="font-semibold text-[10px] uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        Catatan AI
                      </p>
                      <ul className="flex flex-col gap-1 text-slate-700 dark:text-slate-300 leading-snug">
                        {normalizeApprovalText(act.reason)
                          .split(/\.\s+/)
                          .map((s) => s.trim().replace(/\.$/, ""))
                          .filter(Boolean)
                          .map((point, pIdx) => (
                            <li
                              key={`${act.id}-rs-${pIdx}`}
                              className="flex items-start gap-1.5"
                            >
                              <span className="mt-1.5 w-1 h-1 rounded-full bg-amber-500/80 shrink-0" />
                              <span>{point}.</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}

                  {act.gate === "gerbang_1_belanja" && items.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <p className="font-semibold text-[10px] uppercase tracking-wide text-light-primary dark:text-light-secondary-container">
                        Daftar Barang ({items.length})
                      </p>
                      <div className="flex flex-col gap-2">
                        {items.map((it, idx) => {
                          const qty = Number(it.qty ?? it.needQty ?? 0);
                          const estPrice = Number(it.estPrice ?? it.hpp ?? 0);
                          const subtotal = Number(it.subtotal ?? qty * estPrice);
                          const displayName = it.productName || it.name || "Barang";
                          const coverText = formatCoverEstimate(it.coverDays ?? it.daysCover);
                          const coverClass =
                            coverText === "Stok habis"
                              ? "text-rose-600 dark:text-rose-400 font-medium"
                              : coverText === "Est. <1 hr"
                              ? "text-amber-600 dark:text-amber-400 font-medium"
                              : "";
                          return (
                            <div
                              key={`${act.id}-it-${idx}`}
                              className="flex flex-col gap-0.5"
                            >
                              <div className="flex items-start justify-between gap-2 font-semibold text-light-on-surface dark:text-slate-100">
                                <span className="line-clamp-2 leading-snug min-w-0">
                                  {displayName}
                                </span>
                                <span className="font-mono shrink-0 whitespace-nowrap">
                                  {formatRupiah(subtotal)}
                                </span>
                              </div>
                              <div className="flex justify-between text-[10px] text-light-on-surface-variant dark:text-slate-400">
                                <span>
                                  {qty} {it.unit || "pcs"}
                                </span>
                                {coverText && (
                                  <span className={`whitespace-nowrap ${coverClass}`}>
                                    {coverText}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {budgetLimit > 0 && (
                        <div className="pt-2.5 mt-1 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-1 font-mono text-[10px]">
                          <div className="flex justify-between">
                            <span className="text-light-on-surface-variant">Total</span>
                            <span className="font-bold text-light-primary dark:text-white whitespace-nowrap">
                              {formatRupiah(totalAmount)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-light-on-surface-variant">Budget</span>
                            <span className="whitespace-nowrap">{formatRupiah(budgetLimit)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-200/80 dark:border-slate-700">
                            <span>Sisa</span>
                            <span className="whitespace-nowrap">
                              {formatRupiah(Math.max(0, budgetLimit - totalAmount))}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {deferred.length > 0 && (
                    <div className="pt-2 border-t border-light-outline-variant/60 flex flex-col gap-1">
                      <p className="font-semibold text-[10px] uppercase tracking-wide text-amber-700 dark:text-amber-400">
                        Ditunda ({deferred.length})
                      </p>
                      {deferred.map((d, dIdx) => (
                        <div
                          key={`${act.id}-def-${dIdx}`}
                          className="text-[10px] leading-snug"
                        >
                          <strong>{d.productName}:</strong> {d.reason}
                        </div>
                      ))}
                    </div>
                  )}

                  {act.gate === "gerbang_4_harga" &&
                    payload.oldSellPrice !== undefined &&
                    payload.newSellPrice !== undefined && (
                      <div className="p-2 bg-white dark:bg-[#0B1120] border border-[#00142F]/25 dark:border-slate-700 rounded-sm font-mono text-[11px] flex items-center justify-between gap-2">
                        <span className="line-through text-slate-500">
                          {formatRupiah(Number(payload.oldSellPrice))}
                        </span>
                        <span className="font-bold text-slate-400">→</span>
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          {formatRupiah(Number(payload.newSellPrice))}
                        </strong>
                      </div>
                    )}

                  {act.gate === "gerbang_3_promo" &&
                    payload.promoPrice !== undefined && (
                      <div className="font-mono text-[11px] flex flex-col gap-0.5">
                        <span>
                          {payload.label || `Promo -${payload.discountPct ?? 0}%`}
                        </span>
                        <span className="font-bold">
                          Harga Promo: {formatRupiah(Number(payload.promoPrice))}
                        </span>
                      </div>
                    )}
                </div>
              )}

              {act.gate === "gerbang_1_belanja" && (
                <div className="flex flex-col gap-1.5 pt-1">
                  <span className="font-mono text-[10px] font-bold text-light-on-surface-variant whitespace-nowrap">
                    Jadwal (Saran AI):
                  </span>
                  <PixelDateInput
                    ariaLabel="Jadwal Saran AI"
                    className="w-full"
                    openUpward
                    value={
                      scheduleDates[act.id] ||
                      (typeof payload.suggestedDate === "string"
                        ? payload.suggestedDate
                        : new Date().toISOString().slice(0, 10))
                    }
                    onChange={(nextDate) =>
                      setScheduleDates((prev) => ({
                        ...prev,
                        [act.id]: nextDate,
                      }))
                    }
                  />
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={decidingId === act.id}
                  onClick={() => handleDecision(act.id, "ditolak")}
                  className="cursor-pointer flex-1 py-1.5 bg-white text-[#B91C1C] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEE2E2] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60 transition-all dark:bg-red-950/40 dark:text-red-300 dark:border-red-500/70"
                >
                  Tolak
                </button>
                <button
                  type="button"
                  disabled={decidingId === act.id}
                  onClick={() =>
                    handleDecision(
                      act.id,
                      "disetujui",
                      act.gate === "gerbang_1_belanja"
                        ? scheduleDates[act.id] ||
                            (typeof payload.suggestedDate === "string"
                              ? payload.suggestedDate
                              : new Date().toISOString().slice(0, 10))
                        : undefined
                    )
                  }
                  className="cursor-pointer flex-1 py-1.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-label text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60 transition-all"
                >
                  Setujui
                </button>
              </div>
            </article>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Asisten Warvis"
        actions={
          <button
            type="button"
            disabled={clearingChat}
            onClick={() => setConfirmClearOpen(true)}
            className="cursor-pointer inline-flex min-h-10 items-center gap-1.5 px-3.5 py-1.5 bg-white dark:bg-[#111C35] text-light-primary border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-label text-label-sm font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] transition-all hover:bg-[#FEE2E2] hover:text-[#B91C1C] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60"
            title="Hapus riwayat chat dan mulai ulang"
          >
            <MaterialIcon name="delete_sweep" className="material-symbols-outlined text-[17px]" />
            <span>Bersihkan Chat</span>
          </button>
        }
      />
      {!bootstrapLoading && bootstrapError && (
        <div className="px-4 py-3 bg-light-error-container text-light-on-error-container border-2 border-[#00142F] rounded-md flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[12px] font-bold">
            <MaterialIcon name="error" className="material-symbols-outlined text-[18px]" />
            <span>{bootstrapError}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3 py-1 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-9 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden flex flex-col h-[calc(100dvh-185px)]">

        <div className="flex-1 p-5 pb-3 flex flex-col gap-4 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1120] pixel-grid-bg">
          {clearingChat ? (
            <div className="flex flex-col gap-4 animate-pulse">
              <div className="flex items-start gap-2.5 max-w-[75%] self-start">
                <div className="w-11 h-11 rounded-sm bg-slate-300 dark:bg-slate-700 shrink-0" />
                <div className="p-3.5 rounded-md border-2 border-[#00142F]/20 bg-white dark:bg-[#111C35] flex flex-col gap-2 w-64 sm:w-80">
                  <div className="h-3.5 w-3/4 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                  <div className="h-3.5 w-full bg-slate-200 dark:bg-slate-700 rounded-sm" />
                  <div className="h-3.5 w-1/2 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                </div>
              </div>
              <div className="flex items-start gap-2.5 max-w-[60%] self-end">
                <div className="p-3.5 rounded-md border-2 border-[#00142F]/20 bg-[#FEF08A]/70 dark:bg-[#FACC15]/20 flex flex-col gap-2 w-48 sm:w-60">
                  <div className="h-3.5 w-full bg-[#00142F]/15 dark:bg-white/20 rounded-sm" />
                  <div className="h-3.5 w-2/3 bg-[#00142F]/15 dark:bg-white/20 rounded-sm" />
                </div>
              </div>
            </div>
          ) : (
            messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2.5 max-w-[90%] ${
                m.role === "user" ? "self-end justify-end" : "self-start justify-start"
              }`}
            >
              {m.role === "assistant" && (
                <img
                  src="/images/mascots/chat.png"
                  alt="Warvis"
                  className="w-11 h-11 object-contain shrink-0 mt-0.5"
                  style={{ imageRendering: "pixelated" }}
                />
              )}
              <div
                className={`p-3.5 rounded-md border-2 border-[#00142F] dark:border-slate-500 shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] text-body-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-light-secondary-container text-light-on-secondary-container font-medium"
                    : "bg-white dark:bg-[#0F1D36] text-light-on-surface"
                }`}
              >
                {m.role === "assistant" ? renderMessageContent(m.content) : m.content}
              </div>
            </div>
          ))
          )}

          {loading && (
            <div className="self-start flex items-start gap-2.5 max-w-xl">
              <img
                src="/images/mascots/chat.png"
                alt="Warvis"
                className="w-11 h-11 object-contain shrink-0 mt-0.5"
                style={{ imageRendering: "pixelated" }}
              />
              <div className="bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] rounded-md p-3 flex flex-col gap-2 min-w-[260px]">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-light-primary animate-pulse" />
                    <span className="font-body text-[12px] font-semibold text-light-primary">
                      {activeSteps[thinkingIdx] || "Sedang menganalisis data toko..."}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums shrink-0">
                    {(elapsedMs / 1000).toFixed(1).replace(".", ",")} dtk
                  </span>
                </div>
                {activeSteps.length > 0 && (
                  <div className="flex flex-col gap-1 pl-2 border-l-2 border-light-outline-variant/80">
                    {activeSteps.slice(0, thinkingIdx + 1).map((step, i) => (
                      <div
                        key={step}
                        className={`flex items-center gap-1.5 text-[11px] ${
                          i === thinkingIdx ? "text-light-primary font-medium" : "text-light-on-surface-variant"
                        }`}
                      >
                        <MaterialIcon name={i < thinkingIdx ? "check_circle" : "progress_activity"} className="material-symbols-outlined text-[13px]" />
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="px-4 py-3 bg-light-surface-container-low border-t-2 border-[#00142F] dark:border-slate-600 flex flex-col gap-2.5 shrink-0">
          <div className="flex flex-wrap gap-2">
            {[
              "Siapkan belanja 7 hari modal Rp 1.000.000",
              "Barang apa yang paling laris minggu ini?",
              "Rencana restock 5 hari modal 500rb",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => sendPrompt(chip)}
                className="px-3 py-1.5 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#F8FAFC] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-body text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FDCC22] hover:text-[#00142F] active:translate-x-[1px] active:translate-y-[1px] transition-all"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt();
            }}
            className="w-full flex items-center gap-2 bg-white dark:bg-[#0F1D36] border-2 border-[#00142F] dark:border-slate-500 rounded-md p-1.5 shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712]"
          >
            <input
              ref={promptInputRef}
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                voiceListening
                  ? "Mendengarkan suara Anda..."
                  : "Tanya Warvis apa saja (mis. buatkan rencana belanja 7 hari modal 1jt)..."
              }
              className="flex-1 px-3 py-2 bg-transparent font-body text-body-sm focus:outline-none"
            />
            <button
              type="button"
              disabled={loading}
              onClick={handleVoiceChat}
              className={`w-10 h-10 shrink-0 rounded-sm border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] flex items-center justify-center active:translate-x-[1px] active:translate-y-[1px] transition-all disabled:opacity-50 ${
                voiceListening
                  ? "bg-light-error text-white"
                  : "bg-light-secondary-container text-light-on-secondary-container hover:bg-dark-secondary"
              }`}
              aria-label={voiceListening ? "Hentikan suara" : "Bicara ke Asisten Warvis"}
              title={voiceListening ? "Hentikan suara" : "Chat pakai suara"}
            >
              <MaterialIcon name={voiceListening ? "mic_off" : "mic"} className="material-symbols-outlined text-[19px]" />
            </button>
            {loading ? (
              <button
                type="button"
                onClick={stopAssistantMessage}
                className="w-10 h-10 shrink-0 rounded-sm bg-light-error text-white border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] flex items-center justify-center hover:opacity-90 active:translate-x-[1px] active:translate-y-[1px] transition-all"
                aria-label="Hentikan jawaban"
                title="Hentikan jawaban"
              >
                <MaterialIcon name="stop" className="material-symbols-outlined" />
              </button>
            ) : (
              <button
                type="submit"
                className="w-10 h-10 shrink-0 rounded-sm bg-light-primary text-light-secondary-container border-2 border-[#00142F] shadow-[2px_2px_0_#FDCC22] flex items-center justify-center hover:bg-light-primary-container active:translate-x-[1px] active:translate-y-[1px] transition-all"
                aria-label="Kirim pertanyaan"
              >
                <MaterialIcon name="arrow_forward" className="material-symbols-outlined" />
              </button>
            )}
          </form>
        </div>
      </section>

      <aside className="lg:col-span-3 bg-white dark:bg-[var(--bg-surface)] border-2 border-light-primary rounded-md pixel-shadow overflow-hidden flex flex-col lg:h-[calc(100dvh-185px)]">
        <div className="px-3.5 py-2.5 bg-light-secondary-container border-b-2 border-light-primary flex items-center justify-between gap-2 shrink-0">
          <h2 className="font-headline text-[14px] font-bold text-light-on-secondary-container truncate">
            {bootstrapLoading ? "Surat Antrean" : `Surat Antrean (${pendingList.length})`}
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-light-primary text-light-secondary-container rounded-sm">
              HITL
            </span>
            <button
              type="button"
              onClick={() => setQueueModalOpen(true)}
              title="Perbesar Surat Antrean"
              aria-label="Perbesar Surat Antrean"
              className="cursor-pointer inline-flex h-7 w-7 items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
            >
              <MaterialIcon name="open_in_full" className="material-symbols-outlined text-[15px]" />
            </button>
          </div>
        </div>

        <div className="p-3 flex-1 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent]">
          {renderQueueItems(false)}
        </div>
      </aside>
      </div>

      {/* Pop-up Perbesar Surat Antrean */}
      {queueModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setQueueModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="surat-antrean-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[86dvh] bg-white dark:bg-[var(--bg-surface)] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[8px_8px_0_#00142F] dark:shadow-[8px_8px_0_#030712] overflow-hidden flex flex-col"
          >
            <div className="px-5 py-3.5 bg-light-secondary-container border-b-2 border-[#00142F] dark:border-slate-500 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2
                  id="surat-antrean-modal-title"
                  className="font-headline text-[18px] font-extrabold text-[#00142F] truncate"
                >
                  Surat Antrean ({pendingList.length})
                </h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-[#00142F] text-[#FDCC22] rounded-sm shrink-0">
                  HITL
                </span>
              </div>
              <button
                type="button"
                onClick={() => setQueueModalOpen(false)}
                title="Perkecil Surat Antrean"
                aria-label="Tutup tampilan besar Surat Antrean"
                className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[11px] font-bold shadow-[3px_3px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all shrink-0"
              >
                <MaterialIcon name="close_fullscreen" className="material-symbols-outlined text-[16px]" />
                <span className="hidden sm:inline">Perkecil</span>
              </button>
            </div>
            <div className="p-5 flex-1 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1120] pixel-grid-bg">
              {renderQueueItems(true)}
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Konfirmasi Bersihkan Chat */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-md shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712] overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-slate-500 flex items-center justify-between gap-2">
              <h2 className="font-headline text-[15px] font-extrabold text-white">
                Bersihkan Chat?
              </h2>
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                aria-label="Tutup"
                className="cursor-pointer w-7 h-7 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-bold text-[14px] hover:bg-slate-100"
              >
                ×
              </button>
            </div>
            <div className="p-4 flex flex-col gap-4">
              <p className="font-body text-[13px] text-[#00142F] dark:text-slate-200 leading-relaxed">
                Semua riwayat percakapan di Asisten Warvis akan dihapus dan dimulai ulang dari awal.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  className="cursor-pointer flex-1 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-headline text-[13px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-slate-50 dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleResetChat}
                  className="cursor-pointer flex-1 py-2 bg-[#FF6B6B] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                >
                  Ya, Bersihkan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
