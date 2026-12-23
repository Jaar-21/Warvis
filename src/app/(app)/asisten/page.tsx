"use client";

import React, { useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";
import { formatRupiah } from "@/lib/utils";

interface TimelineStep {
  agent: string;
  tool: string;
  status: string;
  detail: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timeline?: TimelineStep[];
  mode?: string;
}

interface PlanItem {
  productId?: string;
  productName?: string;
  qty?: number;
  unit?: string;
  estPrice?: number;
  subtotal?: number;
  coverDays?: number | null;
}

interface DeferredItem {
  productName?: string;
  reason?: string;
}

interface ActionPayload {
  supplierName?: string;
  budgetLimit?: number;
  totalAmount?: number;
  items?: PlanItem[];
  deferred?: DeferredItem[];
  promoPrice?: number;
  discountPct?: number;
  label?: string;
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

export default function AsistenPage() {
  const { data, refresh, showToast } = useWarvis();
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const ownerName = data.settings?.ownerName || "Pemilik Toko";

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: `Halo ${ownerName}! Saya Warvis Orchestrator. Tanyakan kondisi toko, produk terlaris, atau minta saya meracik rencana belanja sesuai batas modal. Semua angka dihitung oleh kode deterministik dan perubahan permanen menunggu tombol Setujui.`,
      timeline: [
        { agent: "Orchestrator", tool: "ready", status: "selesai", detail: "Terhubung dengan 4 agen spesialis." },
      ],
    },
  ]);

  const sendPrompt = async (textToSend?: string) => {
    const value = (textToSend ?? prompt).trim();
    if (!value) return;
    setMessages((prev) => [...prev, { role: "user", content: value }]);
    setPrompt("");
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menjalankan agen");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: json.reply,
          timeline: json.timeline,
          mode: json.mode,
        },
      ]);
      if (json.createdAction) {
        showToast("Usulan baru ditambahkan ke Surat Antrean!", "success");
      }
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal menghubungi asisten", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (actionId: string, decision: "disetujui" | "ditolak") => {
    setDecidingId(actionId);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision, actor: ownerName }),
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Main Feature: Clean Enlarged Chat with Hedgie-style Peeking Warvis right on top of the composer */}
      <section className="lg:col-span-9 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden flex flex-col min-h-[calc(100vh-110px)]">
        {/* Clean Header */}
        <div className="px-5 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-3">
          <h1 className="font-headline text-[22px] font-extrabold tracking-tight text-light-secondary-container leading-tight">
            Asisten Warvis AI
          </h1>
        </div>

        {/* Clean Chat Stream */}
        <div className="flex-1 p-5 pb-2 flex flex-col gap-4 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1120] pixel-grid-bg">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col gap-2 max-w-[85%] ${
                m.role === "user" ? "self-end items-end" : "self-start items-start"
              }`}
            >
              <div
                className={`p-3.5 rounded-md border-2 border-light-primary text-body-sm leading-relaxed pixel-shadow-sm ${
                  m.role === "user"
                    ? "bg-light-secondary-container text-light-on-secondary-container font-medium"
                    : "bg-white text-light-on-surface"
                }`}
              >
                {m.content}
              </div>
              {m.timeline && m.timeline.length > 0 && (
                <div className="w-full bg-light-primary text-white border-2 border-light-primary rounded-md p-3 flex flex-col gap-1.5">
                  <p className="font-mono text-[10px] text-light-secondary-container font-bold uppercase">
                    Tool-Call Timeline {m.mode === "deterministic_fallback" ? "• Deterministik Offline" : ""}
                  </p>
                  {m.timeline.map((step, sIdx) => (
                    <div key={sIdx} className="flex items-start gap-2 text-[11px]">
                      <span className="px-1.5 py-0.5 bg-light-primary-container text-light-secondary-container font-mono text-[10px] rounded-sm shrink-0">
                        {step.tool}
                      </span>
                      <div className="leading-snug">
                        <strong className="text-light-secondary-container">{step.agent}:</strong>{" "}
                        <span className="text-light-on-primary-container">{step.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="self-start p-3 bg-light-secondary-container/60 border-2 border-light-primary rounded-md font-mono text-[12px]">
              Orchestrator sedang memanggil agen spesialis...
            </div>
          )}
        </div>

        {/* Iconic Peeking Warvis integrated seamlessly right over the composer bar */}
        <div className="relative px-4 pt-2 pb-4 bg-light-surface-container-low pixel-grid-bg flex flex-col items-end">
          {/* Quick suggestion chips on left + peeking Warvis on right */}
          <div className="w-full flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 pb-2">
              {[
                "Siapkan belanja 7 hari modal Rp 1.000.000",
                "Barang apa yang paling laris minggu ini?",
                "Rencana restock 5 hari modal 500rb",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendPrompt(chip)}
                  className="px-2.5 py-1 bg-white border border-light-primary rounded-sm font-body text-[11px] hover:bg-light-secondary-container font-medium pixel-shadow-sm"
                >
                  {chip}
                </button>
              ))}
            </div>

            <img
              src="/images/mascots/peek-chat.png"
              alt="Warvis Mengintip"
              className="relative z-10 w-36 h-auto -mb-[2px] mr-4 object-contain select-none"
              style={{ imageRendering: "pixelated" }}
            />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt();
            }}
            className="relative z-20 w-full flex items-center gap-2 bg-white border-2 border-light-primary rounded-md p-1.5 pixel-shadow"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tanya Warvis apa saja (mis. siapkan belanja 7 hari modal Rp 1.000.000)..."
              className="flex-1 px-3 py-2 bg-transparent font-body text-body-sm focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-10 h-10 shrink-0 rounded-sm bg-light-primary text-light-secondary-container border-2 border-light-primary flex items-center justify-center hover:bg-light-primary-container transition-colors"
              aria-label="Kirim pertanyaan"
            >
              <span className="material-symbols-outlined">arrow_forward</span>
            </button>
          </form>
        </div>
      </section>

      {/* Secondary Compact Panel: Surat Antrean */}
      <aside className="lg:col-span-3 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden lg:sticky lg:top-16">
        <div className="px-3.5 py-2.5 bg-light-secondary-container border-b-2 border-light-primary flex items-center justify-between">
          <h2 className="font-headline text-[14px] font-bold text-light-on-secondary-container">
            Surat Antrean ({pendingList.length})
          </h2>
          <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-light-primary text-light-secondary-container rounded-sm">
            HITL
          </span>
        </div>

        <div className="p-3 flex flex-col gap-2.5 max-h-[600px] overflow-y-auto">
          {pendingList.length === 0 ? (
            <div className="p-4 text-center bg-light-surface-container-low border border-dashed border-light-outline-variant rounded-md">
              <p className="font-label text-[11px] font-bold text-light-primary">
                Antrean kosong
              </p>
              <p className="font-body text-[10px] text-light-on-surface-variant mt-0.5">
                Minta rencana belanja di chat untuk membuat usulan.
              </p>
            </div>
          ) : (
            pendingList.map((act) => {
              const isExpanded = expandedId === act.id;
              const payload = parsePayload(act.payloadJson);
              const items = Array.isArray(payload.items) ? payload.items : [];
              const deferred = Array.isArray(payload.deferred) ? payload.deferred : [];
              const totalAmount = Number(payload.totalAmount || 0);
              const budgetLimit = Number(payload.budgetLimit || 0);

              return (
                <article
                  key={act.id}
                  className="p-2.5 bg-white dark:bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-1">
                    <h3 className="font-headline text-[12px] font-bold text-light-primary dark:text-light-secondary-container leading-snug">
                      {act.title}
                    </h3>
                    <span className="px-1 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[9px] font-bold rounded-sm shrink-0">
                      {act.gate === "gerbang_1_belanja" ? "G1" : act.gate === "gerbang_2_intake" ? "G2" : "G3"}
                    </span>
                  </div>

                  <p className={`font-body text-[11px] text-light-on-surface dark:text-slate-200 ${isExpanded ? "" : "line-clamp-3"}`}>
                    {act.summary}
                  </p>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : act.id)}
                    className="self-start font-mono text-[10px] font-bold underline text-light-primary dark:text-light-secondary-container hover:opacity-80"
                  >
                    {isExpanded ? "Tutup Detail ▲" : "Lihat Detail ▼"}
                  </button>

                  {isExpanded && (
                    <div className="p-2 bg-[#F4F6FA] dark:bg-[#111827] border border-light-primary/40 dark:border-[#334155] rounded-sm flex flex-col gap-2 text-[10px]">
                      {act.reason && (
                        <p className="font-body text-light-on-surface-variant dark:text-slate-300 leading-snug">
                          <strong className="text-light-primary dark:text-light-secondary-container">Alasan AI:</strong>{" "}
                          {act.reason}
                        </p>
                      )}

                      {act.gate === "gerbang_1_belanja" && items.length > 0 && (
                        <div className="flex flex-col gap-1">
                          {payload.supplierName && (
                            <p className="font-mono text-[9px] text-light-on-surface-variant dark:text-slate-400">
                              Supplier: {payload.supplierName}
                            </p>
                          )}
                          <p className="font-mono font-bold text-light-primary dark:text-light-secondary-container uppercase text-[9px]">
                            Daftar Barang ({items.length})
                          </p>
                          <div className="flex flex-col gap-1">
                            {items.map((it, idx) => {
                              const qty = Number(it.qty || 0);
                              const estPrice = Number(it.estPrice || 0);
                              const subtotal = Number(it.subtotal ?? qty * estPrice);
                              return (
                                <div
                                  key={`${act.id}-it-${idx}`}
                                  className="pb-1 border-b border-dashed border-light-outline-variant/60 dark:border-slate-700 last:border-b-0 last:pb-0"
                                >
                                  <div className="flex justify-between gap-1 font-bold">
                                    <span className="truncate">{it.productName || "Barang"}</span>
                                    <span className="font-mono shrink-0">{formatRupiah(subtotal)}</span>
                                  </div>
                                  <div className="flex justify-between text-[9px] text-light-on-surface-variant dark:text-slate-400 font-mono">
                                    <span>
                                      {qty} {it.unit || "pcs"} × {formatRupiah(estPrice)}
                                    </span>
                                    {it.coverDays !== undefined && it.coverDays !== null && (
                                      <span>sisa ~{it.coverDays} hr</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {budgetLimit > 0 && (
                            <div className="pt-1 border-t border-light-primary/30 dark:border-slate-600 flex flex-col gap-0.5 font-mono text-[9px]">
                              <div className="flex justify-between">
                                <span>Total belanja</span>
                                <span className="font-bold">{formatRupiah(totalAmount)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Batas modal</span>
                                <span>{formatRupiah(budgetLimit)}</span>
                              </div>
                              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                                <span>Sisa modal</span>
                                <span>{formatRupiah(Math.max(0, budgetLimit - totalAmount))}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {deferred.length > 0 && (
                        <div className="pt-1 border-t border-light-primary/30 dark:border-slate-600 flex flex-col gap-1">
                          <p className="font-mono font-bold text-amber-700 dark:text-amber-400 uppercase text-[9px]">
                            Ditunda ({deferred.length})
                          </p>
                          {deferred.map((d, dIdx) => (
                            <div key={`${act.id}-def-${dIdx}`} className="text-[9px] leading-snug">
                              <strong>{d.productName}:</strong> {d.reason}
                            </div>
                          ))}
                        </div>
                      )}

                      {act.gate === "gerbang_3_promo" && payload.promoPrice !== undefined && (
                        <div className="font-mono text-[10px] flex flex-col gap-0.5">
                          <span>Label: {payload.label || `Promo -${payload.discountPct ?? 0}%`}</span>
                          <span className="font-bold">Harga Promo: {formatRupiah(Number(payload.promoPrice))}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={decidingId === act.id}
                      onClick={() => handleDecision(act.id, "ditolak")}
                      className="flex-1 py-1 bg-white text-light-error border border-light-primary rounded-sm font-label text-[10px] font-bold dark:bg-red-950/40 dark:text-red-400 dark:border-red-500/50"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      disabled={decidingId === act.id}
                      onClick={() => handleDecision(act.id, "disetujui")}
                      className="flex-1 py-1 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-label text-[10px] font-bold"
                    >
                      Setujui
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
